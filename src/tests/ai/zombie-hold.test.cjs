// A zombie that takes hold of you (modules/zombie_hold.ts), in the game's own code on the real map.
const test = require("node:test"), assert = require("node:assert/strict");
const { createSim, loadZombieMoves, loadModule } = require("../helpers/enemy-sim.cjs");
const AT = { x: 38, z: 177 };

async function fight(name, away) {
  const sim = await createSim({ seed: 3 }), moves = loadZombieMoves().moves;
  Object.assign(sim.player, AT);
  const attack = (z, move) => {
    const e = sim.spawn("Zombie", AT.x, AT.z + z);
    Object.assign(e, { aggroed: true, zombieAnimLocked: false, attackCooldown: 0 });
    e.mesh.rotation.y = z > 0 ? 0 : Math.PI;                                       // facing the player
    e.strike = { name: move, time: 0, hits: moves[move].hits, seconds: moves[move].seconds, landed: 0, weight: 1, leap: move === "pounce" };
    return e;
  };
  return { sim, attack, e: attack(away, name), run(seconds, each = () => {}) { for (let t = 0; t < seconds; t += 1 / 60) { each(t); sim.step(); } } };
}
const gap = (sim, e) => Math.hypot(e.mesh.position.x - sim.player.x, e.mesh.position.z - sim.player.z);

for (const [name, away, bites] of [["latch", 1.2, 2], ["climb", 1.2, 3], ["pounce", 3.4, 3]]) test(`${name}: has you, bites and stays on you`, async () => {
  const { sim, e, run } = await fight(name, away), hold = loadModule("modules/zombie_hold.ts").HOLDS[name];
  run(hold.from + .05); assert.equal(e.strike.held, "local");
  run(hold.to - hold.from - .1, () => { sim.player.z -= .3 * 3.5 / 60; });          // dragging it along
  assert.equal(e.strike.held, "local"); assert.ok(gap(sim, e) < .95, `${gap(sim, e)} m away`);
  assert.equal(sim.blows.length, bites);
});
test("enough bullets make it let go", async () => {
  const { sim, e, run } = await fight("latch", 1.2);
  run(.5); assert.ok(e.strike.held); e.hp -= e.maxHp * .35; run(.05);
  assert.equal(e.strike, null); assert.ok(e.hitStagger > .5); assert.equal(sim.blows.length, 0);
});
test("only one at a time", async () => {
  const { sim, attack, e, run } = await fight("latch", 1.2), other = attack(-1.2, "latch");
  run(.6); assert.equal([e, other].filter(z => z.strike?.held).length, 1);
});
test("a step aside beats the leap", async () => {
  const { sim, e, run } = await fight("pounce", 3.4);
  run(1.3, t => { if (t > .42) sim.player.x += 3.15 / 60; });
  assert.equal(e.strike.name, "pounceMiss"); assert.equal(sim.blows.length, 0);
});
