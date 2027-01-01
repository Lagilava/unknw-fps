// The Seraph's teleport (modules/ai/seraph_hunt.ts): it used to land beside the player and hurt nobody, ever.
const test = require("node:test"), assert = require("node:assert/strict");
const { createSim, loadModule } = require("../helpers/enemy-sim.cjs");
const { HUNT, GONE, LAST, startHunt, stepHunt, shows, placeToShow, behind } = loadModule("modules/ai/seraph_hunt.ts");
const DT = 1 / 60;
const me = (more = {}) => ({ id: "local", x: 0, z: 0, vx: 0, vz: 0, look: { x: 0, z: 0, dirX: 1, dirZ: 0 }, ...more });
const open = { open: () => true, sees: () => true, random: Math.random };

test("it is seen in front of you, and strikes from behind", () => {
  for (let i = 0; i < 200; i++) {
    const t = me(), h = startHunt({ x: 9, z: 3 }, 1), seen = [];
    for (let k = 0; k < 900; k++) { const e = stepHunt(h, t, open, DT); if (e) seen.push(e); if (e === "stare") assert.ok(behind(t, h.to) < .9); if (e === "strike") { assert.ok(behind(t, h.to) > 2); assert.ok(Math.hypot(h.to.x, h.to.z) < HUNT.reach); } if (e === "over") break; }
    assert.deepEqual(seen, ["gone", "stare", "vanish", "gone", "strike", "cut", "over"]);
  }
});
test("with no room anywhere it stays where it is", () => {
  const h = startHunt({ x: 9, z: 3 }, 2), shut = { ...open, open: () => false }; let e;
  for (let k = 0; k < 60 && !e; k++) e = stepHunt(h, me(), shut, DT);
  assert.equal(e, "over"); assert.equal(h.to.x, 9); assert.equal(placeToShow(me(), h.to, shut), null);
});
test("early weeks give one look at most, later ones up to two", () => {
  const most = wave => Math.max(...Array.from({ length: 300 }, () => shows(wave, Math.random)));
  assert.equal(most(4), 1); assert.equal(most(20), 2);
});

async function hunted(seed, player) {
  const sim = await createSim({ seed, hunts: true }), P = Object.assign(sim.player, { x: 2, z: 58, look: { x: 2, z: 58, dirX: 1, dirZ: 0 } });
  const s = sim.spawn("Blink Seraph", -10, 58); let strikes = 0, was = null, gone = 0;
  for (let i = 0; i < 40 * 60; i++) {
    const h = s.hunt; player?.(P, s, h); P.look.x = P.x; P.look.z = P.z;
    sim.step(DT);
    const stage = s.hunt?.stage ?? null;
    if (stage === "gone") { gone++; assert.ok(s.phaseOut >= GONE && !s.mesh.visible); assert.equal(s.hunt.last, s.phaseOut === LAST); } else assert.ok(s.mesh.visible && !(s.phaseOut >= GONE));
    if (stage === "strike" && was !== "strike") { strikes++; assert.ok(!sim.scope.physicsBlocksAt(s.mesh.position.x, s.mesh.position.z, .4)); }
    was = stage;
  }
  const hits = sim.blows.filter(b => b.amount >= 14 && b.amount <= 20).length;
  return { strikes, hits, gone, s, sim };
}
test("it comes often, and hurts whoever just stands there", async () => {
  const { strikes, hits, gone } = await hunted(3);
  assert.ok(strikes >= 4, `${strikes} strikes in 40 s`); assert.equal(hits, strikes); assert.ok(gone > 0);
});
test("moving off as it comes out is enough", async () => {
  let clock = 0;
  const { strikes, hits } = await hunted(4, (P, s, h) => {
    clock = h?.stage === "strike" ? clock + DT : 0;
    const back = !clock && Math.hypot(P.x - 2, P.z - 58) > .3, fast = clock > .15 ? 7.56 : back ? 3 : 0;      // a sprint or a roll, a human moment late
    const dx = back ? 2 - P.x : P.x - s.mesh.position.x, dz = back ? 58 - P.z : P.z - s.mesh.position.z, d = Math.hypot(dx, dz) || 1;
    P.x += dx / d * fast * DT; P.z += dz / d * fast * DT;
  });
  assert.ok(strikes >= 3); assert.ok(hits <= strikes * .2, `${hits} of ${strikes}`);
});
test("breaking its stance ends the hunt, and it is whole again", async () => {
  const sim = await createSim({ seed: 2, hunts: true }); Object.assign(sim.player, { x: 2, z: 58 });
  const s = sim.spawn("Blink Seraph", -8, 58);
  for (let i = 0; i < 1200 && s.hunt?.stage !== "strike"; i++) sim.step(DT);
  assert.equal(s.hunt?.stage, "strike"); sim.blows.length = 0;
  sim.game.dropEnemyAbilities(s);
  assert.equal(s.hunt, null); assert.equal(s.phaseOut, 0); assert.equal(s.lightningWindUp, 0); assert.ok(s.mesh.visible); assert.ok(s.teleportCooldown > 2);
  for (let i = 0; i < 60; i++) sim.step(DT);
  assert.equal(sim.blows.length, 0);
});
test("only the Seraph teleports, and the Cherub's field is wide but can be left", async () => {
  const types = (await createSim()).game.ENEMY_TYPES;
  assert.deepEqual(types.filter(t => t.teleport).map(t => t.name), ["Blink Seraph"]);
  const emp = types.find(t => t.emp).emp;
  assert.ok(emp.radius >= 8);
});
