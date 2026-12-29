// node --test src/tests/audio/mix-render.test.cjs (Playwright Chromium or CHROME_CHANNEL=chrome)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const { chromium } = require("playwright");
const fs = require("node:fs");

test("render existing game recordings through the Web Audio mixer", async t => {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const files = {};
  for (const file of ["bank/ir_street", "bank/ir_hall", "bank/gun_rifle_1", "bank/warden_charge_out_1", "bank/amb_wind", "vo/vey_wave_1"]) {
    files["../assets/audio/" + file + ".ogg"] = fs.readFileSync("assets/audio/" + file + ".ogg", "base64");
  }
  const bundle = buildSync({ stdin: { resolveDir: process.cwd(), contents:
    'export {createAudioEngine} from "./src/modules/audio_engine"; export {SOUND_BANK} from "./src/modules/sound_bank"' },
    bundle: true, format: "iife", globalName: "mix", write: false }).outputFiles[0].text;
  await page.addScriptTag({ content: bundle });
  const result = await page.evaluate(async files => {
    // Keep the first real take of each test sound. No network or audio device needed.
    for (const [name, def] of mix.SOUND_BANK) {
      if (!(def.urls[0] in files)) mix.SOUND_BANK.delete(name);
      else def.urls.length = 1;
    }
    window.fetch = async url => new Response(Uint8Array.from(atob(files[url]), c => c.charCodeAt(0)));
    const rate = 48000;
    const results = {};
    for (const mode of ["burst", "left", "mono", "wall", "open", "mute", "hold", "clear", "cap", "travel", "timed", "room", "pressure"]) {
      const ctx = new OfflineAudioContext(2, rate * (mode === "mute" ? 4 : 2), rate);
      // The game normally waits for a user gesture before scheduling one-shots.
      Object.defineProperty(ctx, "state", { get: () => "running" });
      window.AudioContext = function () { return ctx; };
      const engine = mix.createAudioEngine();
      await engine.load({ lite: mode === "cap" }); await engine.fetch("vey_wave_1");
      if (engine.stats().missing.length) throw Error("Could not decode test recordings");
      const position = { x: 0, y: 0, z: 0 }, forward = { x: 0, y: 0, z: -1 };
      const tick = () => engine.update({position, forward, indoors: 1, health: 1});
      tick();
      const play = (name, options) => {
        const v = engine.play(name, {jitter: 0, ...options});
        if (!v) throw Error("Missing voice " + name);
        return v;
      };
      let mid;
      if (mode === "travel" || mode === "timed") {
        play("gun_rifle", {at:{x:0,y:0,z:-39.3}, near:40, room:0, ...(mode === "timed" ? {delay:0} : {})});
      } else if (mode === "room") {
        engine.update({position, forward, indoors:0, health:1, roomShape:{left:1,right:0,enclosure:.5}});
        play("warden_charge_out", {loop:true, at:{x:0,y:0,z:-3}});
        mid = () => { results.reflections = [engine.stats().reflectionL, engine.stats().reflectionR]; };
      } else if (mode === "pressure") {
        play("amb_wind", {loop:true});
        for (let i=0;i<4;i++) play("gun_rifle", {});
        tick();
        results.attack = engine.stats().combatPressure;
        mid = () => { results.fireGain = engine.stats().localFireGain; tick(); results.recover = engine.stats().combatPressure; };
      } else if (mode === "burst") {
        for (let i = 0; i < 16; i++) {
          play("gun_rifle", { volume: .9, delay: i / 12 });
          play("warden_charge_out", { delay: i / 12, at: {x: i % 2 ? 4 : -4, y: 0, z: -3} });
        }
        play("vey_wave_1", {delay: .15});
      } else if (mode === "cap") {
        for (let i = 0; i < 30; i++) play("warden_charge_out", {loop: true, at: {x: i ? 4 : 75, y: 0, z: 0}});
        play("gun_rifle", {at: {x: 3, y: 0, z: 0}});
        results.cap = [engine.stats().voices.length, !!engine.play("warden_charge_out", {at:{x:80,y:0,z:0}})];
        continue;
      } else if (mode === "hold" || mode === "clear") {
        play("amb_wind", {loop:true});
        engine.duck(["world"], .9, 1.5, .05);
        mid = () => engine.duck(["world"], mode === "clear" ? 0 : .16, mode === "clear" ? 0 : .04, .05);
      } else {
        engine.setMono(mode === "mono");
        engine.setOcclusion(() => mode === "wall" && position.z > 0 ? 1 : 0);
        const at = {x:-3,y:0,z:-1};
        play("warden_charge_out", {loop:true, at, room: mode === "mute" ? 1 : 0});
        at.x = 50; // pooled caller point must not move the voice
        mid = () => {
          if (mode === "mute") engine.setCategoryVolume("voices", 0);
          position.z = .5;
          tick();
        };
      }
      const paused = mid && ctx.suspend(.3).then(async () => { mid(); await ctx.resume(); });
      const rendered = await ctx.startRendering();
      await paused;
      const a = rendered.getChannelData(0), b = rendered.getChannelData(1);
      function rms(data, from, to) {
        let sum = 0;
        for (let i = from; i < to; i++) sum += data[i] ** 2;
        return Math.sqrt(sum / (to - from));
      }
      let peak = 0, diff = 0;
      for (let i = 0; i < a.length; i++) {
        peak = Math.max(peak, Math.abs(a[i]), Math.abs(b[i]));
        diff = Math.max(diff, Math.abs(a[i] - b[i]));
      }
      results[mode] = {peak,diff,onset:a.findIndex(x => Math.abs(x) > .0001),left:rms(a,24000,62000),right:rms(b,24000,62000),tail:rms(a,a.length-12000,a.length)};
    }
    return results;
  }, files);
  t.diagnostic(JSON.stringify(result));
  assert.ok(result.burst.peak > .2 && result.burst.peak < .94);
  assert.ok(result.left.left > result.left.right);
  assert.ok(result.mono.left > 0 && result.mono.diff < .00001);
  assert.ok(result.wall.left < result.open.left * .8);
  assert.ok(result.mute.peak > 0 && result.mute.left < result.open.left * .1 && result.mute.tail < .0001);
  assert.ok(result.hold.left < result.clear.left * .25 && result.hold.left > 0);
  assert.ok(result.timed.onset >= 0 && Math.abs(result.travel.onset - result.timed.onset - 4800) < 128);
  assert.ok(result.reflections[0] > .12 && result.reflections[1] === 0);
  assert.ok(result.fireGain > .76 && result.fireGain < .8);
  assert.ok(result.attack > .9 && result.recover > 0 && result.recover < .6);
  assert.deepEqual(result.cap, [30, false]);
});
