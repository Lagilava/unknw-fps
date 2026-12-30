// The zombies' Blender moves: that the file is whole, that every strain has its own, and that blows land when they say.
const test = require("node:test"), assert = require("node:assert/strict");
const { createSim, loadZombieMoves } = require("./helpers/enemy-sim.cjs");

test("every move a strain asks for is in the file, and closes or lands", () => {
  const { code, moves } = loadZombieMoves(), stock = ["run", "walk", "idle", "scream"];
  assert.ok(Object.keys(moves).length >= 25);
  for (const s of code.STRAINS) {
    for (const name of [s.chase, s.prowl, s.idle, ...s.blows, ...s.rises, ...s.notice.filter(Boolean)]) assert.ok(moves[name] || stock.includes(name), `${s.name}: ${name}`);
    for (const name of s.blows) { const m = moves[name]; assert.ok(m.hits.length && m.hits[0] >= .3 && m.hits.at(-1) < m.seconds * .88, `${name} lands at ${m.hits}`); }
  }
  for (const key of ["chase", "blows"]) { const all = code.STRAINS.map(s => String(s[key])); assert.equal(new Set(all).size, all.length, `two strains share their ${key}`); }
  const pace = code.STRAINS.reduce((sum, s) => sum + s.pace, 0) / code.STRAINS.length;
  assert.ok(Math.abs(pace - 1) < .03, `average pace ${pace}`);
  for (const [name, m] of Object.entries(moves)) if (m.loop) for (const t of m.clip.tracks) {
    if (t.times.length < 2 || !t.name.endsWith("quaternion")) continue;
    const v = t.values, n = v.length, dot = Math.abs(v[0] * v[n - 4] + v[1] * v[n - 3] + v[2] * v[n - 2] + v[3] * v[n - 1]);
    assert.ok(dot > .9999, `${name} does not close at ${t.name}`);
  }
});

test("zombies reach a player who stands still and hurt them about as fast as before", async () => {
  const sim = await createSim({ seed: 5 });
  sim.player.x = 0; sim.player.z = -4;
  const e = sim.spawn("Zombie", 3, -4); e.damage = [11, 17];
  for (let i = 0; i < 60 * 40; i++) sim.step();
  const from = sim.blows[0].time, total = sim.blows.reduce((n, b) => n + b.amount, 0) / (sim.time - from);
  assert.ok(total > 13 && total < 27, `${total.toFixed(1)} damage a second (it was about 20)`);
  assert.ok(e.mesh.position.distanceTo({ x: 0, y: e.mesh.position.y, z: -4 }) < 1.6);
});

test("a step back beats a blow that is already on its way", async () => {
  const sim = await createSim({ seed: 9 });
  sim.player.x = 0; sim.player.z = -4;
  const e = sim.spawn("Zombie", 2.5, -4);
  while (!e.strike && sim.time < 10) sim.step();
  assert.ok(e.strike); sim.blows.length = 0;
  sim.player.x = -4;
  for (let i = 0; i < 25; i++) sim.step();
  assert.equal(sim.blows.length, 0);
});

test("a slam that finds nobody goes on to the floor", async () => {
  const sim = await createSim({ seed: 9 }), { moves } = loadZombieMoves(), at = { hit: moves.hammer, miss: moves.hammerMiss };
  assert.ok(at.miss.hits[0] > at.hit.hits[0] + .02, "the floor is further down than you are");
  sim.player.x = 0; sim.player.z = -4;
  const e = sim.spawn("Zombie", 2.5, -4);
  while (!e.strike && sim.time < 10) sim.step();
  e.strike = { name: "hammer", time: 0, hits: at.hit.hits, seconds: at.hit.seconds, landed: 0, weight: 2 };
  sim.blows.length = 0; sim.player.x = -4;
  while (e.strike && !e.strike.landed && sim.time < 20) sim.step();
  assert.equal(e.strike?.name, "hammerMiss"); assert.equal(sim.blows.length, 0);
});
