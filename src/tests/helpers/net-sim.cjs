// A whole internet in Node: the real netcode over a made-up PeerJS, on a clock of its own, so a five minute match with
// eight players on bad lines takes a second. Each link has a delay, uneven timing and lost packets. The reliable channel
// resends and holds back what comes after, the fast one simply loses things, as real ones do.
const { EventEmitter } = require("node:events");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const { transformSync } = require("esbuild");
const at = f => path.join(__dirname, "../../modules", f);
const load = (file, globals = {}, swap = s => s) => {
  const code = transformSync(swap(fs.readFileSync(at(file), "utf8")), { loader: "ts", format: "cjs", logLevel: "error" }).code;
  const ctx = { exports: {}, module: { exports: {} }, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, console, Math, ...globals };
  vm.runInNewContext(code, ctx);
  return ctx.module.exports.createNetwork || Object.keys(ctx.module.exports).length ? ctx.module.exports : ctx.exports;
};
const codec = load("net_codec.ts"), smoothing = load("net_smoothing.ts");

function world({ seed = 1, delay = 40, jitter = 0, loss = 0 } = {}) {
  let now = 1000, serial = 0, rnd = seed;
  const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const queue = [], line = { delay, jitter, loss };
  const later = (ms, run, every = 0) => { const job = { at: now + ms, id: ++serial, run, every }; queue.push(job); return job.id; };
  const cancel = id => { const i = queue.findIndex(j => j.id === id); if (i >= 0) queue.splice(i, 1); };
  const broker = new Map(), held = [], stats = { bytes: 0, packets: 0 };
  /** The network cable: a machine that is `cut` neither sends nor hears. */
  const cut = new Set();
  const trip = () => line.delay + random() * line.jitter;

  class Channel {
    constructor(link, owner, reliable) { Object.assign(this, { link, owner, reliable, readyState: "open", bufferedAmount: 0, free: 0, onmessage: null }); }
    send(data) {
      const size = typeof data === "string" ? data.length : data.byteLength;
      stats.bytes += size; stats.packets++; this.owner.up = (this.owner.up || 0) + size;
      if (this.link.dead) return;
      const far = () => this.link.ends.find(e => e.owner !== this.owner);
      const copy = typeof data === "string" ? data : data.slice().buffer;
      if (this.reliable) {
        let took = trip(); while (random() < line.loss) took += Math.max(200, line.delay * 2.5); // sent again, and the rest waits
        this.free = Math.max(this.free, now + took);
        this.bufferedAmount += size;
        later(this.free - now, () => { this.bufferedAmount -= size; const go = () => { if (this.link.dead) return; if (now < (far().owner.still || 0)) { later(far().owner.still - now + 1, go); return; } if (cut.has(this.owner) || cut.has(far().owner)) { later(300, go); return; } far().hear(copy); }; go(); });
      } else {
        const pieces = Math.ceil(size / 1150);
        for (let i = 0; i < pieces; i++) if (random() < line.loss) return;
        later(trip(), () => { if (!this.link.dead && !cut.has(this.owner) && !cut.has(far().owner)) far().fast?.onmessage?.({ data: copy }); });
      }
    }
  }
  class Conn extends EventEmitter {
    constructor(owner, peer, metadata, link) {
      super(); Object.assign(this, { owner, peer, metadata, link, open: false }); link.ends.push(this);
      this.dataChannel = new Channel(link, owner, true);
      this.peerConnection = { addEventListener() {}, createDataChannel: () => owner.noFast ? { readyState: "connecting" } : (this.fast = new Channel(link, owner, false)) };
    }
    send(m) { const text = JSON.stringify(m); if (text.length > 16300) { this.emit("error", { type: "message-too-big" }); return; } this.dataChannel.send(text); }
    hear(text) { if (this.open) this.emit("data", JSON.parse(text)); }
    close() {
      if (this.link.dead) return; this.link.dead = true;
      for (const end of this.link.ends) { const was = end.open; end.open = false; if (was) later(end === this ? 0 : trip(), () => end.emit("close")); }
    }
  }
  class Peer extends EventEmitter {
    constructor(id, options) {
      super(); this.id = typeof id === "string" ? id : "g" + ++serial; this.conns = []; this.owner = Peer.owner; this.disconnected = false; this.destroyed = false;
      later(20, () => this.register());
    }
    register() {
      if (this.destroyed) return;
      if (cut.has(this.owner)) { this.emit("error", { type: "network" }); this.disconnected = true; this.emit("disconnected"); return; }
      if (broker.has(this.id) && broker.get(this.id) !== this) { this.emit("error", { type: "unavailable-id" }); return; }
      broker.set(this.id, this); this.disconnected = false; this.emit("open", this.id);
      for (const call of held.splice(0)) if (call.to === this.id) call.ring(); else held.push(call);
    }
    reconnect() { this.disconnected = false; later(20, () => this.register()); }
    connect(to, { metadata } = {}) {
      const link = { ends: [], dead: false }, mine = new Conn(this.owner, to, metadata, link);
      this.conns.push(mine);
      const call = { to, until: now + 5000, ring: () => {
        const them = broker.get(to); if (!them || link.dead) return;
        const theirs = new Conn(them.owner, this.id, metadata, link); them.conns.push(theirs); them.emit("connection", theirs);
        const give = now + 15000, meet = () => { if (link.dead) return; if (cut.has(this.owner) || cut.has(them.owner)) { if (now < give) later(500, meet); return; } // both keep knocking for a while
          theirs.open = mine.open = true; theirs.emit("open"); mine.emit("open"); };
        later(trip() * 3, meet);
      } };
      if (broker.has(to)) later(20, call.ring);
      else { held.push(call); later(5000, () => { const i = held.indexOf(call); if (i >= 0) { held.splice(i, 1); if (!this.destroyed) this.emit("error", { type: "peer-unavailable" }); } }); }
      return mine;
    }
    destroy() { if (this.destroyed) return; this.destroyed = true; if (broker.get(this.id) === this) broker.delete(this.id); for (const c of this.conns) c.close(); this.emit("close"); }
  }
  /** One more player's computer. */
  function player(name, { noFast = false } = {}) {
    const owner = { name, noFast };
    const awake = f => function go() { if (now < (owner.still || 0)) later(owner.still - now, go); else f(); }; // its timers wait while it stands still, and go first after
    const api = load("netcode.ts", {
      Peer: class extends Peer { constructor(...a) { Peer.owner = owner; super(...a); } }, NET_VERSION: codec.NET_VERSION,
      performance: { now: () => now }, setTimeout: (f, ms = 0) => later(ms, awake(f)), setInterval: (f, ms) => later(ms, awake(f), ms), clearTimeout: cancel, clearInterval: cancel,
      queueMicrotask, URLSearchParams, location: { search: "" }, btoa, atob, fetch: async () => { throw new Error("no"); }, AbortController,
      console: { ...console, warn() {} },
    }, s => s.replace(/^import .*$/gm, ""));
    const net = api.createNetwork(), heard = [];
    const on = ["fatal", "peerleave", "peerhere", "peerjoin", "becamehost", "hostmigrated", "reconnected", "migrating", "reconnecting"];
    for (const e of on) net.on(e, x => heard.push([e, x]));
    return Object.assign(owner, { net, heard, said: e => heard.filter(h => h[0] === e).map(h => h[1]),
      /** Gone without a word: the plug pulled, the browser killed. */
      crash() { cut.add(owner); },
      /** The whole program stands still for a while, as when it loads. */
      freeze(ms) { owner.still = now + ms; } });
  }
  async function run(ms) {
    const end = now + ms;
    await null; await null; // what was just sent leaves first
    for (;;) {
      let next = null; for (const j of queue) if (j.at <= end && (!next || j.at < next.at || (j.at === next.at && j.id < next.id))) next = j;
      if (!next) break;
      now = Math.max(now, next.at);
      if (next.every) next.at = now + next.every; else queue.splice(queue.indexOf(next), 1);
      next.run(); await null; await null;
    }
    now = end;
  }
  return { player, run, line, cut, broker, stats, later, get now() { return now; }, random };
}
module.exports = { world, codec, smoothing };
