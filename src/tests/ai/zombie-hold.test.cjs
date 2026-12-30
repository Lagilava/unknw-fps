// A zombie that takes hold of you (modules/zombie_hold.ts), in the game's own code on the real map.
const test = require("node:test"), assert = require("node:assert/strict");
const { createSim, loadZombieMoves, loadModule } = require("../helpers/enemy-sim.cjs");
const AT = { x: 38, z: 177 };

/** `way`: from which side it comes, in degrees round the player: 0 ahead, their left counts up. */
async function fight(name, away, way = 20) {
  const sim = await createSim({ seed: 3 }), moves = loadZombieMoves().moves;
  Object.assign(sim.player, AT, { turn: .7 });
  const attack = (far, way, move) => {
    const a = sim.player.turn + way * Math.PI / 180, e = sim.spawn("Zombie", AT.x - Math.sin(a) * far, AT.z - Math.cos(a) * far);
    Object.assign(e, { aggroed: true, zombieAnimLocked: false, attackCooldown: 0 });
    e.mesh.rotation.y = e.visualYaw = a + Math.PI;                                 // facing the player
    e.strike = { name: move, time: 0, hits: moves[move].hits, seconds: moves[move].seconds, landed: 0, weight: 1, leap: move === "pounce" };
    return e;
  };
  return { sim, attack, e: attack(away, way, name), run(seconds, each = () => {}) { for (let t = 0; t < seconds; t += 1 / 60) { each(t); sim.step(); } } };
}
const gap = (sim, e) => Math.hypot(e.mesh.position.x - sim.player.x, e.mesh.position.z - sim.player.z);

for (const [name, away, bites] of [["latch", 1.2, 2], ["climb", 1.2, 3], ["pounce", 3.4, 3]]) test(`${name}: has you, bites and stays on you`, async () => {
  const { sim, e, run } = await fight(name, away), hold = loadModule("modules/zombie_hold.ts").HOLDS[name];
  run(hold.from + .05); assert.equal(e.strike.held, "local");
  // Dragging it along and turning at once: it keeps its place on you, so its teeth and hands do too.
  const track = loadZombieMoves().moves[name].hold, { standAt } = loadModule("modules/zombie_hold.ts"), place = {};
  let worst = 0, turned = 0;
  run(hold.to - hold.from - .1, t => {
    if (t > .35) { standAt(place, name, track, e.strike.time, sim.player); worst = Math.max(worst, Math.hypot(place.x - e.mesh.position.x, place.z - e.mesh.position.z)); turned = Math.max(turned, Math.abs(Math.sin((place.turn - e.mesh.rotation.y) / 2) * 2)); }
    sim.player.z -= .3 * 3.5 / 60; sim.player.turn += 1.2 / 60;
  });
  assert.equal(e.strike.held, "local"); assert.ok(worst < .05, `${worst} m off its place`); assert.ok(turned < .06, `${turned} radians off`);
  assert.equal(sim.blows.length, bites);
});
test("enough bullets make it let go", async () => {
  const { sim, e, run } = await fight("latch", 1.2);
  run(.5); assert.ok(e.strike.held); e.hp -= e.maxHp * .35; run(.05);
  assert.equal(e.strike, null); assert.ok(e.hitStagger > .5); assert.equal(sim.blows.length, 0);
});
test("only one at a time, and the others do not push it off", async () => {
  const { sim, attack, run } = await fight("latch", 1.2), pack = sim.live; let most = 0, seen = 0;
  for (const way of [-60, 60, 110, 180]) attack(1.4, way, "latch").strike = null;
  run(6, () => { const n = pack.filter(z => z.strike?.held && z.strike.time < 1.8).length; most = Math.max(most, n); seen += n; });
  assert.equal(most, 1); assert.ok(seen > 60, `held for ${seen} frames`);
});
test("a step aside beats the leap", async () => {
  const { sim, e, run } = await fight("pounce", 3.4);
  run(1.3, t => { if (t > .42) sim.player.x += 3.15 / 60; });
  assert.equal(e.strike.name, "pounceMiss"); assert.equal(sim.blows.length, 0);
});
test("comes round to your left from anywhere it may, never through you", async () => {
  const { sim, attack, run } = await fight("latch", 9), { HOLDS, HOLD } = loadModule("modules/zombie_hold.ts"), lost = [];
  for (const name of ["latch", "climb"]) for (const way of [HOLD.side[0] + 2, 0, 40, 80, 98, 120, HOLD.side[1] - 2]) for (const far of [.9, 1.5]) {
    if (way > (HOLDS[name].round ?? 180)) continue;
    sim.live.length = 0;
    const e = attack(far, way, name); let near = 9;
    run(HOLDS[name].from + .1, () => { near = Math.min(near, gap(sim, e)); });
    if (!e.strike.held || near < .6) lost.push(`${name} from ${way} at ${far}: ${e.strike.held ? "has you" : "misses"}, nearest ${near.toFixed(2)} m`);
  }
  assert.deepEqual(lost, []);
});
test("run, and it closes its arms on nothing", async () => {
  const { sim, e, run } = await fight("latch", 1.2);
  run(.6, () => { sim.player.x += 7.56 / 60; }); assert.equal(e.strike.held, undefined); assert.equal(sim.blows.length, 0);
});
