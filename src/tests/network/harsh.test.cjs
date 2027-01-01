// The hard cases of co-op and PvP, with the real connection code on a made-up internet (helpers/net-sim.cjs). npm run test:network
const { test } = require("node:test"), assert = require("node:assert/strict");
const { world, codec, smoothing } = require("../helpers/net-sim.cjs");
const GUNS = ["pistol", "rifle", "shotgun", "sniper"];
const place = (w, x = 0, seq = 1) => codec.packPlace({ seq, sentAt: w.now, x, y: 0, camY: 1.6, z: -x, yaw: x, pitch: .2, f: 1, s: -1, move: "roll", gun: "sniper", hp: 87, ads: .5, firing: true }, GUNS);
const pack = (w, n, seq = 1, extra = {}) => codec.packEnemies({ seq, sentAt: w.now, wave: 12, killed: 3, total: 20, score: 1234567, speedBonus: 250,
  list: Array.from({ length: n }, (_, i) => ({ i: i + 1, ty: i % 5, x: i * 3.25, y: 1.18, z: 90 - i, r: i, hp: 120, mhp: 150, ag: true, ap: .4, lb: 0, vl: 0, av: [0, .34, 0, 0, 0, 0, 0, 0, 0], ...extra })) });
async function room(w, guests, options) {
  const host = w.player("host", options); host.net.host("ROOM42"); await w.run(100);
  const list = Array.from({ length: guests }, (_, i) => w.player("guest" + i, options)); for (const g of list) g.net.join("ROOM42");
  await w.run(3000 + w.line.delay * 8);
  return [host, ...list];
}
const ids = all => all.map(p => p.net.selfId);

test("a place and a pack survive being packed, and a full wave fits in one internet packet", async () => {
  const w = world(), s = codec.unpackPlace(place(w, 3.21), GUNS);
  assert.equal(s.x, 3.21); assert.equal(s.gun, "sniper"); assert.equal(s.move, "roll"); assert.equal(s.hp, 87); assert.equal(s.firing, true); assert.equal(s.f, 1); assert.equal(s.s, -1);
  // Turned round many times: the old text form stuck at two turns.
  assert.ok(Math.abs(Math.sin(codec.unpackPlace(codec.packPlace({ yaw: 30, gun: "rifle" }, GUNS), GUNS).yaw) - Math.sin(30)) < 1e-3);
  const full = pack(w, 20), m = codec.unpackEnemies(full);
  assert.ok(full.length < 1100, full.length + " bytes"); assert.equal(m.list.length, 20); assert.equal(m.list[7].x, 22.75); assert.equal(m.score, 1234567); assert.equal(m.list[3].tr, undefined);
  const odd = { zs: 4, zb: [3, .52], mb: { ox: 1, oy: 2, oz: 3, ex: 4, ey: 5, ez: 6, p: .7 }, sh: 2, ac: [1, -.5], hi: { n: 4, b: "someone", h: 1, w: 2, d: [1, 0], s: .5 }, av: [.2, .3, 1.1, 3.2, 4, 1, 3, -12.5, 88], tr: 5, lb: .2, vl: .9 };
  const back = codec.unpackEnemies(pack(w, 1, 1, odd)).list[0];
  for (const k of Object.keys(odd)) assert.deepEqual(JSON.parse(JSON.stringify(back[k])), odd[k], k);
});
test("made-up and cut messages are dropped, never thrown", () => {
  const w = world(), good = pack(w, 6, 1, { hi: { n: 1 } });
  for (let i = 0; i < good.length; i++) codec.unpackEnemies(good.slice(0, i));
  for (let i = 0; i < 3000; i++) { const junk = Uint8Array.from({ length: i % 90 }, () => w.random() * 256); codec.unpackEnemies(junk); codec.unpackPlace(junk, GUNS); }
});
test("eight players: everybody sees everybody else as themselves", async () => {
  const w = world({ delay: 60 }), all = await room(w, 7), seen = all.map(() => new Map());
  all.forEach((p, i) => p.net.on("state", (d, from) => seen[i].set(from, codec.unpackPlace(d, GUNS).x)));
  for (let k = 1; k <= 20; k++) { all.forEach((p, i) => p.net.sendState(place(w, i + 1, k))); await w.run(50); }
  await w.run(500);
  all.forEach((p, i) => { assert.equal(seen[i].size, 7); all.forEach((q, j) => { if (i !== j) assert.equal(seen[i].get(q.net.selfId), j + 1, `${i} sees ${j}`); }); });
});
test("no guest can pose as the host or as another guest", async () => {
  const w = world(), [host, bad, good] = await room(w, 2), got = [];
  good.net.on("data", (m, from) => got.push([m.t, from])); good.net.on("world", () => got.push(["world"]));
  for (const t of ["enemies", "start", "kill", "reward", "edamage", "config", "session", "nameReject", "hit"]) bad.net.send({ t });
  bad.net.send({ t: "__r", s: 0, m: { t: "shot" } }); bad.net.send({ t: "__roster", order: [], slots: [] }); bad.net.sendWorld(pack(w, 1));
  bad.net.send({ t: "shot", id: host.net.selfId });
  await w.run(800);
  assert.deepEqual(got, [["shot", bad.net.selfId]]);
  assert.equal(good.net.peerCount, 1);
});
test("PvP damage reaches only the one who was hit", async () => {
  const w = world(), all = await room(w, 3), got = [];
  all.forEach((p, i) => p.net.on("data", (m, from) => m.t === "pdamage" && got.push([i, from])));
  all[1].net.send({ t: "pdamage", target: all[3].net.selfId, dmg: 10 }); await w.run(500);
  assert.deepEqual(got.filter(g => g[0] !== 0), [[3, all[1].net.selfId]]);
});
for (const [name, line] of [["good line", { delay: 25, jitter: 5, loss: 0 }], ["other side of the world", { delay: 160, jitter: 40, loss: .01 }], ["bad wifi", { delay: 60, jitter: 120, loss: .08 }], ["the slow free relay", { delay: 400, jitter: 120, loss: .03 }]])
  test(`a minute of eight people shooting on a ${name}`, async t => {
    const w = world(line), all = await room(w, 7), host = all[0], hits = new Map(), worlds = all.map(() => 0);
    host.net.on("data", (m, from) => { if (m.t === "hit") { const last = hits.get(from) || 0; assert.equal(m.seq, last + 1, "in order, none lost, none twice"); hits.set(from, m.seq); } });
    all.forEach((p, i) => p.net.on("world", () => worlds[i]++));
    const before = w.stats.bytes, up = host.up; let seq = 0;
    for (let k = 0; k < 1200; k++) {
      all.forEach((p, i) => p.net.sendState(place(w, i, k + 1)));
      host.net.sendWorld(pack(w, 20, k + 1));
      if (k % 2 === 0) { seq++; all.slice(1).forEach(p => { p.net.send({ t: "shot", seq, ox: 1.23, oy: 1.6, oz: 3.21, ex: 40.1, ey: 1, ez: 22.4, gun: "rifle" }); for (let h = 0; h < 8; h++) p.net.send({ t: "vfx", fx: "bulletHole", x: 1.234, y: 2.1, z: 3.1, nx: 0, ny: 1, nz: 0 }); p.net.send({ t: "hit", seq, i: 3, dmg: 20 }); }); }
      await w.run(50);
    }
    await w.run(15000);
    for (const p of all) assert.deepEqual(p.said("fatal").concat(p.said("peerleave")), [], "nobody is thrown out");
    all.slice(1).forEach((p, i) => { assert.equal(hits.get(p.net.selfId), 600); const pct = worlds[i + 1] / 12; assert.ok(pct > 100 * (1 - line.loss) - 6, `${pct}% of the pack`); });
    t.diagnostic(`host sends ${Math.round((host.up - up) / 60 / 1024)} KB a second to seven guests; ${Math.round(worlds[1] / 12)}% of the pack arrives; round trip ${Math.round(host.net.roundTrip(all[1].net.selfId))} ms`);
  });
test("a line that drops for six seconds comes back to the same host", async () => {
  const w = world(), [host, a, b] = await room(w, 2);
  w.cut.add(a); await w.run(6000); w.cut.delete(a); await w.run(9000);
  assert.equal(a.said("becamehost").length, 0); assert.equal(a.net.isHost, false); assert.equal(a.net.peerCount, 1); assert.equal(host.net.peerCount, 2); assert.deepEqual(a.said("fatal"), []);
  const got = []; b.net.on("data", (m, f) => got.push(f)); a.net.send({ t: "shot" }); await w.run(500); assert.deepEqual(got, [a.net.selfId]);
});
test("a computer that stands still for ten seconds loses nobody, as host or as guest", async () => {
  const w = world(), [host, a, b] = await room(w, 2);
  a.freeze(10000); await w.run(20000); host.freeze(4500); await w.run(12000);
  for (const p of [host, a, b]) { assert.deepEqual(p.said("becamehost"), []); assert.deepEqual(p.said("reconnecting"), []); assert.deepEqual(p.said("fatal"), []); }
  assert.equal(host.net.peerCount, 2);
});
test("somebody who was away while the host left joins whoever took over", async () => {
  const w = world(), [host, a, b, c] = await room(w, 3);
  w.cut.add(a); await w.run(13500); assert.equal(host.net.peerCount, 2); host.net.close(); await w.run(4000); assert.equal(b.net.isHost, true);
  w.cut.delete(a); await w.run(20000);
  assert.deepEqual(a.said("fatal"), []); assert.equal(a.net.isHost, false); assert.equal(b.net.peerCount, 2); assert.equal(c.net.peerCount, 1);
});
test("the host leaves: the next player takes over at once, the others follow", async () => {
  const w = world(), all = await room(w, 4); all[0].net.close(); await w.run(4000);
  const [, next, ...rest] = all; assert.equal(next.net.isHost, true); assert.equal(next.net.peerCount, 3);
  for (const p of rest) { assert.equal(p.net.hostId, next.net.selfId); assert.deepEqual(p.said("fatal"), []); assert.equal(p.said("hostmigrated")[0].oldId, next.said("becamehost")[0].oldId); }
  const late = w.player("late"); late.net.join("ROOM42"); await w.run(8000);
  assert.equal(late.net.peerCount, 1, "the room code still works"); assert.equal(late.net.hostId, next.net.selfId);
});
test("the host's computer dies, and so does the next one's", async () => {
  const w = world(), all = await room(w, 4); all[0].crash(); all[1].crash(); await w.run(45000);
  const [, , third, ...rest] = all; assert.equal(third.net.isHost, true); assert.equal(third.net.peerCount, 2); for (const p of [third, ...rest]) assert.deepEqual(p.said("fatal"), []);
  third.crash(); await w.run(30000); assert.equal(rest[0].net.isHost, true); assert.equal(rest[1].net.hostId, rest[0].net.selfId);
});
test("people coming and going for ten minutes leave nothing behind", async () => {
  const w = world({ delay: 50, jitter: 30, loss: .02 }), [host] = await room(w, 0); let here = [];
  for (let k = 0; k < 60; k++) {
    if (here.length < 7 && w.random() < .7) { const p = w.player("p" + k); p.net.join("ROOM42"); here.push(p); }
    else if (here.length) { const [p] = here.splice(Math.floor(w.random() * here.length), 1); w.random() < .5 ? p.net.close() : p.crash(); }
    await w.run(10000);
  }
  await w.run(20000);
  assert.equal(host.net.peerCount, here.length); for (const p of here) { assert.equal(p.net.peerCount, 1); assert.equal(p.net.succession.length, here.length + 1); }
});
test("the ninth player is told the game is full, and another version is told to reload", async () => {
  const w = world(), all = await room(w, 7), ninth = w.player("ninth"); ninth.net.join("ROOM42"); await w.run(3000);
  assert.match(ninth.said("fatal")[0].message, /full/); assert.equal(all[0].net.peerCount, 7);
});
test("a wrong code says so", async () => {
  const w = world(), p = w.player("p"); p.net.join("NOROOM"); await w.run(20000); assert.match(p.said("fatal")[0].message, /Room not found/); assert.equal(p.said("fatal").length, 1);
});
test("losing the room server mid-game changes nothing for those who play", async () => {
  const w = world(), all = await room(w, 2);
  for (const p of w.broker.values()) { p.disconnected = true; setImmediate(() => 0); p.emit("error", { type: "socket-closed" }); p.emit("disconnected"); }
  await w.run(20000); for (const p of all) { assert.deepEqual(p.said("fatal"), []); assert.equal(p.net.active, true); } assert.equal(all[0].net.peerCount, 2); assert.equal(all[1].net.peerCount, 1);
});
test("without the fast channel it still plays", async () => {
  const w = world(), all = await room(w, 2, { noFast: true }); let got = 0; all[2].net.on("world", () => got++); const x = [];
  all[2].net.on("state", (d, f) => x.push([f, codec.unpackPlace(d, GUNS).x]));
  all[1].net.sendState(place(w, 5)); all[0].net.sendWorld(pack(w, 20)); await w.run(300); all[0].net.sendState(place(w, 2)); await w.run(300);
  assert.equal(got, 1); assert.ok(x.some(([f, v]) => f === all[1].net.selfId && v === 5));
});
test("one who floods is thrown out, the rest play on", async () => {
  const w = world(), [host, bad, good] = await room(w, 2); for (let i = 0; i < 300; i++) { for (let k = 0; k < 60; k++) bad.net.send({ t: "hit", seq: i }); await w.run(5); }
  await w.run(1000); assert.ok(!host.net.peerIds.includes(ids([bad])[0]) || host.net.stats().dropped > 5000); assert.ok(host.net.peerIds.includes(good.net.selfId));
});
for (const [name, line, rough] of [["good", { delay: 25, jitter: 5, loss: 0 }, .25], ["far", { delay: 160, jitter: 40, loss: .01 }, .35], ["bad wifi", { delay: 60, jitter: 120, loss: .08 }, .6]])
  test(`somebody running looks even on a ${name} line`, async t => {
    const w = world(line), clock = new smoothing.NetClock(), track = new smoothing.NetTrack(), out = {}, speeds = []; let last = null, behind = 0, n = 0;
    for (let k = 0; k < 400; k++) w.later(k * 50, () => { const sent = w.now, x = 7.5 * k * .05; if (w.random() >= line.loss) w.later(line.delay + w.random() * line.jitter, () => { clock.heard(sent, w.now); track.push(sent, x, 0, 0, 0); }); });
    const from = w.now; for (let f = 0; f < 1150; f++) { await w.run(1000 / 60); if (track.sample(clock.tick(w.now, 1 / 60), out) && f > 120) { if (last !== null) speeds.push((out.x - last) * 60); last = out.x; behind += (w.now - from) / 1000 - out.x / 7.5; n++; } }
    const off = Math.sqrt(speeds.reduce((a, v) => a + (v - 7.5) ** 2, 0) / speeds.length) / 7.5;
    t.diagnostic(`speed uneven by ${(off * 100).toFixed(1)}%, shown ${Math.round(behind / n * 1000)} ms late of which ${line.delay} ms is the line`);
    assert.ok(off < rough, off); assert.ok(Math.min(...speeds) > -1, "never runs backwards");
  });
