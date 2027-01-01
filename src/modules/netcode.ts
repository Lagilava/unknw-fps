// Lightweight WebRTC networking layer for UNKNW multiplayer.
//
// Topology: star. The host owns a well-known PeerJS id (the room code) and every
// guest connects directly to it. The host relays guest traffic to the other
// guests, so from the game's perspective every client receives every other
// client's messages. The host is authoritative for shared world state (enemies).
// What the host passes on says which player it came from (their `slot`, from the
// roster), and only the kinds in RELAYED are passed on, so no guest can pose as
// the host or as somebody else.
//
// Two channels per link. Events (hits, rewards, chat-like things) go over the
// reliable one, everything of one frame in one message. Places (players, enemies)
// go over the "fast" one: unordered, never sent again, because by then they are old.
//
// Transport: PeerJS over the public cloud broker by default. For internet play
// via Cloudflare tunnel, pass ?peerhost=<tunnel-host>&peerport=443&peersecure=1
// &peerpath=/peerjs (run_internet.bat does this automatically).
// For LAN without internet: ?peerhost=<HOST_LAN_IP>&peerport=9000
//   and run: node server.js (or npx peerjs --port 9000)

import { Peer } from "peerjs";
import { NET_VERSION } from "./net_codec";

// Namespace ids on the shared public broker so we don't collide with other apps.
const ROOM_PREFIX = "rbfps-";

// Safety limits.
const MAX_GUESTS        = 7;      // Host + 7 guests = 8 players max.
const MAX_MSG_BYTES     = 32768;  // 32 KB per message.
const messageEncoder = new TextEncoder();
// Messages a second from one player, and how many may come at once: after a lost packet a second or two of them arrive
// together. Too many are thrown away; only somebody who will not stop is disconnected. The host speaks for everybody.
const RATE_GUEST = 300, RATE_HOST = 2400, RATE_BURST = 3, FLOOD = 4000;
const BATCH_MAX         = 40;     // Events in one message: PeerJS refuses text over 16 KB.
const SLOW_LINK_BYTES   = 96_000; // This much still waiting to go out: leave the sparks and bullet holes out.
const FAST_LINK_BYTES   = 24_000; // And here the newest places wait for nobody: skip a turn.
const FAST_ID           = 77;     // The fast channel's number, agreed beforehand, so opening it costs nothing.

// What the host passes on from one guest to the others, and what may be left out on a slow link.
const RELAYED  = new Set(["state", "hello", "shot", "vfx", "packfx", "pdamage", "frag", "bye"]);
const COSMETIC = new Set(["shot", "vfx", "packfx", "fx"]);

// The first byte of a fast message.
const FAST_STATE = 1, FAST_PLAYERS = 2, FAST_WORLD = 3;

// Error types that mean the peer is permanently broken — no point retrying.
const FATAL_PEER_ERRORS = new Set([
  "browser-incompatible",
  "invalid-id",
  "invalid-key",
  "ssl-unavailable",
  "server-error",
  "socket-error",
  "socket-closed",
  "unavailable-id",
]);

const JOIN_TIMEOUT_MS    = 25_000; // Guest waits this long for connection to open.
const HEARTBEAT_MS       = 1_000;  // Ping interval.
const STALE_MS           = 12_000; // Drop a guest if no message for this long.
const HOST_STALE_MS      = 5_000;  // A guest gives up on a silent host sooner: everybody is standing still.
const REDIAL_MS          = 7_000;  // Then tries the same host again this long, in case only the line broke.
const RECONNECT_BASE_MS  = 1_000;  // Initial reconnect delay.
const RECONNECT_MAX_MS   = 30_000; // Cap exponential backoff at 30 s.

// ── Host migration ──────────────────────────────────────────────────────────
// When the host drops, the session stays fully P2P: a deterministic successor
// claims a new well-known id derived from the room code, and the remaining
// guests reconnect to it. Succession order = join order (host first), which
// every peer learns from the host's periodic __roster broadcast.
const MIGRATION_ROUND_MS   = 9_000; // Per-candidate window to take over before falling through to the next.
const ROSTER_BROADCAST_MS  = 3_000; // Host re-broadcasts the succession order this often.

// ── STUN (free, no auth) ─────────────────────────────────────────────────────
// Tells each side its public address. Enough when both routers let a direct link
// through. Two are plenty: browsers slow down and complain from five on.
const STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302"  },
  { urls: "stun:stun.cloudflare.com:3478" },
];

// ── Relay (TURN) ─────────────────────────────────────────────────────────────
// Many home, phone and office networks never let two strangers link up directly.
// Those games go through a relay, and without one they simply fail. There is no
// free relay without an account (PeerJS shut its own down in 2023).
// RELAY is put in when the site is built, from the repository secret RELAY (see
// docs/multiplayer-relay.md). Either three lines, as the relay's own site gives them:
//   host[:port]  /  username  /  password
// or one https address that answers with the login, as a plain list (Metered) or
// as { iceServers } (Cloudflare). Or both, the address first: the lines after it are used when it does not answer.
// The game's own server (server/, docs/multiplayer-server.md) answers `broker: true` as well: then the rooms are there too.
const RELAY: string = ((import.meta as any).env?.VITE_RELAY || "").trim();
const RELAY_URL = RELAY.match(/^(https:\/\/|http:\/\/127\.0\.0\.1:)\S+/)?.[0] || "";
const RELAY_WAIT_MS  = 6_000;
const RELAY_FRESH_MS = 30 * 60_000; // Ask again after this long: logins run out.
const SPARE_RELAY = readRelay(RELAY.slice(RELAY_URL.length).trim());
let relayServers = SPARE_RELAY;
let ownBroker: null | { host: string; port: number; path: string; secure: boolean } = null;
let relayFetchedAt = -Infinity;

function readRelay(text) {
  const [address, username, credential] = text.split(/\s+/);
  if (!address || !username || !credential) return [];
  const [host, port = "3478"] = address.replace(/^turns?:/, "").split(":");
  return [{
    urls: [
      `turn:${host}:${port}?transport=udp`,
      `turn:${host}:${port}?transport=tcp`,
      `turns:${host}:443?transport=tcp`, // for networks that only let web pages through
    ],
    username, credential,
  }];
}

// Fetch the relay's login, where RELAY is an address. Call before host() or join(). Never throws: without a
// relay the direct way is still worth a try.
export async function prepareRelay() {
  if (!RELAY_URL || performance.now() - relayFetchedAt < RELAY_FRESH_MS) return;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), RELAY_WAIT_MS);
  try {
    const answer = await fetch(RELAY_URL, { signal: stop.signal });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    const body = await answer.json();
    const list = Array.isArray(body) ? body : body?.iceServers;
    const relays = (Array.isArray(list) ? list : []).filter(s => s?.username && s?.credential && s?.urls);
    if (!relays.length) throw new Error("no relay in the answer");
    relayServers = relays;
    const at = new URL(RELAY_URL), secure = at.protocol === "https:";
    ownBroker = body?.broker ? { host: at.hostname, port: Number(at.port) || (secure ? 443 : 80), path: "/peerjs", secure } : null;
    relayFetchedAt = performance.now();
  } catch (err) {
    console.warn("[netcode] the relay did not answer:", err);
    relayServers = SPARE_RELAY; ownBroker = null;
  } finally {
    clearTimeout(timer);
  }
}

// A relay can also be given on the link: &turnhost=<host>&turnuser=<user>&turncred=<credential>
function turnServersFromParams(params) {
  const host = params.get("turnhost");
  const user = params.get("turnuser");
  const cred = params.get("turncred");
  if (!host || !user || !cred) return [];
  return [
    { urls: `turn:${host}:80`,                 username: user, credential: cred },
    { urls: `turn:${host}:80?transport=tcp`,   username: user, credential: cred },
    { urls: `turn:${host}:443`,                username: user, credential: cred },
    { urls: `turns:${host}:443?transport=tcp`, username: user, credential: cred },
  ];
}

function relayList() {
  const given = turnServersFromParams(new URLSearchParams(location.search));
  return given.length ? given : relayServers;
}

function hasRelay() {
  return relayList().length > 0;
}

// ?relay=only refuses the direct way, so one person can test the relay with two
// windows on one computer.
function iceConfig(stun = STUN_SERVERS) {
  return {
    iceServers: [...stun, ...relayList()],
    iceTransportPolicy: new URLSearchParams(location.search).get("relay") === "only" ? "relay" : "all",
    // One is enough for a single data link, and each one more is another login at the relay.
    iceCandidatePoolSize: 1,
    bundlePolicy: "max-bundle",
    rtcpMuxPolicy: "require",
  };
}

function noLinkMessage() {
  return hasRelay()
    ? "The room was found, but the two computers could not connect, not even through the relay. Try again in a minute."
    : "The room was found, but your networks will not let the two computers connect directly. Try another network, such as a phone hotspot.";
}

export function makeRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O/1/I
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export function createNetwork() {
  const listeners   = Object.create(null);
  const connections = new Map(); // peerId -> DataConnection
  const lastSeen    = new Map(); // peerId -> performance.now() timestamp
  const msgCounts   = new Map(); // peerId -> { left, at, flood }
  const outbox      = new Map(); // DataConnection -> events waiting for the end of this frame
  const fast        = new Map(); // DataConnection -> its fast channel
  const roundTrips  = new Map(); // peerId -> milliseconds there and back
  const slots       = new Map(); // peerId -> number. 0 is the host; the host hands them out.
  const states      = new Map(); // host: slot -> newest place of that guest, { data, sent }
  let nextSlot      = 1;
  let lastFlush     = 0;
  const traffic     = { out: 0, in: 0, sent: 0, got: 0, skipped: 0, dropped: 0 };
  let peer          = null;
  let isHost        = false;
  let selfId        = null;
  let roomCode      = null;
  let heartbeatTimer  = null;
  let reconnectTimer  = null;
  let reconnectAttempts = 0;
  let _isReconnecting   = false;

  // ── Host-migration state ─────────────────────────────────────────────────
  let hostGen        = 0;     // Host generation. 0 = original host; each migration bumps it.
  let succession     = [];    // Ordered peer ids [hostId, guest1, guest2, …] = takeover priority.
  let rosterTimer    = null;  // Host: periodic __roster broadcaster.
  let migrating      = false; // Guest: a migration round is in progress.
  let migrationRound = 0;     // Guest: which successor index is currently trying.

  // ── Event bus ──────────────────────────────────────────────────────────────
  // Each listener is called independently — a crash in one never silences others.
  function emit(event, ...args) {
    const cbs = listeners[event];
    if (!cbs) return;
    for (const cb of cbs.slice()) {
      try { cb(...args); }
      catch (err) { console.error(`[netcode] listener error on "${event}":`, err); }
    }
  }

  function on(event, cb) {
    (listeners[event] || (listeners[event] = [])).push(cb);
    return () => { listeners[event] = (listeners[event] || []).filter(c => c !== cb); };
  }

  // ── PeerJS options ─────────────────────────────────────────────────────────
  function peerOptions() {
    const params = new URLSearchParams(location.search);
    const host   = params.get("peerhost");
    if (host) {
      const secure = params.get("peersecure") === "1";
      return {
        host,
        port:   Number(params.get("peerport")) || 9000,
        // server.js mounts ExpressPeerServer at /peerjs, and peer's internal WS
        // suffix makes the real endpoint /peerjs/peerjs — the client must be told
        // path "/peerjs" (default "/" handshakes at /peerjs and gets HTTP 400).
        path:   params.get("peerpath") || "/peerjs",
        secure,
        debug: 0,
        // On a LAN one STUN server is enough.
        config: iceConfig(secure ? STUN_SERVERS : STUN_SERVERS.slice(0, 1)),
      };
    }
    if (ownBroker) return { ...ownBroker, debug: 0, config: iceConfig() };
    // Public broker.
    return { debug: 0, config: iceConfig() };
  }

  // Returns true only for genuine LAN play (self-hosted broker, NOT via HTTPS tunnel).
  function isLanMode() {
    const params = new URLSearchParams(location.search);
    return !!(params.get("peerhost")) && params.get("peersecure") !== "1";
  }

  // ── Low-level send ─────────────────────────────────────────────────────────
  function waiting(conn) { return conn?.dataChannel?.bufferedAmount || 0; }

  // Events of one frame leave together, in order, as soon as the running code is done.
  function sendRaw(conn, msg) {
    if (!conn?.open) return false;
    if (COSMETIC.has(msg.t === "__r" ? msg.m?.t : msg.t) && waiting(conn) > SLOW_LINK_BYTES) { traffic.skipped++; return false; }
    const box = outbox.get(conn);
    if (box) { box.push(msg); return true; }
    outbox.set(conn, [msg]);
    queueMicrotask(() => flush(conn));
    return true;
  }

  function flush(conn) {
    const box = outbox.get(conn);
    outbox.delete(conn);
    if (!box || !conn.open) return;
    for (let i = 0; i < box.length; i += BATCH_MAX) {
      const part = box.slice(i, i + BATCH_MAX);
      try { conn.send(part.length === 1 ? part[0] : { t: "__b", l: part }); traffic.sent++; } catch (_) { return; }
    }
  }

  // ── The fast channel ───────────────────────────────────────────────────────
  function openFast(conn) {
    const pc = conn.peerConnection;
    if (!pc?.createDataChannel || fast.has(conn)) return;
    try {
      const channel = pc.createDataChannel("fast", { negotiated: true, id: FAST_ID, ordered: false, maxRetransmits: 0 });
      channel.binaryType = "arraybuffer";
      channel.onmessage = e => { if (e.data instanceof ArrayBuffer) handleFast(conn, new Uint8Array(e.data)); };
      fast.set(conn, channel);
    } catch (err) { console.warn("[netcode] no fast channel:", err); }
  }

  function sendFast(conn, data) {
    const channel = fast.get(conn);
    if (channel?.readyState === "open") {
      if (channel.bufferedAmount > FAST_LINK_BYTES) { traffic.skipped++; return; }
      try { channel.send(data); traffic.sent++; traffic.out += data.byteLength; } catch (_) { /* the next one will do */ }
    } else if (conn.open && waiting(conn) < FAST_LINK_BYTES) {
      // Not open yet, or this browser would not: the slow way, as text.
      sendRaw(conn, { t: "__f", d: btoa(String.fromCharCode(...data)) });
    }
  }

  function handleFast(conn, data) {
    if (connections.get(conn.peer) !== conn || data.length < 2 || data.length > MAX_MSG_BYTES || !checkRateLimit(conn.peer)) return;
    touch(conn.peer);
    traffic.got++; traffic.in += data.byteLength;
    const kind = data[0];
    if (isHost) {
      if (kind !== FAST_STATE || data.length > 250) return;
      const slot = slots.get(conn.peer);
      if (!slot) return;
      const place = data.slice(1);
      states.set(slot, { data: place, sent: false });
      emit("state", place, conn.peer);
      // Paused, or in a background tab: nobody draws here, but the others still want to see each other.
      if (performance.now() - lastFlush > 120) sendPlayers(null);
      return;
    }
    if (conn.peer !== currentHostId()) return;
    if (kind === FAST_WORLD) emit("world", data.subarray(1), conn.peer);
    else if (kind === FAST_PLAYERS) {
      for (let p = 1; p + 2 <= data.length;) {
        const from = playerAt(data[p]), size = data[p + 1];
        p += 2;
        if (p + size > data.length) return;
        if (from && from !== selfId) emit("state", data.subarray(p, p + size), from);
        p += size;
      }
    }
  }

  function playerAt(slot) {
    for (const [id, s] of slots) if (s === slot) return id;
    return null;
  }

  // Host: everybody's newest place to everybody else, in one message each.
  function sendPlayers(own) {
    lastFlush = performance.now();
    const fresh = [];
    if (own) fresh.push([0, own]);
    for (const [slot, place] of states) if (!place.sent) { place.sent = true; fresh.push([slot, place.data]); }
    for (const [id, conn] of connections) {
      const mine = slots.get(id);
      let size = 1;
      for (const [slot, data] of fresh) if (slot !== mine) size += 2 + data.length;
      if (size === 1) continue;
      const out = new Uint8Array(size);
      out[0] = FAST_PLAYERS;
      let p = 1;
      for (const [slot, data] of fresh) if (slot !== mine) { out[p] = slot; out[p + 1] = data.length; out.set(data, p + 2); p += 2 + data.length; }
      sendFast(conn, out);
    }
  }

  function sendState(data) {
    if (isHost) { sendPlayers(data); return; }
    const out = new Uint8Array(data.length + 1);
    out[0] = FAST_STATE; out.set(data, 1);
    for (const conn of connections.values()) sendFast(conn, out);
  }

  function sendWorld(data) {
    if (!isHost) return;
    const out = new Uint8Array(data.length + 1);
    out[0] = FAST_WORLD; out.set(data, 1);
    for (const conn of connections.values()) sendFast(conn, out);
  }

  // ── Peer tracking ──────────────────────────────────────────────────────────
  function touch(peerId) {
    if (peerId) lastSeen.set(peerId, performance.now());
  }

  // `said`: they told us they were going, so there is no point in calling again.
  function dropConnection(peerId, said = false) {
    if (!connections.has(peerId)) return;
    const conn = connections.get(peerId);
    const wasHostConn = !isHost && peerId === currentHostId();
    flush(conn);
    connections.delete(peerId);
    fast.delete(conn);
    lastSeen.delete(peerId);
    msgCounts.delete(peerId);
    roundTrips.delete(peerId);
    if (isHost) { states.delete(slots.get(peerId)); slots.delete(peerId); }
    try { conn?.close(); } catch (_) { /* ignore */ }
    if (wasHostConn && roomCode && !migrating && !said) { redialHost(peerId); return; }
    emit("peerleave", peerId);

    if (isHost) {
      // Lost a guest — succession order changed, tell everyone.
      broadcastRoster();
    } else if (wasHostConn && roomCode && !migrating) {
      // Lost the host — start a P2P migration round instead of ending the session.
      beginMigration();
    }
  }

  // False means: throw this one away.
  function checkRateLimit(peerId, count = 1) {
    const now = performance.now(), rate = isHost ? RATE_GUEST : RATE_HOST;
    let rec = msgCounts.get(peerId);
    if (!rec) { rec = { left: rate * RATE_BURST, at: now, flood: 0 }; msgCounts.set(peerId, rec); }
    const more = (now - rec.at) / 1000 * rate;
    rec.at = now;
    rec.left = Math.min(rate * RATE_BURST, rec.left + more);
    rec.flood = Math.max(0, rec.flood - more);
    if (rec.left >= count) { rec.left -= count; return true; }
    traffic.dropped += count;
    rec.flood += count;
    if (rec.flood > FLOOD) dropConnection(peerId);
    return false;
  }

  // Writing every message out again to measure it cost more than reading it. Flat and short ones are small by themselves.
  function tooBig(data) {
    let keys = 0;
    for (const key in data) {
      const v = data[key];
      if (++keys > 40 || (typeof v === "string" && v.length > 256) || (v && typeof v === "object")) return estimateMsgSize(data) > MAX_MSG_BYTES;
    }
    return false;
  }

  function estimateMsgSize(data) {
    try { return messageEncoder.encode(JSON.stringify(data)).byteLength; } catch (_) { return Infinity; }
  }

  // ── Heartbeat ──────────────────────────────────────────────────────────────
  function startHeartbeat() {
    if (heartbeatTimer) return;
    let last = performance.now();
    heartbeatTimer = setInterval(() => {
      const now = performance.now();
      // It was this computer that stood still (loading, a sleeping laptop): what the others sent meanwhile is still in the queue.
      if (now - last > HEARTBEAT_MS + 1500) for (const id of connections.keys()) touch(id);
      last = now;
      for (const [id, conn] of connections) {
        const seen = lastSeen.get(id) ?? now;
        if (!conn.open || now - seen > (isHost ? STALE_MS : HOST_STALE_MS)) { dropConnection(id); continue; }
        sendRaw(conn, { t: "__ping", ts: Math.round(now) });
      }
    }, HEARTBEAT_MS);
  }

  // ── Incoming data handler ─────────────────────────────────────────────────
  function handleIncomingData(conn, data) {
    if (connections.get(conn.peer) !== conn) return; // an old link of somebody who came back
    if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.t !== "string") return;
    traffic.got++;
    const list = data.t === "__b" ? data.l : null;
    if (list) {
      if (!Array.isArray(list) || list.length > BATCH_MAX) return;
      for (const one of list) if (one?.t !== "__b") handleMessage(conn, one);
    } else handleMessage(conn, data);
  }

  function handleMessage(conn, data) {
    // Internal control traffic shares the same budget as gameplay traffic.
    if (!checkRateLimit(conn.peer)) return;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    if (typeof data.t !== "string" || data.t.length > 32) return;
    if (tooBig(data)) return;
    touch(conn.peer);

    if (data.t === "__ping") { sendRaw(conn, { t: "__pong", ts: typeof data.ts === "number" ? data.ts : 0 }); return; }
    if (data.t === "__pong") {
      const took = performance.now() - data.ts;
      if (took >= 0 && took < 60_000) { const was = roundTrips.get(conn.peer); roundTrips.set(conn.peer, was === undefined ? took : was + (took - was) * .3); }
      return;
    }
    if (data.t === "__f") {
      try { if (typeof data.d === "string") handleFast(conn, Uint8Array.from(atob(data.d), c => c.charCodeAt(0))); } catch (_) { /* not ours */ }
      return;
    }
    if (data.t === "__bye") { dropConnection(conn.peer, true); return; }

    // Only a guest hears these, and only from its host.
    if (data.t === "__roster" || data.t === "__r" || data.t === "__no") {
      if (isHost || conn.peer !== currentHostId()) return;
      if (data.t === "__roster") readRoster(data);
      else if (data.t === "__no") {
        emit("fatal", { type: "refused", message: String(data.why || "The host said no.").slice(0, 160) });
        close();
      } else {
        const from = playerAt(data.s);
        if (from && data.s !== 0 && from !== selfId && data.m && typeof data.m === "object" && RELAYED.has(data.m.t)) emit("data", data.m, from);
      }
      return;
    }

    emit("data", data, conn.peer);
    if (isHost && connections.has(conn.peer) && RELAYED.has(data.t)) relay(data, conn.peer);
  }

  // Who is here, in the order they would take over, and their numbers.
  function readRoster(data) {
    if (!Array.isArray(data.order) || !Array.isArray(data.slots)) return;
    succession = data.order.filter(x => typeof x === "string").slice(0, MAX_GUESTS + 1);
    if (Number.isFinite(data.gen)) hostGen = data.gen;
    const now = new Map();
    for (const one of data.slots.slice(0, MAX_GUESTS + 1)) if (Array.isArray(one) && typeof one[0] === "string" && Number.isInteger(one[1])) now.set(one[0], one[1]);
    const gone = [...slots.keys()].filter(id => !now.has(id)), come = [...now.keys()].filter(id => !slots.has(id));
    slots.clear();
    for (const [id, slot] of now) slots.set(id, slot);
    const host = currentHostId();
    for (const id of gone) if (id !== selfId && id !== host) emit("peerleave", id);
    for (const id of come) if (id !== selfId && id !== host) emit("peerhere", id);
  }

  // Attach diagnostics to the underlying RTCPeerConnection so an ICE/NAT failure
  // is reported as exactly that — not mistaken for "server down". The broker
  // (signalling) and the P2P data channel (ICE) are separate; this distinguishes
  // them. peerConnection may not exist yet, so poll briefly until it appears.
  function attachIceDiagnostics(conn) {
    let tries = 0;
    const wire = () => {
      const pc = conn.peerConnection;
      if (!pc) {
        if (tries++ < 40) setTimeout(wire, 150);
        return;
      }
      pc.addEventListener("iceconnectionstatechange", () => {
        const st = pc.iceConnectionState;
        if (st === "failed") {
          // ICE exhausted every candidate pair. This is a NAT-traversal failure:
          // at least one peer is behind a symmetric/CGNAT and no TURN relay is
          // available. Signalling was fine — the direct P2P path could not form.
          emit("icefailed", {
            peer: conn.peer,
            hasTurn: hasRelay(),
            message: noLinkMessage(),
          });
        }
      });
    };
    wire();
  }

  // ── Connection setup ───────────────────────────────────────────────────────
  function setupConnection(conn, { joinTimeout = false } = {}) {
    let openTimer = null;
    attachIceDiagnostics(conn);

    if (joinTimeout) {
      openTimer = setTimeout(() => {
        if (!connections.size) {
          try { conn.close(); } catch (_) { /* ignore */ }
          emit("fatal", { type: "join-timeout", message: noLinkMessage() });
          destroyPeer();
        }
      }, JOIN_TIMEOUT_MS);
    }

    conn.on("open", () => {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (isHost) {
        const why = conn.metadata?.v !== undefined && conn.metadata.v !== NET_VERSION ? "You and the host have different versions of the game. Both reload the page, then try again."
          : connections.size >= MAX_GUESTS && !connections.has(conn.peer) ? "That game is full." : "";
        if (why) {
          try { conn.send({ t: "__no", why }); } catch (_) { /* ignore */ }
          setTimeout(() => { try { conn.close(); } catch (_) { /* ignore */ } }, 1500);
          return;
        }
        if (!slots.has(conn.peer)) { while ([...slots.values()].includes(nextSlot)) nextSlot = nextSlot % 200 + 1; slots.set(conn.peer, nextSlot); nextSlot = nextSlot % 200 + 1; }
      } else {
        if (conn.peer !== currentHostId()) {
          // Several ids were tried at once (see `join`): the first to answer is the host.
          const gen = connections.size ? -1 : genOf(conn.peer);
          if (gen < 0) { try { conn.close(); } catch (_) { /* ignore */ } return; }
          hostGen = gen;
        }
        slots.set(conn.peer, 0);
      }
      // Somebody whose line broke and who called again: the old link must not take the new one down with it.
      const old = connections.get(conn.peer);
      connections.set(conn.peer, conn);
      if (old && old !== conn) { fast.delete(old); try { old.close(); } catch (_) { /* ignore */ } }
      openFast(conn);
      touch(conn.peer);
      msgCounts.delete(conn.peer);
      const back = redialing;
      stopRedial();
      reconnectAttempts = 0; // successful connection resets backoff
      _isReconnecting   = false;

      // Migration success: a follower just (re)connected to the new host.
      if (migrating && !isHost && conn.peer === currentHostId()) {
        migrating = false;
        if (_migrationRoundTimer) { clearTimeout(_migrationRoundTimer); _migrationRoundTimer = null; }
        emit("hostmigrated", { hostId: conn.peer, gen: hostGen, oldId: _migrationCandidates[migrationRound] });
      }

      // Host just gained/lost a guest → refresh and rebroadcast the succession order.
      if (isHost) broadcastRoster();

      if (back && !isHost) emit("reconnected");
      else emit("peerjoin", conn.peer);
    });

    conn.on("data",  data  => handleIncomingData(conn, data));
    conn.on("close", ()    => { if (openTimer) { clearTimeout(openTimer); openTimer = null; } if (connections.get(conn.peer) === conn) dropConnection(conn.peer); });
    conn.on("error", err   => {
      if (err?.type === "message-too-big") { console.warn("[netcode] a message was too long to send"); return; }
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (connections.get(conn.peer) === conn) dropConnection(conn.peer);
      emit("error", err);
    });
  }

  // ── Peer lifecycle ─────────────────────────────────────────────────────────
  // PeerJS fires "close" while it is being destroyed. Let go of it first, or that
  // close is taken for a lost connection: it covered up the real reason a join
  // failed, and ended the game for a guest who was taking over as host.
  function dropPeer() {
    const old = peer;
    peer = null;
    try { old?.destroy(); } catch (_) { /* ignore */ }
  }

  function destroyPeer() {
    if (heartbeatTimer)  { clearInterval(heartbeatTimer);  heartbeatTimer = null; }
    if (reconnectTimer)  { clearTimeout(reconnectTimer);   reconnectTimer = null; }
    if (rosterTimer)     { clearInterval(rosterTimer);     rosterTimer = null; }
    if (_migrationRoundTimer) { clearTimeout(_migrationRoundTimer); _migrationRoundTimer = null; }
    stopRedial();
    connections.clear(); fast.clear(); outbox.clear(); slots.clear(); states.clear(); roundTrips.clear();
    dropPeer();
    peer              = null;
    isHost            = false;
    selfId            = null;
    roomCode          = null;
    _isReconnecting   = false;
    reconnectAttempts = 0;
    migrating         = false;
    hostGen           = 0;
    succession        = [];
  }

  // Broker disconnected — schedule an exponential-backoff reconnect.
  // No hard cap: we keep trying until the user explicitly closes the session
  // or the peer is destroyed. The UI is notified via "reconnecting" each attempt.
  function scheduleReconnect() {
    if (!peer || reconnectTimer) return;
    _isReconnecting = true;
    reconnectAttempts++;
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** (reconnectAttempts - 1), RECONNECT_MAX_MS);
    emit("reconnecting", { attempt: reconnectAttempts, delayMs: delay });
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!peer) return;
      try {
        peer.reconnect(); // answers with "open" again: see onBroker
      } catch (_) {
        // If reconnect() itself throws the peer is too broken — schedule again.
        scheduleReconnect();
      }
    }, delay);
  }

  // The room server answered: the first time, or again after the line to it broke. The game itself does not go
  // through it, so losing it only matters to somebody who still wants to join.
  function onBroker(first) {
    let opened = false;
    peer.on("open", id => {
      if (opened) { _isReconnecting = false; reconnectAttempts = 0; emit("reconnected"); return; }
      opened = true;
      first(id);
    });
  }

  // True if the room server's trouble may be ignored for now: people are playing.
  function playsOn(err) {
    if (!connections.size || !peer || peer.destroyed) return false;
    scheduleReconnect();
    return !!err;
  }

  // Host-only: pass a guest's event on, saying whose it is. Damage only concerns the one it hits.
  function relay(data, fromId) {
    const slot = slots.get(fromId), wrapped = { t: "__r", s: slot, m: data };
    if (data.t === "pdamage") { if (connections.has(data.target) && data.target !== fromId) sendRaw(connections.get(data.target), wrapped); return; }
    for (const [id, conn] of connections) if (id !== fromId) sendRaw(conn, wrapped);
  }

  // ── A broken line ──────────────────────────────────────────────────────────
  // The host went silent. It may well be there still and only the line gone, so call it again before anybody takes over.
  let redialing = false, redialEnd = null;
  function stopRedial() {
    redialing = false;
    dialAgain = null;
    if (redialEnd) { clearTimeout(redialEnd); redialEnd = null; }
  }
  function redialHost(hostId) {
    if (redialing) return;
    redialing = true;
    emit("reconnecting", { attempt: 1, delayMs: 0 });
    keepDialing(hostId, () => redialing);
    redialEnd = setTimeout(() => { stopRedial(); emit("peerleave", hostId); if (roomCode && !migrating) beginMigration(); }, REDIAL_MS);
  }

  // One call at a time, and another only when that one has failed. Two that overlap can each be the one the other side
  // hangs up. The room server holds a call for somebody who is not there yet, so calling early is fine.
  let dialAgain = null;
  function keepDialing(id, wanted) {
    const dial = () => {
      if (dialAgain !== dial || !wanted() || isHost || !peer || peer.destroyed || connections.has(id)) return;
      if (peer.disconnected) { setTimeout(dial, 700); return; } // our own line to the room server has to come back first
      try {
        const conn = peer.connect(id, dialOptions());
        conn.on("error", () => setTimeout(dial, 400));
        setupConnection(conn);
      } catch (_) { setTimeout(dial, 700); }
    };
    dialAgain = dial;
    dial();
  }

  function dialOptions(extra = {}) {
    return { reliable: true, serialization: "json", metadata: { role: "guest", v: NET_VERSION, ...extra } };
  }

  // ── Host migration ─────────────────────────────────────────────────────────
  // Well-known host id for a given generation. Gen 0 keeps the original code so
  // first-time joiners work; later generations append a suffix so a new host can
  // claim its id immediately without waiting for the broker to free the old one.
  function hostIdFor(code, gen) {
    return ROOM_PREFIX + code + (gen > 0 ? `_g${gen}` : "");
  }
  function genOf(id) {
    for (let gen = 0; gen < 9; gen++) if (roomCode && hostIdFor(roomCode, gen) === id) return gen;
    return -1;
  }
  function currentHostId() {
    return roomCode ? hostIdFor(roomCode, hostGen) : null;
  }

  // Host: succession = self + guests in join order (Map preserves insertion order).
  function rebuildSuccession() {
    succession = [selfId, ...connections.keys()].filter(Boolean);
  }
  function broadcastRoster() {
    if (!isHost) return;
    rebuildSuccession();
    slots.set(selfId, 0);
    const msg = { t: "__roster", gen: hostGen, order: succession, slots: [...slots] };
    for (const conn of connections.values()) sendRaw(conn, msg);
  }
  function startRosterBroadcast() {
    if (rosterTimer) return;
    rosterTimer = setInterval(broadcastRoster, ROSTER_BROADCAST_MS);
  }

  // Promote this (guest) peer to host by claiming a fresh well-known id.
  function promoteToHost(gen) {
    dropPeer();
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    connections.clear(); lastSeen.clear(); msgCounts.clear(); fast.clear(); outbox.clear(); slots.clear(); states.clear(); roundTrips.clear();
    const oldId = selfId;

    isHost   = true;
    hostGen  = gen;
    migrating = false;
    const newId = hostIdFor(roomCode, gen);
    peer = new Peer(newId, peerOptions());

    onBroker(id => {
      selfId = id;
      rebuildSuccession();
      startHeartbeat();
      startRosterBroadcast();
      emit("becamehost", { code: roomCode, gen, oldId });
      emit("ready", roomCode, true);
    });
    peer.on("connection", conn => setupConnection(conn));
    peer.on("error", err => {
      if (playsOn(err)) return;
      // Somebody else took over already: this player was away and its list of who is next is old. Join them.
      if (err?.type === "unavailable-id") { followInstead(gen); return; }
      emit("error", err);
    });
    peer.on("disconnected", () => { if (peer) scheduleReconnect(); });
    peer.on("close", () => { if (!peer) return; emit("fatal", { type: "socket-closed", message: "Lost connection to signalling server." }); destroyPeer(); });
  }

  function followInstead(gen) {
    dropPeer();
    isHost = false;
    migrating = true;
    peer = new Peer(peerOptions());
    onBroker(id => { selfId = id; startHeartbeat(); followNewHost(gen); });
    listenAsGuest(roomCode);
    watchRound(gen);
  }

  // Follower: call the new host until it answers or the round ends.
  function followNewHost(gen) {
    keepDialing(hostIdFor(roomCode, gen), () => migrating && hostGen === gen);
  }

  // Begin (or advance) a migration round. Deterministic across all peers:
  // round k → successor at index k of the surviving candidates becomes host at
  // generation (baseGen + 1 + k). Everyone targets the same derived id.
  let _migrationBaseGen = 0;
  let _migrationCandidates = [];
  function beginMigration() {
    if (isHost) return;
    const deadHostId = currentHostId();

    if (!migrating) {
      // First entry: snapshot the candidate order (everyone but the dead host).
      migrating = true;
      migrationRound = 0;
      _migrationBaseGen = hostGen;
      _migrationCandidates = succession.filter(id => id && id !== deadHostId);
      emit("migrating", { candidates: _migrationCandidates.slice() });
    } else {
      // Previous round's designated host failed — advance.
      migrationRound++;
    }

    const k = migrationRound;
    if (k >= _migrationCandidates.length) {
      // No surviving successor could take over — give up, surface the failure.
      migrating = false;
      emit("fatal", { type: "migration-failed", message: "Host left and no successor could take over — session ended." });
      destroyPeer();
      return;
    }

    const gen = _migrationBaseGen + 1 + k;
    const designated = _migrationCandidates[k];
    // Track the round's target generation so currentHostId() resolves to the new host.
    hostGen = gen;

    if (designated === selfId) {
      promoteToHost(gen);
      return; // host has no round watchdog — it either claims the id or errors out.
    }

    followNewHost(gen);
    watchRound(gen);
  }
  // If this round doesn't produce a live host, advance to the next.
  function watchRound(gen) {
    if (_migrationRoundTimer) clearTimeout(_migrationRoundTimer);
    _migrationRoundTimer = setTimeout(() => {
      if (!migrating || isHost) return;
      if (!connections.has(hostIdFor(roomCode, gen))) beginMigration(); // advance to round k+1
    }, MIGRATION_ROUND_MS);
  }
  let _migrationRoundTimer = null;

  // ── Public API ─────────────────────────────────────────────────────────────
  function host(code) {
    isHost   = true;
    roomCode = code;
    hostGen  = 0;
    peer     = new Peer(ROOM_PREFIX + code, peerOptions());

    onBroker(id => { selfId = id; rebuildSuccession(); startHeartbeat(); startRosterBroadcast(); emit("ready", code, true); });
    peer.on("connection", conn => setupConnection(conn));
    peer.on("error", err => {
      if (playsOn(err)) return;
      const isFatal = FATAL_PEER_ERRORS.has(err?.type) || err?.type === "unavailable-id";
      const message = err?.type === "unavailable-id"
        ? "Room code already in use — click Host Game again for a new code."
        : (err?.message || String(err?.type || err));
      emit("error", { ...err, message });
      if (isFatal) { emit("fatal", { ...err, message }); destroyPeer(); }
    });
    peer.on("close", () => { if (!peer) return;
      emit("fatal", { type: "socket-closed", message: "Lost connection to signalling server." });
      destroyPeer();
    });
    peer.on("disconnected", () => { if (peer) scheduleReconnect(); });
  }

  function join(code) {
    isHost   = false;
    roomCode = code;
    peer     = new Peer(peerOptions());

    onBroker(id => {
      selfId = id;
      setupConnection(peer.connect(ROOM_PREFIX + code, dialOptions()), { joinTimeout: true });
      startHeartbeat();
      emit("ready", code, false);
    });
    listenAsGuest(code);
  }

  function listenAsGuest(code) {
    // After a host has left, the game lives on under the code's next ids: try those too before saying there is no room.
    let missing = 0;
    const TRIES = 4;
    peer.on("error", err => {
      const type = err?.type;
      if (type === "peer-unavailable" && (migrating || redialing || connections.size)) { const again = dialAgain; if (again) setTimeout(again, 200); return; } // the next host is not there yet
      if (type === "peer-unavailable" && ++missing < TRIES) {
        if (missing === 1) for (let gen = 1; gen < TRIES; gen++) setupConnection(peer.connect(hostIdFor(code, gen), dialOptions()));
        return;
      }
      if (type !== "peer-unavailable" && playsOn(err)) return;
      const isFatal = FATAL_PEER_ERRORS.has(type);
      let message;
      if (type === "peer-unavailable") {
        message = isLanMode()
          ? "Room not found on local broker — is the host running with the same ?peerhost= address?"
          : "Room not found — check the code and make sure the host has started the game.";
      } else {
        message = err?.message || String(err);
      }
      emit("error", { ...err, message });
      if (isFatal || type === "peer-unavailable") { emit("fatal", { type, message }); destroyPeer(); }
    });

    peer.on("close", () => { if (!peer) return;
      emit("fatal", { type: "socket-closed", message: "Lost connection to signalling server." });
      destroyPeer();
    });
    peer.on("disconnected", () => { if (peer) scheduleReconnect(); });
  }

  function send(msg) {
    for (const conn of connections.values()) sendRaw(conn, msg);
  }

  function sendTo(id, msg) {
    const conn = connections.get(id);
    sendRaw(conn, msg);
  }

  function close() {
    for (const conn of connections.values()) {
      sendRaw(conn, { t: "__bye" });
      flush(conn);
      // Closing at once would throw the goodbye away.
      setTimeout(() => { try { conn.close(); } catch (_) { /* ignore */ } }, 250);
    }
    const old = peer;
    peer = null; // let it live until the goodbyes are out
    lastSeen.clear();
    msgCounts.clear();
    destroyPeer();
    setTimeout(() => { try { old?.destroy(); } catch (_) { /* ignore */ } }, 400);
  }

  return {
    host, join, send, sendTo, sendState, sendWorld,
    /** Milliseconds there and back to a player we are linked to; for a guest without an id, to the host. */
    roundTrip: (id = currentHostId()) => roundTrips.get(id),
    stats: () => ({ ...traffic, waiting: Math.max(0, ...[...connections.values()].map(waiting)), fast: [...fast.values()].filter(c => c.readyState === "open").length }),
    kick: dropConnection,
    on,
    close,
    isLanMode,
    get isHost()         { return isHost; },
    get selfId()         { return selfId; },
    get roomCode()       { return roomCode; },
    get hostId()         { return currentHostId(); },
    get peerIds()        { return [...connections.keys()]; },
    get peerCount()      { return connections.size; },
    get active()         { return peer != null; },
    get isReconnecting() { return _isReconnecting; },
    get isMigrating()    { return migrating; },
    get hostGeneration() { return hostGen; },
    get succession()     { return succession.slice(); },
  };
}
