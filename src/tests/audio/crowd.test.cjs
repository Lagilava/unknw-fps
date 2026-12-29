// The sound must survive any number of enemies, and come back if the mixer or the audio context dies.
// npm run test:crowd-sound (CHROME_PATH=/path/to/chrome if Playwright's own browser is not installed)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const fs = require("node:fs");

const FILES = ["bank/ir_street", "bank/ir_hall", "bank/gun_rifle_1", "bank/warden_loop_out", "bank/warden_attack_out_1", "bank/sprinter_rake_out_1", "bank/struck_warden_out_1", "bank/gear_1", "music/menu"];

test("a crowd leaves the player's sounds alone, and a dead mixer comes back", async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--autoplay-policy=no-user-gesture-required"] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const files = Object.fromEntries(FILES.map(f => [`../assets/audio/${f}.ogg`, fs.readFileSync(`assets/audio/${f}.ogg`, "base64")]));
  const bundle = buildSync({ stdin: { resolveDir: process.cwd(), contents:
    'export {createAudioEngine} from "./src/modules/audio_engine"; export {SOUND_BANK} from "./src/modules/sound_bank"' },
    bundle: true, format: "iife", globalName: "mix", write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  const seen = await page.evaluate(async files => {
    for (const [name, def] of mix.SOUND_BANK) if (def.urls[0] in files) def.urls.length = 1; else mix.SOUND_BANK.delete(name);
    window.fetch = async url => new Response(Uint8Array.from(atob(files[url]), c => c.charCodeAt(0)));
    const Real = window.AudioContext, made = [], decoded = new Map();
    window.AudioContext = function (options) {
      const ctx = new Real(options), decode = ctx.decodeAudioData.bind(ctx);
      ctx.decodeAudioData = async data => { const size = data.byteLength, buffer = await decode(data); decoded.set(size, buffer); return buffer; };
      made.push(ctx);
      return ctx;
    };
    const audio = mix.createAudioEngine(), wait = ms => new Promise(r => setTimeout(r, ms));
    await audio.load();
    const run = async seconds => {
      for (const end = performance.now() + seconds * 1000; performance.now() < end; await wait(16)) {
        audio.music.setScene("menu");
        audio.music.update(1);
        audio.update({ position: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: -1 }, indoors: 1, health: 1 });
      }
    };
    await run(.3);
    const at = i => ({ x: Math.cos(i) * (3 + i % 20), y: 1, z: Math.sin(i) * (3 + i % 20) }), out = {};

    // Two hundred enemies at once, all of them more important than your own kit.
    const own = audio.play("gear", { loop: true, priority: .2 });
    for (let i = 0; i < 200; i++) for (const name of ["warden_loop_out", "warden_attack_out", "sprinter_rake_out", "struck_warden_out"]) audio.play(name, { at: at(i), loop: name === "warden_loop_out", priority: .9, carry: true });
    out.crowd = audio.stats().crowd;
    out.gun = !!audio.play("gun_rifle", { priority: 1 });
    await wait(200);
    out.ownAlive = !own.ended && audio.stats().voices.includes("gear");
    out.nan = [audio.play("struck_warden_out", { at: { x: NaN, y: 0, z: 0 } }), audio.play("gear", { volume: NaN })];

    // One bad sample in a filter: silence for good, unless somebody notices.
    const look = () => { const s = audio.stats(); return { rebuilds: s.rebuilds, state: s.state, music: s.music.stems.length, contexts: made.length }; };
    out.before = look();
    const gear = decoded.get(atob(files["../assets/audio/bank/gear_1.ogg"]).length).getChannelData(0), good = gear.slice();
    gear.fill(NaN);
    audio.play("gear", { priority: 1 });
    await run(1.5);
    gear.set(good);
    await run(.8);
    out.poisoned = look();
    out.loopsLetGo = own.ended;
    out.playsAgain = !!audio.play("gear");

    // The browser takes the audio context away.
    await made[0].close();
    await run(4.5);
    out.closed = look();
    return out;
  }, files);
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.crowd > 5 && seen.crowd <= 30, "the crowd keeps to its share");
  assert.ok(seen.gun && seen.ownAlive, "and never takes the player's");
  assert.deepEqual(seen.nan, [null, null]);
  assert.equal(seen.before.rebuilds, 0);
  assert.ok(seen.poisoned.rebuilds >= 1 && seen.poisoned.music === 1 && seen.loopsLetGo && seen.playsAgain, "a poisoned mixer is replaced");
  assert.ok(seen.closed.contexts === 2 && seen.closed.state === "running" && seen.closed.music === 1, "a lost context is replaced");
});
