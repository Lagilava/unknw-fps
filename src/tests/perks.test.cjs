// The perks at the statue: prices against what a run earns, levels, old saves, slow time. Run: npm run test:perks
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");

const load = file => {
  const mod = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [file], bundle: true, format: "cjs", write: false }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const { PERKS, PERK_LEVELS, perkCost, perkValue, canBuyPerk, allPerksOwned, wavePay, readPerks, OVERTIME_RECHARGE, LIVE_WIRE } = load("src/modules/perks.ts");
const { perkFlag } = load("src/modules/hud_icons.ts");
const { createSlowTime } = load("src/modules/slow_time.ts");

// XP per kill and who comes, as in ENEMY_TYPES, pickEnemyTypeForWave and getWaveEnemyCount.
const KILL = { siege: 16, ghost: 31, blink: 22, cherub: 25, zombie: 19 };
const squad = w => w === 1 ? ["siege"] : w === 2 ? ["ghost", "siege", "ghost"] : w < 6 ? ["zombie", "ghost", "siege", "zombie"]
  : w % 3 === 0 ? ["zombie", "cherub", "ghost", "zombie", "siege"] : ["ghost", "blink", "siege", "cherub", "zombie"];
function earned(wave, share) {
  let xp = 0;
  const count = wave === 1 ? 2 : Math.min(20, Math.round(1.6 + wave * 1.35));
  for (let i = 0; i < count; i++) xp += KILL[squad(wave)[i % squad(wave).length]];
  return (wave % 10 ? xp * share : xp * 2 + 300) + wavePay(wave);
}
/** Buys the cheapest thing on offer whenever it can, keeping a third of the XP for guns. */
function run(share) {
  const owned = {}, bought = [];
  let xp = 0;
  for (let wave = 1; wave <= 52; wave++) {
    xp += earned(wave, share) * .7;
    for (;;) {
      const next = PERKS.map(p => [p.id, perkCost(owned, p.id)]).filter(([, c]) => c !== null).sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > xp) break;
      xp -= next[1]; owned[next[0]] = (owned[next[0]] || 0) + 1; bought.push(wave);
    }
  }
  return { bought, all: allPerksOwned(owned) };
}

test("there is always something to save for: the first perk early, the last one late", () => {
  for (const share of [1, .75, .5]) {
    const { bought } = run(share);
    console.log(`kills ${share * 100}%: ${bought.length} of ${PERKS.length * PERK_LEVELS} levels, in waves ${bought.join(" ")}`);
    assert.ok(bought[0] >= 2 && bought[0] <= 5, `first perk in wave ${bought[0]}`);
    assert.ok(bought.filter(w => w <= 10).length >= 4);
    let gap = 0; bought.reduce((a, b) => (gap = Math.max(gap, b - a), b));
    assert.ok(gap <= 5, `${gap} waves with nothing to buy`);
    assert.ok(bought.at(-1) >= 40, `nothing left to buy after wave ${bought.at(-1)}`);
  }
});

test("each level costs more and gives more, and the third is the last", () => {
  for (const perk of PERKS) {
    assert.equal(perk.levels.length, PERK_LEVELS);
    const owned = {}, prices = [], values = [];
    for (let i = 1; i <= PERK_LEVELS; i++) { prices.push(perkCost(owned, perk.id)); owned[perk.id] = i; values.push(perkValue(owned, perk.id)); }
    assert.equal(perkCost(owned, perk.id), null);
    assert.ok(prices[0] < prices[1] && prices[1] < prices[2], perk.id);
    const up = perk.id === "quickhands" ? -1 : 1;
    assert.ok((values[1] - values[0]) * up > 0 && (values[2] - values[1]) * up > 0, perk.id);
  }
  assert.equal(perkValue({}, "overcharge", 1), 1);
  assert.equal(canBuyPerk({}, 249), false);
  assert.equal(canBuyPerk({}, 250), true);
  assert.equal(LIVE_WIRE.damage.length, PERK_LEVELS);
});

test("every perk has its own flag", () => {
  assert.equal(new Set(PERKS.map(p => perkFlag(p.id, ""))).size, PERKS.length);
});

test("perks come back out of a save, old ones too, and nonsense does not", () => {
  assert.deepEqual(readPerks(3), { overcharge: 1, vitality: 1, aegis: 1 });
  assert.deepEqual(readPerks(99), { overcharge: 1, vitality: 1, aegis: 1, adrenaline: 1, stim: 1 });
  assert.deepEqual(readPerks({ livewire: 2, stim: 9, aegis: "x", nothing: 3, overtime: 0 }), { stim: 3, livewire: 2 });
  for (const odd of [null, undefined, "3", NaN, -2, []]) assert.deepEqual(readPerks(odd), {});
});

test("Overtime makes slow time longer and quicker to come back; a teammate's keeps its own length", () => {
  const slow = createSlowTime();
  slow.tune(10, OVERTIME_RECHARGE[2]);
  slow.start();
  assert.equal(slow.left, 10); assert.equal(slow.recharge, 20); assert.equal(slow.running, 1); assert.equal(slow.charge, 0);
  slow.reset(); slow.start(true, 5);
  assert.equal(slow.left, 5); assert.equal(slow.recharge, 0); assert.equal(slow.running, 0);
  slow.reset(); slow.tune(); slow.start();
  assert.equal(slow.left, 5); assert.equal(slow.recharge, 30);
});
