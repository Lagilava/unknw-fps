// Every enemy type must be able to walk to a player anywhere in the world, without
// stopping on the way. Runs the shipped AI on the shipped map in plain Node.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSim } = require("../helpers/enemy-sim.cjs");

const DT = 1 / 40;
const TYPES = ["Zombie", "Cloned Ghost", "Siege Drone", "Null Cherub"];
// [spawn, player]: corner to corner, behind cover, out of each exit and back, deep street.
const CHASES = [
  [[-58, -30], [38, 100]], [[62, 2], [14, 113]], [[-26, 102], [8, 99]], [[-2, -30], [-3, 57]],
  [[26, 58], [38, 177]], [[-54, 114], [-39, 215]], [[10, 46], [27, 131]], [[34, 150], [2, 10]],
];

/** Walks one enemy at a standing player; returns how it went. */
function chase(sim, type, [sx, sz], [px, pz], limit = 160) {
  sim.live.length = 0;
  Object.assign(sim.player, { x: px, z: pz });
  const enemy = sim.spawn(type, sx, sz), p = enemy.mesh.position;
  let lastX = p.x, lastZ = p.z, stops = 0;
  for (let i = 1; i <= limit / DT; i++) {
    sim.step(DT);
    const dist = Math.hypot(p.x - px, p.z - pz);
    const arrived = type === "Zombie" ? dist <= 1.25 : dist < 15 && sim.game.hasLineOfSightWorld(p.x, p.z, px, pz, 0.22);
    if (arrived) return { arrived, stops };
    if (i % 80 === 0) { // every 2 s
      if (Math.hypot(p.x - lastX, p.z - lastZ) < 0.6) stops++;
      lastX = p.x; lastZ = p.z;
    }
  }
  return { arrived: false, stops, at: [p.x.toFixed(1), p.z.toFixed(1)] };
}

for (const type of TYPES) test(`${type} reaches the player anywhere, building and street`, async () => {
  const sim = await createSim();
  assert.equal(sim.world.exteriorError, null);
  assert.ok(sim.world.footprints.length > 50 && sim.world.props.length > 100, "map collision data loaded");
  for (const [from, to] of CHASES) {
    const run = chase(sim, type, from, to);
    assert.ok(run.arrived, `${type} ${from} -> ${to} gave up at ${run.at}`);
    assert.ok(run.stops <= 1, `${type} ${from} -> ${to} stood still ${run.stops} times`);
  }
});

test("an enemy left overlapping a wall walks out of it", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 2, z: 10 });
  const enemy = sim.spawn("Zombie", -26, 50), p = enemy.mesh.position; // 0.7 m into an island's edge
  assert.ok(sim.game.enemyBlockedAt(enemy, p.x, p.z), "starts blocked");
  for (let i = 0; i < 3 / DT; i++) sim.step(DT);
  assert.ok(!sim.game.enemyBlockedAt(enemy, p.x, p.z));
  assert.ok(Math.hypot(p.x + 26, p.z - 50) > 2, "and carries on");
});

test("a zombie holds its ground between swings", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 2, z: -10 });
  const enemy = sim.spawn("Zombie", 2, -4), p = enemy.mesh.position;
  for (let i = 0; i < 4 / DT; i++) sim.step(DT);
  for (let i = 0; i < 4 / DT; i++) { sim.step(DT); assert.ok(Math.hypot(p.x - 2, p.z + 10) < 1.3, "backed off"); }
});

test("bodies are solid: the player cannot run through an enemy, and no enemy walks into the player", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 2, z: -10 });
  TYPES.forEach((type, i) => sim.spawn(type, -4 + i * 3, -2));
  let nearest = Infinity;
  for (let i = 0; i < 10 / DT; i++) {
    sim.step(DT);
    for (const e of sim.live) if (!e.strike) nearest = Math.min(nearest, Math.hypot(e.mesh.position.x - 2, e.mesh.position.z + 10) - (e.gap ?? sim.game.bodyGap(e)));
  }
  assert.ok(nearest > -.02, `a body came ${(-nearest).toFixed(2)} m into the player`);

  // A sprint straight at each kind, in the movement's own 16 cm sub-steps: it is pushed round, never through.
  for (const e of sim.live) {
    e.strike = null; e.gap = undefined;
    const { x, z } = e.mesh.position;
    Object.assign(sim.player, { x, z: z - 3 });
    let worst = Infinity;
    for (let i = 0; i < 40; i++) {
      sim.player.z += .16;
      sim.game.solveBodies(() => true);
      worst = Math.min(worst, Math.hypot(sim.player.x - x, sim.player.z - z) - sim.game.bodyGap(e) + .001);
    }
    assert.ok(worst >= 0, `${e.typeName}: ran ${(-worst).toFixed(2)} m into it`);
    assert.ok(Math.abs(sim.player.x - x) > .05 || sim.player.z < z, `${e.typeName}: went through`);
  }
});

test("a mixed pack keeps moving and never overlaps solid geometry", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 24, z: 200 });
  const spots = [[-58, -30], [58, -30], [-58, 50], [58, 50], [-10, 70], [14, 18], [22, 110], [2, 58]];
  spots.forEach(([x, z], i) => sim.spawn(TYPES[i % TYPES.length], x, z));
  const last = sim.live.map(e => e.mesh.position.clone()), stops = sim.live.map(() => 0);
  for (let i = 1; i <= 50 / DT; i++) {
    sim.step(DT);
    if (i % 80) continue;
    sim.live.forEach((e, j) => {
      const p = e.mesh.position;
      assert.ok(!sim.game.enemyBlockedAt(e, p.x, p.z), `${e.typeName} inside something at ${p.x}, ${p.z}`);
      if (Math.hypot(p.x - 24, p.z - 200) > 16 && p.distanceTo(last[j]) < 0.6) stops[j]++;
      last[j].copy(p);
    });
  }
  assert.ok(stops.every(n => n <= 1), `stood still: ${stops}`);
});
