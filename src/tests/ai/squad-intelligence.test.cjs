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

test("nobody falls back because they are hurt", () => {
  const fight = hp => {
    const target = player(0, -14), ai = createSquadDirector(floor([{ x: -4, z: 2 }, { x: 5, z: 4 }])), went = [];
    const pack = [-6, -2, 3, 7].map(x => Object.assign(enemy("Cloned Ghost", x, 14, target), { hp }));
    run(ai, pack, target, 20, () => { for (const e of pack) { const o = e.mind.order; went.push(o.role, o.point && o.point.x, o.point && o.point.z); } });
    return went;
  };
  const hurt = fight(10);
  assert.ok(!hurt.includes("defender"), "a hurt one was sent to the back");
  assert.deepEqual(hurt, fight(100));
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

// ── The Warden falls (warden_fall.ts) ────────────────────────────────────────
const { FALL } = loadModule("modules/ai/warden_fall.ts");

test("when the Warden falls everyone answers within half a second, each kind in its own way, once", () => {
  const ai = createSquadDirector(floor([{ x: -20, z: 8 }, { x: -20, z: -8 }])), target = player(-24, 0);
  const make = list => list.map(([n, x, z]) => enemy(n, x, z, target));
  const warden = enemy("Siege Drone", -10, 0, target), [cherub, seraph, a, b] = make([["Null Cherub", -8, 3], ["Blink Seraph", -9, -5], ["Cloned Ghost", -9, -2], ["Cloned Ghost", -7, 6]]);
  const near = make([["Zombie", -14, 2], ["Zombie", -12, -4]]), far = make([["Zombie", -10, 28]]), all = [cherub, seraph, a, b, ...near, ...far];
  run(ai, [warden, ...all], target, 3);
  assert.ok(all.every(e => !ai.shock(e)));
  warden.alive = false; ai.fell(warden);
  const seen = new Map(all.map(e => [e, []])), first = new Map(); let t0 = 0;
  run(ai, all, target, 8, t => { t0 = t; for (const e of all) { const act = ai.shock(e), list = seen.get(e); if (act && !first.has(e)) first.set(e, t); if (act && list.at(-1) !== act) list.push(act); } });
  assert.deepEqual(seen.get(cherub), ["cut"]); assert.deepEqual(seen.get(seraph), ["cut"]);
  assert.deepEqual(seen.get(a), ["call", "flee"], "the nearest one shouts, then runs"); assert.deepEqual(seen.get(b), ["flee"]);
  for (const z of near) assert.deepEqual(seen.get(z), ["lift", "rush"]);
  assert.deepEqual(seen.get(far[0]), [], "too far away to feel it");
  for (const [e, t] of first) assert.ok(t <= FALL.latest + DT * 2, `${e.typeName} after ${t.toFixed(2)} s`);
  assert.ok(all.every(e => !ai.shock(e)), "and it is over");
});

test("a relay rush or a blackout is not shaken, and losing anyone else is no shock", () => {
  for (const [who, informed] of [["Siege Drone", true], ["Cloned Ghost", false]]) {
    const ai = createSquadDirector(floor()), target = player(-24, 0), lead = enemy(who, -10, 0, target), rest = [enemy("Null Cherub", -8, 3, target), enemy("Cloned Ghost", -9, -4, target)];
    for (let t = 0; t < 2; t += DT) { ai.update([lead, ...rest], DT); for (const e of [lead, ...rest]) ai.think(e, target, DT, informed); }
    lead.alive = false; ai.fell(lead);
    for (let t = 0; t < 1; t += DT) { ai.update(rest, DT); for (const e of rest) { ai.think(e, target, DT, informed); assert.equal(ai.shock(e), null); } }
  }
});

test("on the real map the crew runs from it, the drones hang there, and the fight goes on after", async () => {
  const sim = await createSim();
  Object.assign(sim.player, { x: 2, z: 58 });
  const at = [["Siege Drone", -14, 58], ["Cloned Ghost", -16, 55], ["Cloned Ghost", -18, 60], ["Null Cherub", -18, 57], ["Blink Seraph", -15, 62]];
  const [warden, a, b, cherub, seraph] = at.map(([n, x, z]) => sim.spawn(n, x, z));
  for (let i = 0; i < 2 / DT; i++) sim.step(DT);
  warden.alive = false; sim.live.splice(sim.live.indexOf(warden), 1); sim.game.getSquadAI().fell(warden);
  let ran = 0, cast = 0, top = 0;
  for (let i = 0; i < 3.4 / DT; i++) {
    const before = [a, b].map(e => ({ x: e.mesh.position.x, z: e.mesh.position.z })); sim.step(DT);
    [a, b].forEach((e, k) => { if (e.fleeing) { ran++; assert.ok(e.holdFire); top = Math.max(top, Math.hypot(e.mesh.position.x - before[k].x, e.mesh.position.z - before[k].z) / DT); } });
    if (i > .5 / DT) for (const e of [cherub, seraph]) if (e.lightningWindUp > 0 || e.empWindUp > 0 || e.megaBlastTimer > 0 || e.blinkHold > 0) cast++;
  }
  assert.equal(cast, 0, "nothing is cast without the link");
  assert.ok(ran > .6 / DT, `ran for ${(ran * DT).toFixed(1)} s`); assert.ok(top > 4 && top < 7.6, `${top.toFixed(1)} m/s`);
  let shot = false; for (let i = 0; i < 12 / DT; i++) { sim.step(DT); shot ||= [a, b].some(e => e.mind.sees && !e.holdFire); assert.ok(!a.shock || i < 3 / DT); }
  assert.ok(shot, "they come back into it");
});

// ── Decisions a player can see (squad_calls.ts, crew_characters.ts) ──────────────────────────
const { callFlank, newCallBook, CALLS, ACTS } = loadModule("modules/ai/squad_calls.ts");
const { CHARACTERS } = loadModule("modules/ai/crew_characters.ts");
const worker = (trade, x, z, look) => Object.assign(enemy("Cloned Ghost", x, z, look), { trade });
const looking = (p, at) => { const d = Math.hypot(at.x - p.x, at.z - p.z); p.look = { x: p.x, z: p.z, dirX: (at.x - p.x) / d, dirZ: (at.z - p.z) / d }; };

test("sending someone round is shouted, pointed at and covered, and called off if he falls", () => {
  const me = player(-30, 0), pack = [worker("foreman", -14, -4, me), worker("rigger", -14, 0, me), worker("welder", -14, 4, me), worker("groundworker", -12, 7, me)], ai = createSquadDirector(floor());
  let at = null; const seen = {};
  for (let t = 0; t < 14 && !at; t += DT) { run(ai, pack, me, DT); if (ai.act(pack[0])?.act === "flank") at = t; }
  assert.ok(at !== null, "nobody was sent");
  const arm = ai.act(pack[0]).way, goal = pack[1].mind.order.point, p = pack[0].mesh.position;
  assert.ok(Math.abs(Math.atan2(Math.sin(arm - Math.atan2(goal.z - p.z, goal.x - p.x)), Math.cos(arm - Math.atan2(goal.z - p.z, goal.x - p.x)))) < .01, "the arm points where he is going");
  assert.equal(ai.act(pack[1]), null, "he lets the shout go first");
  run(ai, pack, me, CALLS.tell + .1);
  assert.equal(ai.act(pack[1])?.act, "go"); assert.equal(ai.act(pack[2])?.act, "cover", "the welder keeps your head down");
  ai.fell(pack[1]); pack[1].alive = false;
  run(ai, pack, me, .5, () => { for (const e of pack) if (e.mind) { const a = ai.act(e)?.act; if (a) seen[a] = 1; } });
  assert.ok(seen.off, "nobody called it off");
});

test("a crosshair held on someone is noticed, one at a time, and a quick shot always beats it", () => {
  for (const [who, trade, want] of [["Cloned Ghost", "rigger", "dive"], ["Cloned Ghost", "sprayer", "dive"], ["Cloned Ghost", "carpenter", "step"], ["Cloned Ghost", "foreman", "step"], ["Blink Seraph", null, "slip"],
    ["Cloned Ghost", "groundworker", null], ["Cloned Ghost", "welder", null], ["Null Cherub", null, null], ["Zombie", null, null]]) {
    const me = player(-30, 0), e = Object.assign(enemy(who, -18, 0, me), { trade }), other = enemy(who === "Zombie" ? "Zombie" : "Cloned Ghost", -16, 8, me), ai = createSquadDirector(floor());
    run(ai, [e, other], me, 1.2);
    looking(me, e.mesh.position); let first = null, count = 0, last = null;
    for (let t = 0; t < 3.5; t += DT) { run(ai, [e, other], me, DT); const a = ai.act(e)?.act ?? null; if (a && first === null) { first = t; assert.equal(a, want, `${trade || who}`); } if (a && a !== last) count++; last = a; }
    if (!want) { assert.equal(first, null, `${trade || who} does not care`); continue; }
    assert.ok(first > .35 && first < .8, `${trade || who} noticed after ${first}`);
    assert.equal(count, 1, "and then not again for a while");
  }
  // Nobody dodges what it cannot see.
  const me = player(12, 0), e = worker("rigger", -12, 0, { x: -30, z: 0 }), ai = createSquadDirector(floor()); looking(me, e.mesh.position);
  run(ai, [e], me, 3, () => assert.equal(ai.act(e), null));
});

test("nobody jumps into a wall", () => {
  const me = player(-14, 0), e = worker("carpenter", -2, 0, me), ai = createSquadDirector({ ...floor(), open: (x, z) => Math.abs(z) < 1.4 }); looking(me, e.mesh.position);
  run(ai, [e, worker("welder", -2, 1, me)], me, 3, () => assert.ok(!["step", "dive"].includes(ai.act(e)?.act)));
});

test("reloading in their sight brings one of them forward, and hiding makes them ask", () => {
  const me = player(-34, 0), pack = [worker("foreman", -14, -4, me), worker("rigger", -14, 2, me), worker("welder", -14, 6, me)], ai = createSquadDirector(floor()), seen = {};
  const watch = () => { for (const e of pack) { const a = ai.act(e)?.act; if (a) seen[a] = 1; } };
  run(ai, pack, me, 1.2); me.reloading = true; run(ai, pack, me, 1.2, watch);
  assert.ok(seen.empty && seen.go, JSON.stringify(seen));
  me.reloading = false; run(ai, pack, me, 6);
  const hidden = player(12, 0); hidden.id = "me"; run(ai, pack, hidden, 4, watch);
  assert.ok(seen.where, JSON.stringify(seen));
});

test("losing the foreman rattles the crew for a moment; blackouts and relay rushes have none of this", () => {
  const make = () => { const me = player(-30, 0); return { me, pack: [worker("foreman", -14, -4, me), worker("rigger", -14, 0, me), worker("carpenter", -14, 4, me)], ai: createSquadDirector(floor()) }; };
  { const { me, pack, ai } = make(); run(ai, pack, me, 1); ai.fell(pack[0]); pack[0].alive = false; run(ai, pack, me, .6);
    for (const e of pack.slice(1)) assert.equal(ai.act(e)?.act, "rattled"); run(ai, pack, me, 2.4); for (const e of pack.slice(1)) assert.notEqual(ai.act(e)?.act, "rattled"); }
  { const { me, pack, ai } = make(); ai.quiet = true; looking(me, pack[1].mesh.position); run(ai, pack, me, 6, t => { me.reloading = t > 2; for (const e of pack) assert.equal(ai.act(e), null); }); ai.fell(pack[0]); pack[0].alive = false; run(ai, pack, me, 1, () => assert.equal(ai.act(pack[1]), null)); }
});

test("the six differ in what they choose, not in how much they shoot", () => {
  const rate = c => { const n = (c.burst[0] + c.burst[1]) / 2; return n / (c.pause * 1.045 + (n - 1) * .12); };
  for (const [name, c] of Object.entries(CHARACTERS)) assert.ok(Math.abs(rate(c) / 1.5 - 1) < .2, `${name} fires ${rate(c).toFixed(2)} a second`);
  assert.equal(new Set(ACTS).size, ACTS.length);
});

test("a Warden puts its arms up only when they are free", () => {
  const me = player(-30, 0), w = enemy("Siege Drone", -14, 0, me), ai = createSquadDirector(floor()); Object.assign(w, { lightningStreamTimer: 3, barrageCooldown: 6, handsFull: true });
  run(ai, [w], me, 1); looking(me, w.mesh.position); run(ai, [w], me, 2, () => assert.equal(ai.act(w), null));
  w.handsFull = false; run(ai, [w], me, .1); assert.equal(ai.act(w)?.act, "guard");
});
