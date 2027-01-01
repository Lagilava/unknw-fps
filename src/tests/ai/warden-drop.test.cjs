// The Warden (modules/ai/warden_drop.ts): its bolt and barrage used to fall behind anybody who walked, and it backed away up close.
const test = require("node:test"), assert = require("node:assert/strict");
const { createSim, loadModule } = require("../helpers/enemy-sim.cjs");
const { DROP, startDrop, stepDrop, heightOf, bodyAt, waveReaches, lanceAim, lanceLock, shellAt, BARRAGE } = loadModule("modules/ai/warden_drop.ts");
const DT = 1 / 60, open = { open: () => true };
/** Runs one drop against `move(t, stage, drop)`; says how far the player was from the mark when it landed. */
function run(move) {
  const t = { id: "local", x: 0, z: 0, vx: 0, vz: 0 }, d = startDrop({ x: 12, z: 0 }, t), seen = []; let miss = null, top = 0, wave = false, last = bodyAt(d);
  for (let i = 0; i < 600; i++) {
    move?.(t, d.stage, d); const e = stepDrop(d, t, open, DT), at = bodyAt(d); if (e) seen.push(e); top = Math.max(top, heightOf(d));
    assert.ok(Math.hypot(at.x - last.x, at.z - last.z) < .7, "it never jumps from place to place"); last = at;
    const far = Math.hypot(t.x - d.x, t.z - d.z); if (e === "crash") { miss = far; assert.ok(Math.abs(Math.hypot(at.x - d.x, at.z - d.z) - DROP.short) < .01); } if (waveReaches(d, far)) wave = true; if (e === "over") break;
  }
  return { seen, miss, top, wave };
}
const go = v => t => { t.z += v * DT; };
test("it rises, hangs over you, and comes down on the mark", () => {
  const { seen, miss, top } = run();
  assert.deepEqual(seen, ["rise", "hang", "lock", "crash", "over"]); assert.ok(miss < .1); assert.ok(top > DROP.height - .1);
});
test("a jog does not lose it, leaving when the mark stops does, and then there is the wave", () => {
  assert.ok(run(go(3.5)).miss < DROP.reach);
  let late = 0; const away = run((t, stage) => { if (stage === "lock" && (late += DT) > .25) t.z += 7.56 * DT; });
  assert.ok(away.miss > DROP.reach * .95, `${away.miss}`); assert.ok(away.wave || away.miss < DROP.reach);
  assert.ok(!run((t, stage, d) => { if (stage !== "gather") t.z = d.z + DROP.wave + 1; }).wave, "far enough away nothing reaches you");
});
test("the bolt reckons with a runner, and a change of mind beats it", () => {
  const bolt = (v, turns) => { const t = { x: 0, z: 0, vx: v, vz: 0 }; let at = { x: 0, z: 0 }; for (let left = 1; left > 0; left -= DT) { if (left > lanceLock(9)) at = lanceAim(at, t, left, DT); if (turns && left < lanceLock(9) - .25) t.vx = -7.56; t.x += t.vx * DT; } return Math.hypot(t.x - at.x, t.z - at.z); };
  for (const v of [0, 3.5, 7.56]) assert.ok(bolt(v) < 1.5, `straight on at ${v}: ${bolt(v)}`);
  assert.ok(bolt(3.5, true) > 1.55); assert.ok(lanceLock(1) > lanceLock(5));
});
test("every other shell falls where you are going", () => {
  const t = { x: 0, z: 0, vx: 6, vz: 0 }, half = () => .5;
  assert.equal(shellAt(2, { x: 9, z: 0 }, t, half).x, 0); assert.ok(Math.abs(shellAt(3, { x: 9, z: 0 }, t, half).x - 6 * BARRAGE.fuse) < .01);
});
async function fight(seed, wave, seconds, player, before) {
  const sim = await createSim({ seed, arms: true }); sim.scope.game.wave = wave;
  const P = Object.assign(sim.player, { x: 2, z: 58, y: 1.65 }), w = sim.spawn("Siege Drone", -10, 58, wave); before?.(w); let drops = 0, was = null;
  for (let i = 0; i < seconds * 60; i++) { player?.(P, w); sim.step(DT); if (w.drop && !was) drops++; was = w.drop; if (!w.drop && w.soar <= 0) assert.ok(!sim.scope.physicsBlocksAt(w.mesh.position.x, w.mesh.position.z, .3)); }
  return { sim, w, drops };
}
test("it drops on players from week two, in the real arena, and never under a roof", async () => {
  const keepAway = (P, w) => { w.lightningStreamTimer = w.barrageCooldown = 9; const d = Math.hypot(P.x - w.mesh.position.x, P.z - w.mesh.position.z); if (!w.drop && d < 5) { w.mesh.position.x = -8; w.mesh.position.z = 58; } };
  const first = await fight(3, 1, 20, keepAway), later = await fight(3, 5, 30, keepAway);
  assert.equal(first.drops, 0); assert.ok(later.drops >= 2, `${later.drops} drops`); assert.ok(later.sim.blows.length >= later.drops - 1);
  const was = later.sim.world.env.roofedAt; later.sim.world.env.roofedAt = () => true; later.w.drop = null; later.w.dropCooldown = 0;
  for (let i = 0; i < 300; i++) { later.w.mesh.position.x = -8; later.sim.step(DT); assert.ok(!later.w.drop); } later.sim.world.env.roofedAt = was;
});
test("the simple drone of the lowest graphics level finishes it too", async () => {
  const { w, sim } = await fight(3, 5, 0); w.mesh.userData.siegeCharacterModel = false; w.dropCooldown = 0; let crash = 0, top = 0;
  for (let i = 0; i < 900 && !crash; i++) { w.lightningStreamTimer = w.barrageCooldown = 9; sim.step(DT); top = Math.max(top, w.soar); if (w.drop?.stage === "spent") crash = i; }
  assert.ok(crash, "it came down"); assert.ok(top > 3);
});
test("knocked out of its stance up there, it falls without the blow", async () => {
  const { sim, w } = await fight(4, 5, 0); w.dropCooldown = 0; w.barrageCooldown = 99; w.lightningStreamTimer = 9;
  for (let i = 0; i < 900 && w.drop?.stage !== "hang"; i++) { w.lightningStreamTimer = 9; sim.step(DT); }
  assert.equal(w.drop?.stage, "hang"); assert.ok(w.soar > DROP.height - 1); sim.blows.length = 0; w.stability.staggered = 1.2; sim.game.dropEnemyAbilities(w);
  assert.equal(w.drop, null); assert.equal(w.dropPhase, 0);
  for (let i = 0; i < 60; i++) sim.step(DT);
  assert.ok(Math.abs(w.soar) < .01); assert.equal(sim.blows.length, 0);
});
test("it gives no ground to somebody at arm's length", async () => {
  const { sim, w } = await fight(5, 5, 0); w.lightningStreamTimer = w.barrageCooldown = w.dropCooldown = 99; w.mesh.position.set(-1, 0, 58); let most = 0;
  for (let i = 0; i < 360; i++) { w.lightningStreamTimer = w.barrageCooldown = w.dropCooldown = 99; sim.step(DT); most = Math.max(most, Math.hypot(w.mesh.position.x - 2, w.mesh.position.z - 58)); }
  assert.ok(most < 5.6, `${most.toFixed(1)} m`);
});
