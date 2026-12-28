// The things to use on the map: where they stand on the real map, and what they do. Run: npm run test:things
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadModule, loadWorld } = require("./helpers/enemy-sim.cjs");

const { createMapObjects, shockChain, SOAK, BALL, CRANE, GAS, GENERATOR, HYDRANT, VENDING } = loadModule("modules/map_objects.ts");
const { STORM, createIris, linkBodies } = loadModule("modules/grid_storm.ts");
const { createEnemyNav } = loadModule("modules/enemy_nav.ts");
const SIZE = { gas: [.34, .31], crane: [.3, .25], vending: [.5, .38], generator: [1.25, .56], hydrant: [.25, .2], switch: [.82, .32] };

function arena(solid = () => false) {
  const events = [], objects = createMapObjects({ solid, on: e => events.push({ type: e.type, id: e.thing.id }) });
  const run = seconds => { for (let t = 0; t < seconds; t += 1 / 60) objects.update(1 / 60); };
  return { events, objects, run, all: kind => objects.things.filter(t => t.kind === kind) };
}

test("every one stands on open ground, inside and outside, and shuts nobody's way", async () => {
  const { env, window, props } = await loadWorld(), { objects } = arena();
  const solid = (x, z, r, list) => (z < 122 ? env.wallAtWorldRadius(x, z, r) : window.__extWallAt(x, z))
    || list.some(c => (c.minY ?? 0) < 1.9 && c.maxY > .04 && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ);
  const added = [];
  for (const thing of objects.things) {
    if (!SIZE[thing.kind] || (!thing.own && /generator|hydrant|switch/.test(thing.kind))) continue;
    const [w, d] = Math.abs(Math.sin(thing.ry)) > .7 ? [...SIZE[thing.kind]].reverse() : SIZE[thing.kind];
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]])
      assert.ok(!solid(thing.x + ax * w, thing.z + az * d, .02, props), `${thing.kind} ${thing.id} at ${thing.x}, ${thing.z} is inside something`);
    added.push({ minX: thing.x - w, maxX: thing.x + w, minZ: thing.z - d, maxZ: thing.z + d, minY: 0, maxY: 1.3 });
  }
  for (const ball of objects.things.filter(t => t.kind === "ball")) assert.ok(!solid(ball.x, ball.z, .3, [...props, ...added]), "a ball starts inside something");
  assert.ok(objects.things.some(t => t.z < 118 && t.kind === "gas") && objects.things.some(t => t.z > 122 && t.kind === "gas"));

  // An enemy can reach just as much of the map with them as without.
  const area = { xMin: -72, xMax: 72, zMin: -40, zMax: 230 };
  const reached = list => {
    const nav = createEnemyNav(area, (x, z, r) => solid(x, z, r, list));
    let n = 0;
    for (let x = -64; x <= 64; x += 2) for (let z = -36; z <= 226; z += 2) if (!solid(x, z, .62, [...props, ...added]) && nav.route(x, z, 3, 30, 0)) n++;
    return n;
  };
  assert.equal(reached([...props, ...added]), reached(props));
});

test("one shot sets the bottles off, a neighbour follows a moment later, and the next wave brings new ones", () => {
  const { events, objects, run, all } = arena(), [a, b, far] = all("gas");
  b.x = a.x + 4; b.z = a.z;
  const hit = objects.shot(a.x - 6, 1, a.z, 1, 0, 0, 40);
  assert.equal(hit.thing, a);
  assert.ok(Math.abs(hit.dist - 5.64) < .01);
  assert.equal(objects.shot(a.x - 6, 3, a.z, 1, 0, 0, 40), null, "over the top is a miss");
  assert.ok(objects.trigger(a.id, "me"));
  assert.ok(!objects.trigger(a.id, "me"), "only once");
  assert.equal(events.length, 1);
  run(.6);
  assert.deepEqual(events.map(e => e.id), [a.id, b.id]);
  assert.equal(b.by, "me");
  assert.equal(far.state, "ready");
  objects.refill();
  assert.ok(all("gas").every(t => t.state === "ready"));
});

test("the crane's load gives you time to get clear, lands once and goes back up", () => {
  const { events, objects, run, all } = arena(), [crane] = all("crane");
  objects.trigger(crane.id, "me");
  run(1);
  assert.ok(objects.loadDrop() > 2 && objects.loadDrop() < CRANE.hang);
  assert.ok(!events.some(e => e.type === "land"));
  run(.6);
  assert.ok(Math.abs(objects.loadDrop() - CRANE.hang) < 1e-6);
  run(CRANE.down + CRANE.winch);
  assert.ok(objects.loadDrop() < 1e-6);
  assert.equal(crane.state, "rest");
  assert.deepEqual(events.map(e => e.type), ["drop", "land", "winch"]);
  run(CRANE.rest);
  assert.equal(crane.state, "ready");
});

test("generators shock on a beat, hydrants run dry, both come back", () => {
  const { events, objects, run, all } = arena(), [gen] = all("generator"), [hydrant] = all("hydrant");
  objects.trigger(gen.id, "me"); objects.trigger(hydrant.id, "me");
  run(GENERATOR.seconds + .1);
  const arcs = events.filter(e => e.type === "arc").length;
  assert.ok(arcs >= GENERATOR.seconds / GENERATOR.every - 1 && arcs <= GENERATOR.seconds / GENERATOR.every, String(arcs));
  assert.equal(hydrant.state, "on");
  run(HYDRANT.seconds - GENERATOR.seconds);
  assert.equal(hydrant.state, "rest");
  assert.ok(objects.wait(hydrant) > 0 && !objects.trigger(hydrant.id, "me"));
  run(GENERATOR.rest);
  assert.equal(gen.state, "ready");
  assert.equal(hydrant.state, "ready");
});

test("every generator has water close by, so that what it soaks can be shocked", () => {
  const { all } = arena();
  for (const g of all("generator")) {
    const far = Math.min(...all("hydrant").map(h => Math.hypot(h.x - g.x, h.z - g.z)));
    assert.ok(far > 3 && far < GENERATOR.reach + .5, `generator ${g.id}: water ${far.toFixed(1)} m away`);
  }
});

test("a shock finds the wet ones first and jumps on from wet to wet, never to the dry", () => {
  const at = { x: 0, z: 0 }, body = (name, x, wet) => ({ name, x, z: 0, wet });
  const dry = [body("d1", 1, false), body("d2", 2, false), body("d3", 3, false), body("d4", 4, false)];
  assert.deepEqual([...shockChain(at, dry).map(s => s.body.name)], ["d1", "d2", "d3"]);
  const wet = [body("w1", 6, true), body("w2", 6 + SOAK.jump - .5, true), body("w3", 5 + SOAK.jump * 2, true), body("off", 60, true)];
  const chain = shockChain(at, [...dry, ...wet]);
  assert.deepEqual([...chain.map(s => s.body.name)], ["w1", "d1", "d2", "w2", "w3"]);
  assert.deepEqual([...chain.map(s => s.from?.name ?? null)], [null, null, null, "w1", "w2"]);
  assert.equal(shockChain(at, Array.from({ length: 20 }, (_, i) => body(i, i * .5, true))).length, SOAK.most);
  assert.equal(shockChain(at, [wet[3]]).length, 0);
});

test("three generators, then the water, then the switch: each stop leads to the next", () => {
  const { events, objects, all } = arena(), gens = all("generator"), water = all("hydrant"), [main] = all("switch");
  assert.equal(gens.length, 3);
  assert.equal(objects.chain(false).next, null, "nothing points the way before the first generator");
  assert.ok(!objects.trigger(main.id, "me"), "a dead switch does nothing");
  objects.trigger(gens[0].id, "me");
  assert.equal(objects.chain(false, gens[2].x, gens[2].z).next, gens[2], "the nearest one that is not running");
  objects.trigger(gens[1].id, "me"); objects.trigger(gens[2].id, "me");
  assert.equal(objects.chain(false).next.kind, "hydrant");
  assert.equal(objects.chain(true).next, main, "rain does the water's work");
  assert.ok(!objects.trigger(main.id, "me", false), "dry ground carries nothing");
  objects.refill();
  assert.equal(objects.chain(false).running, 3, "a new wave does not undo it");
  for (const h of water) objects.trigger(h.id, "me");
  assert.ok(objects.chain(false).live);
  const saved = objects.kept(), other = arena().objects;
  other.restore(saved);
  assert.ok(other.chain(false).live, "a saved game keeps it");
  assert.ok(objects.trigger(main.id, "me"));
  assert.equal(events.at(-1).type, "thrown");
  objects.spend();
  const after = objects.chain(true);
  assert.deepEqual([after.running, after.open, after.next], [0, 0, null]);
  assert.ok([...gens, ...water, main].every(t => t.state === "rest"));
});

test("the storm reaches everybody on the map, however many and wherever, and is over in time", () => {
  for (const count of [0, 1, 2, 9, 60]) {
    const bodies = Array.from({ length: count }, (_, i) => ({ x: Math.sin(i * 12.9) * 60, z: 90 + Math.cos(i * 4.1) * 120 }));
    const links = linkBodies(bodies, { x: 0, z: 2 });
    assert.equal(links.length, count);
    for (const [i, link] of links.entries()) {
      assert.ok(link && link.at >= STORM.web && link.at <= STORM.linked + 1e-6 && link.end >= STORM.end && link.end <= STORM.ended + 1e-6);
      if (link.from >= 0) assert.ok(link.from !== i && links[link.from].at < link.at, "lit by one that is already lit");
    }
  }
});

test("the camera is blinded by each strike, shuts against the light, and is back to normal at the end", () => {
  const iris = createIris(), seen = [];
  for (let t = 1 / 60; t < STORM.seconds; t += 1 / 60) seen.push([t, iris(1 / 60, t, t > STORM.linked ? 1 : 0)]);
  const at = when => seen.find(([t]) => t >= when)[1];
  assert.ok(at(.25) < .9, "it answers as soon as the current runs");
  for (const strike of [STORM.strike, STORM.end]) assert.ok(at(strike + .01) > at(strike - .05) * 1.8 && at(strike + .5) < at(strike - .05), `strike at ${strike}`);
  assert.ok(at(STORM.hush - .05) < .45 && at(STORM.end - .05) > at(STORM.hush - .05) * 1.3, "it opens in the quiet");
  assert.ok(Math.abs(seen.at(-1)[1] - 1) < .05);
});

test("a machine holds three drinks a wave", () => {
  const { objects, all } = arena(), [machine] = all("vending");
  for (let i = 0; i < VENDING.stock; i++) assert.ok(objects.buy(machine));
  assert.ok(!objects.buy(machine));
  objects.refill();
  assert.ok(objects.buy(machine));
});

test("a football stays out of walls however hard it is shot, bounces, and comes to rest", () => {
  const wall = (x, z, r) => x + r > 10, { events, objects, run, all } = arena(wall), [ball] = all("ball");
  ball.x = 5; ball.z = 30;
  objects.kick(ball, 24, 3, 2);
  assert.ok(ball.live > 0);
  let far = 0;
  for (let i = 0; i < 180; i++) { objects.update(1 / 20); far = Math.max(far, ball.x); assert.ok(ball.y >= BALL.radius - 1e-6); }
  assert.ok(far <= 10 && far > 9.5, String(far));
  run(20);
  assert.equal(ball.vx, 0);
  assert.ok(events.some(e => e.type === "bounce"));
});

test("a new run puts everything back", () => {
  const { objects, run, all } = arena(), first = JSON.stringify(objects.things), [ball] = all("ball");
  objects.trigger(all("gas")[0].id, "me"); objects.trigger(all("crane")[0].id, "me"); objects.kick(ball, 5, 2, 0); objects.buy(all("vending")[0]);
  run(1);
  objects.reset();
  assert.equal(JSON.stringify(objects.things), first);
  assert.ok(GAS.playerReach < GAS.reach, "you can stand where the enemy cannot");
});
