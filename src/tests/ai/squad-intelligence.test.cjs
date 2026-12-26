// What the enemies know and how they work together: the shipped squad code, alone and on the real map.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSim, loadModule } = require("../helpers/enemy-sim.cjs");
const { createSquadDirector } = loadModule("modules/ai/squad_director.ts");
const { createCoverResolver } = loadModule("modules/ai/cover_resolver.ts");
const { createAttackCoordinator } = loadModule("modules/ai/attack_coordinator.ts");
const { createPlayerHabits } = loadModule("modules/ai/player_habits.ts");
const { watchProgress, newRecovery } = loadModule("modules/ai/navigation_recovery.ts");

const DT = 1 / 30;
/** An open floor with one long wall along x = 0 from z = -10 to 10, and crates where asked. */
function floor(crates = []) {
  let state = 7;
  const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
  const height = (x, z) => Math.abs(x) < .5 && Math.abs(z) < 10 ? 3 : crates.some(c => Math.abs(x - c.x) < .6 && Math.abs(z - c.z) < .6) ? 1.1 : 0;
  const world = {
    random, height, open: (x, z) => !height(x, z) && !height(x + .5, z) && !height(x - .5, z) && !height(x, z + .5) && !height(x, z - .5),
    nearestOpen: (x, z) => ({ x: Math.abs(x) < 1.2 && Math.abs(z) < 10.5 ? Math.sign(x || 1) * 1.6 : x, z }),
    clear(ax, az, bx, bz) { for (let i = 1; i < 60; i++) if (height(ax + (bx - ax) * i / 60, az + (bz - az) * i / 60) > 2) return false; return true; },
  };
  return world;
}
const enemy = (typeName, x, z, look = null) => {
  const drone = /Drone|Seraph|Cherub/.test(typeName), to = look || { x: x, z: z + 1 };
  return { alive: true, typeName, hp: 100, maxHp: 100, mesh: { position: { x, y: 0, z }, rotation: { y: Math.atan2(to.x - x, to.z - z) + (drone ? 0 : Math.PI) } } };
};
const player = (x, z) => ({ id: "me", x, z, vx: 0, vz: 0 });
/** Runs the squad's thinking with everyone standing where they are. */
function run(ai, pack, target, seconds, each) {
  for (let t = 0; t < seconds; t += DT) { ai.update(pack, DT); for (const e of pack) if (e.alive) ai.think(e, target, DT); each?.(t); }
}
const forget = (...pack) => { for (const e of pack) { e.mind.memory = null; e.mind.state = "patrol"; e.mind.search = null; } };

test("nobody sees through a wall, and a look takes a moment", () => {
  const ai = createSquadDirector(floor()), e = enemy("Cloned Ghost", -12, 0, { x: 12, z: 0 }), target = player(12, 0);
  run(ai, [e], target, 2);
  assert.equal(e.mind.sees, false);
  assert.ok(e.mind.memory, "it was told where to go when the wave began");
  Object.assign(target, { x: -2, z: 0 });
  ai.think(e, target, DT);
  assert.equal(e.mind.sees, false, "no instant recognition");
  let seen = 0; run(ai, [e], target, 1.5, t => { if (e.mind.sees && !seen) seen = t; });
  assert.ok(seen > .08 && seen < .8, `recognised after ${seen}`);
  assert.equal(e.mind.state, "engage");
});

test("someone with their back turned does not see you, and hears you run", () => {
  const ai = createSquadDirector(floor()), e = enemy("Cloned Ghost", -20, 0, { x: -40, z: 0 }), target = player(-8, 0);
  run(ai, [e], target, .1); forget(e); e.mind.sees = false;
  ai.update([e], 0); for (let i = 0; i < 20; i++) ai.think(e, target, DT);
  assert.equal(e.mind.sees, false);
  forget(e); ai.noise(target, 13);
  assert.equal(e.mind.state, "investigate");
  assert.ok(Math.hypot(e.mind.memory.x + 8, e.mind.memory.z) < 4, "a rough place");
});

test("a target that slips away is remembered, looked for, and in the end given up", () => {
  const ai = createSquadDirector(floor()), e = enemy("Cloned Ghost", -12, 0, { x: -3, z: 0 }), target = player(-3, 0);
  run(ai, [e], target, 1.5); assert.ok(e.mind.sees);
  Object.assign(target, { x: 200, z: 0 });
  const states = new Set(); let furthest = 0;
  run(ai, [e], target, 16, t => {
    states.add(e.mind.state); if (t > .3 && t < 8) furthest = Math.max(furthest, e.mind.beliefX);
    // It walks to wherever it believes them to be.
    const p = e.mesh.position, dx = e.mind.beliefX - p.x, dz = e.mind.beliefZ - p.z, d = Math.hypot(dx, dz); if (d > .2) { p.x += dx / d * 4 * DT; p.z += dz / d * 4 * DT; }
  });
  assert.ok(states.has("lost") && states.has("search"), [...states].join());
  assert.ok(furthest < 12, `followed them through the wall to ${furthest}`);
  assert.ok(states.has("patrol") || states.has("investigate"), "it stops looking, and is told again");
});

test("one who sees tells the others, after a moment", () => {
  const ai = createSquadDirector(floor()), a = enemy("Cloned Ghost", -10, 0, { x: -3, z: 0 }), b = enemy("Cloned Ghost", -14, 14, { x: -30, z: 14 }), target = player(-3, 0);
  run(ai, [a, b], target, .05); forget(a, b);
  let saw = 0, told = 0;
  run(ai, [a, b], target, 3, t => { if (a.mind.sees && !saw) saw = t; if (b.mind.state === "confirmed" && !told) { told = t; assert.equal(b.mind.sees, false); } });
  assert.ok(told > saw + .3, `seen at ${saw}, told at ${told}`);
});

test("a mixed squad deals out different jobs and keeps them for a while", () => {
  const ai = createSquadDirector(floor([{ x: -9, z: 4 }, { x: -11, z: -5 }])), target = player(-24, 0);
  const pack = [["Siege Drone", -8, 0], ["Null Cherub", -5, 3], ["Blink Seraph", -6, -4], ["Cloned Ghost", -8, 6], ["Cloned Ghost", -8, -7]].map(([n, x, z]) => enemy(n, x, z, target));
  let changes = 0; const last = new Map();
  run(ai, pack, target, 12, () => { for (const e of pack) { const r = e.mind.order.role; if (last.has(e) && last.get(e) !== r) changes++; last.set(e, r); } });
  const roles = pack.map(e => e.mind.order.role);
  assert.equal(roles[0], "leader"); assert.equal(roles[1], "disruptor"); assert.equal(roles[2], "flanker");
  assert.ok(new Set(roles).size >= 4, roles.join());
  assert.ok(changes <= 12, `${changes} changes of role in 12 s`);
  const spots = pack.map(e => e.mind.order.point).filter(Boolean);
  assert.ok(spots.length >= 4, "most have a place to be");
  for (const a of spots) for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.8, "two sent to one place");
});

test("losing the Warden breaks the squad up for a while, then someone else takes over", () => {
  const ai = createSquadDirector(floor()), target = player(-24, 0);
  const warden = enemy("Siege Drone", -10, 0, target), rest = [["Null Cherub", -8, 3], ["Cloned Ghost", -9, -4], ["Cloned Ghost", -9, 6]].map(([n, x, z]) => enemy(n, x, z, target)), pack = [warden, ...rest];
  run(ai, pack, target, 3); assert.equal(warden.mind.order.role, "leader");
  warden.alive = false; ai.fell(warden);
  run(ai, rest, target, 1); assert.ok(ai.broken(rest[0])); assert.ok(rest.every(e => e.mind.order.role !== "leader"));
  assert.equal(rest[0].mind.order.point, null, "a drone without its link holds no place");
  run(ai, rest, target, 7); assert.ok(!ai.broken(rest[0]));
  assert.ok(rest.some(e => e.mind.order.role === "leader" && e.typeName === "Cloned Ghost"));
});

test("the last one left hunts", () => {
  const ai = createSquadDirector(floor()), target = player(-24, 0), a = enemy("Null Cherub", -10, 0, target);
  run(ai, [a], target, 3); assert.equal(a.mind.order.role, "hunter"); assert.equal(a.mind.order.point, null);
});

test("cover stands between you and them, one body to a place", () => {
  const world = floor([{ x: 10, z: 0 }]), covers = createCoverResolver(world), threat = { x: 24, z: 0 }, wish = { from: { x: 6, z: 1 }, threat, range: 14, slack: 6, walk: 10, cover: 2, sight: 1 };
  covers.find("a", wish, 0); covers.work(400);
  const spot = covers.find("a", wish, 0);
  assert.ok(spot.covered && spot.low, JSON.stringify(spot));
  assert.ok(spot.x < 10 && Math.abs(spot.z) < 1.2, "behind the crate");
  covers.reserve("a", spot, 10);
  const other = covers.find("b", wish, 0);
  assert.ok(Math.hypot(other.x - spot.x, other.z - spot.z) >= 1.9);
  assert.ok(covers.covers(spot, threat) && !covers.covers(spot, { x: -20, z: 0 }), "good from one side only");
});

test("big attacks take turns and always leave a moment to react", () => {
  const ai = createAttackCoordinator(), names = ["a", "b", "c", "d", "e", "f"].map(id => ({ id })), starts = [];
  for (let t = 0; t < 30; t += .05) for (const [i, e] of names.entries()) {
    const type = ["heavy", "emp", "teleport", "area"][i % 4];
    if (!ai.holds(e, type) && ai.request(e, "me", type, t, 6)) starts.push({ t, type });
    assert.ok(ai.count("heavy") <= 1 && ai.count("area") <= 1 && ai.count("emp") <= 1 && ai.count("teleport") <= 1);
  }
  assert.ok(starts.length > 15, "they do attack");
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i].t - starts[i - 1].t >= .54, `two at once at ${starts[i].t}`);
  const duel = createAttackCoordinator();
  assert.ok(duel.request(names[0], "me", "heavy", 0, 1) && duel.request(names[0], "me", "emp", .01, 1), "one alone is not held back");
});

test("habits are learned from what is seen, and fade", () => {
  const h = createPlayerHabits(), t = player(0, 0);
  for (let i = 0; i < 48; i++) h.update(t, true, 20, { x: 20, z: 0 }, .25);
  assert.ok(h.now.still > .8 && h.now.far > .8 && h.now.close < .1);
  for (let i = 0; i < 100; i++) { t.vx = -6; t.x -= 1.5; h.update(t, true, 6, { x: t.x + 6, z: 0 }, .25); }
  assert.ok(h.now.still < .15 && h.now.sprint > .8 && h.now.leaving > .8, JSON.stringify(h.now));
});

test("getting nowhere leads from thinking again to asking for room to open ground", () => {
  const e = enemy("Zombie", 0, 0), mind = { stuck: newRecovery() }, steps = [];
  for (let t = 0; t < 16; t += DT) { const s = watchProgress(e, mind, 3, DT); if (s !== "none") steps.push(s); }
  assert.deepEqual([...new Set(steps)], ["replan", "sidestep", "backup", "room", "detour", "open", "relocate"]);
  for (let t = 0; t < 8; t += DT) { e.mesh.position.x += 3 * DT; assert.equal(watchProgress(e, mind, 3, DT), "none"); }
  assert.equal(mind.stuck.step, 0);
});

test("on the real map a crew spreads out, uses cover and never loses you for good", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 2, z: 58 });
  const pack = [[-30, 60], [-28, 52], [-31, 48], [-26, 66], [30, 60]].map(([x, z]) => sim.spawn("Cloned Ghost", x, z));
  let seen = 0, covered = 0, held = 0; const sides = new Set();
  for (let i = 0; i < 40 / DT; i++) {
    sim.step(DT); if (i % 15) continue;
    for (const e of pack) {
      const o = e.mind.order; if (e.mind.sees) seen++;
      if (o.arrived) { held++; if (o.covered) covered++; sides.add(Math.round(Math.atan2(e.mesh.position.z - 58, e.mesh.position.x - 2) * 4 / Math.PI)); }
    }
  }
  assert.ok(seen > 40, `saw the player ${seen} times`);
  assert.ok(covered > held * .4 && covered > 10, `${covered} of ${held} places were cover`);
  assert.ok(sides.size >= 3, "they came from several sides");
  // The player leaves the building.
  Object.assign(sim.player, { x: 14, z: 150 });
  let found = false; for (let i = 0; i < 90 / DT && !found; i++) { sim.step(DT); found = pack.some(e => e.mind.sees); }
  assert.ok(found, "and they find them again");
});
