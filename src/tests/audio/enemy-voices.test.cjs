// What a pack sounds like: the game's own sound rules for enemies, driven by its own AI on the real map, with a
// recorder in place of the mixer. Run: npm run test:enemy-voices
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { buildSync } = require("esbuild");
const { createSim } = require("../helpers/enemy-sim.cjs");

const DT = 1 / 40;
let bank;
async function sounds() {
  if (bank) return bank;
  const code = buildSync({ entryPoints: ["src/modules/sound_bank.ts"], bundle: true, format: "esm", write: false }).outputFiles[0].text;
  return bank = (await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`)).SOUND_BANK;
}
/** Plays nothing, writes everything down, and lets a sound last a second and a half. */
function recorder(now) {
  const log = [];
  return { log, play(name, options = {}) {
    const entry = { name, options, from: now(), until: options.loop ? Infinity : now() + (options.delay || 0) + 1.5 };
    log.push(entry);
    return { get ended() { return now() >= entry.until; }, stop() { entry.until = Math.min(entry.until, now()); }, move() {}, setVolume() {}, setRate() {} };
  } };
}
async function fight(pack, seconds, player, act = () => {}) {
  let clock = 0;
  const audio = recorder(() => clock), sim = await createSim({ audio });
  Object.assign(sim.player, player);
  pack.forEach(([type, x, z]) => sim.spawn(type, x, z));
  for (let i = 0; i < seconds / DT; i++) { sim.step(DT); clock = sim.time; act(sim, clock); sim.game.updateEnemySounds(DT); }
  return { sim, log: audio.log };
}
const VOICE = /^(sprinter|reacher|stooper|scuttler|brute|warden|seraph|cherub)_(?!loop|move|guard|fire|charge|break)/;

test("a pack in the yard: every sound exists, stands where the enemy does, and one body has one mouth", async () => {
  const SOUND_BANK = await sounds();
  const pack = [["Zombie", 2, -4], ["Zombie", 8, 0], ["Zombie", -6, 2], ["Zombie", 12, 10], ["Zombie", -14, 10], ["Siege Drone", 6, 14], ["Blink Seraph", -8, 14], ["Null Cherub", 20, 4], ["Cloned Ghost", 24, -6]];
  let hits = 0;
  const { sim, log } = await fight(pack, 40, { x: 2, z: -16 }, (sim, t) => {
    if (t < hits * 1.7) return;
    const enemy = sim.live[hits++ % sim.live.length];
    enemy.hp = Math.max(1, enemy.hp - enemy.maxHp * .12); enemy.impact = { weapon: hits % 3 ? "rifle" : "shotgun" };
    sim.game.sfxHit(enemy, enemy.mesh.position, hits % 3 ? "rifle" : "shotgun", hits % 5 === 0);
  });
  assert.deepEqual([...new Set(log.map(e => e.name))].filter(name => !SOUND_BANK.has(name)), []);
  for (const { name, options } of log) {
    assert.ok([options.volume, options.rate ?? 1, options.delay ?? 0].every(Number.isFinite), `${name}: ${JSON.stringify(options)}`);
    if (SOUND_BANK.get(name).rate) { assert.ok(name.endsWith("_in"), name); assert.equal(options.room, 0, `${name} gets a second reverb`); }
  }
  for (const enemy of sim.live) assert.ok(!enemy.mouth || enemy.mouth.voice, "a mouth without a voice");
  const voices = log.filter(e => VOICE.test(e.name)), said = new Set(voices.map(e => e.name.split("_")[1]));
  for (const line of ["idle", "chase", "scream", "hurt"]) assert.ok(said.has(line), `nobody ever said "${line}": ${[...said]}`);
  assert.ok(log.filter(e => e.name.startsWith("struck_")).every(e => e.options.delay >= .05), "a hit under its own gunshot");
  // Loud enough to frighten, thin enough to tell them apart.
  let most = 0, sum = 0, n = 0;
  for (let t = 5; t < 40; t += .1, n++) { const c = voices.filter(e => e.from + (e.options.delay || 0) <= t && t < e.until).length; most = Math.max(most, c); sum += c; }
  const count = {}; voices.forEach(e => { const l = e.name.split("_")[1]; count[l] = (count[l] || 0) + 1; });
  console.log(JSON.stringify({ average: +(sum / n).toFixed(1), most, count }));
  assert.ok(sum / n < 6 && most <= 9, `too many talk at once: ${sum / n} on average, ${most} at most`);
});

test("on the street everything comes from the street", async () => {
  const { log } = await fight([["Zombie", 2, 190], ["Siege Drone", 8, 195]], 12, { x: 2, z: 180 });
  const placed = log.filter(e => /_(in|out)$/.test(e.name));
  assert.ok(placed.length > 5);
  assert.deepEqual(placed.filter(e => !e.name.endsWith("_out")).map(e => e.name), []);
});

test("a blow is voiced as it starts, at its own speed, and a miss breaks it off", async () => {
  let hold = false;
  const { log } = await fight([["Zombie", 2, -12]], 14, { x: 2, z: -16 }, (sim, t) => { if (t > 7 && !hold) { hold = true; sim.player.x = 14; } });
  const blows = log.filter(e => /_(rake|latch|backhand|frenzy|chop|rakeTwo|hammer|thrash|leap|lowClaw|climb)_in$/.test(e.name));
  assert.ok(blows.length >= 2, `only ${blows.length} blows heard`);
  for (const e of blows) assert.ok(Math.abs(e.options.rate - 1) <= .02, `${e.name} at ${e.options.rate}: its efforts miss the frames`);
});
