// What a hit does to the body it lands on. Run: npm run test:combat
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadModule } = require("../helpers/enemy-sim.cjs");
const { resolveImpact, newStability, stepStability, strikeStability, hitRegion, armourStage, IMPACT_PROFILES, BODY_SPECS, MAX_RESISTANCE } = loadModule("modules/combat_impact.ts");
const { GUN_SPECS } = loadModule("modules/gun_config.ts");

const hit = (kind, weapon, extra = {}, stability = newStability(kind)) => resolveImpact({ enemyId: 1, kind, weapon, damage: 100, fullDamage: 100, part: "torso", dirX: 0, dirZ: -2, ...extra }, stability);

test("every gun in the game has a profile", () => {
  for (const id of Object.keys(GUN_SPECS)) assert.ok(IMPACT_PROFILES[id], id);
});

test("the struck part is found from the volume and the side", () => {
  assert.equal(hitRegion("warden", "torso", .6, .3), "shoulderL");
  assert.equal(hitRegion("warden", "torso", -.6, .3), "shoulderR");
  assert.equal(hitRegion("warden", "torso", .02, .1), "core");
  assert.equal(hitRegion("warden", "torso", .3, -.3), "chest");
  assert.equal(hitRegion("clone", "torso", 0, 0), "chest");      // people have no reactor
  assert.equal(hitRegion("clone", "rightLeg", 0, -1), "lower");
  assert.equal(hit("warden", "rifle", { critical: true }).region, "head");
});

test("a rifle round nudges, a sniper round throws, and mass decides how far", () => {
  const level = (k, w) => hit(k, w).level;
  assert.equal(level("warden", "rifle"), "light");
  assert.ok(hit("warden", "sniper").impulse > hit("warden", "rifle").impulse * 2.5);
  assert.ok(hit("seraph", "rifle").impulse > hit("warden", "rifle").impulse * 1.4);
  assert.ok(Math.abs(Math.hypot(hit("warden", "rifle").dirX, hit("warden", "rifle").dirZ) - 1) < 1e-9);
});

test("two pellets of a blast are not a blast", () => {
  const few = hit("clone", "shotgun", { damage: 14 }), all = hit("clone", "shotgun");
  assert.ok(few.impulse < all.impulse * .5 && few.knock < all.knock * .5);
  const s = newStability("clone"); hit("clone", "shotgun", { damage: 14 }, s);
  assert.ok(s.current > s.maximum * .8);
});

/** Seconds of steady fire until the first break, or null. */
function timeToBreak(kind, weapon, seconds = 12) {
  const s = newStability(kind), gap = GUN_SPECS[weapon].fireRate; let next = 0;
  for (let t = 0; t < seconds; t += 1 / 60) { while (t >= next) { if (hit(kind, weapon, {}, s).broke) return t; next += gap; } stepStability(s, kind, 1 / 60); }
  return null;
}
test("heavy guns break a stance in a shot or two, automatics have to be held on it", () => {
  assert.equal(timeToBreak("seraph", "shotgun"), 0);
  assert.equal(timeToBreak("clone", "sniper"), 0);
  assert.ok(timeToBreak("warden", "shotgun") > .3);
  assert.ok(timeToBreak("warden", "sniper") > 0);
  for (const gun of ["rifle", "smg", "lmg", "akimbo"]) {
    const t = timeToBreak("warden", gun);
    assert.ok(t > 1.4 && t < 5, `${gun} ${t}`);
  }
});

test("nothing can be held down: breaks come further and further apart", () => {
  for (const kind of Object.keys(BODY_SPECS)) for (const weapon of ["rifle", "shotgun", "sniper", "smg"]) {
    const s = newStability(kind); let down = 0, next = 0; const seconds = 40, starts = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
      while (t >= next) { if (hit(kind, weapon, {}, s).broke) starts.push(t); next += GUN_SPECS[weapon].fireRate; }
      if (s.staggered > 0) down += 1 / 60;
      stepStability(s, kind, 1 / 60);
    }
    assert.ok(down / seconds < .3, `${kind} ${weapon} down ${(down / seconds * 100).toFixed(0)}%`);
    for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= BODY_SPECS[kind].stagger + BODY_SPECS[kind].cooldown - .05);
    assert.ok(s.resistance <= MAX_RESISTANCE);
  }
});

test("left alone it gets its footing back, and a cast can be knocked out of it sooner than a barrage", () => {
  const s = newStability("warden"); hit("warden", "shotgun", {}, s);
  const low = s.current; assert.ok(low < s.maximum);
  for (let i = 0; i < 60 * 5; i++) stepStability(s, "warden", 1 / 60);
  assert.equal(s.current, s.maximum);
  const a = newStability("warden"), b = newStability("warden");
  strikeStability(a, "warden", 40, "windUp"); strikeStability(b, "warden", 40, "barrage");
  assert.ok(a.current < b.current);
});

test("armour stages follow health", () => {
  assert.deepEqual([1, .76, .6, .4, .2, .05].map(h => armourStage(h * 800, 800)), [0, 0, 1, 2, 3, 4]);
});
