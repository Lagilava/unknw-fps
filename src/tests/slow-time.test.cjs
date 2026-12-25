// The rules of the ability on G. Run: npm run test:slow-time
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");

const code = buildSync({ entryPoints: ["src/modules/slow_time.ts"], bundle: true, format: "cjs", write: false }).outputFiles[0].text;
const mod = { exports: {} };
new Function("module", "exports", code)(mod, mod.exports);
const { createSlowTime, SLOW_SECONDS, SLOW_SCALE, SLOW_RECHARGE_SECONDS, SLOW_KILL_REFUND } = mod.exports;

const run = (slow, seconds, fps) => { let ended = 0; for (let i = 0; i < Math.round(seconds * fps); i++) if (slow.update(1 / fps)) ended++; return ended; };

test("it lasts three real seconds, ends once and eases back, at any frame rate", () => {
  for (const fps of [30, 60, 144]) {
    const slow = createSlowTime();
    assert.equal(slow.scale, 1);
    assert.equal(slow.start(), true);
    assert.equal(run(slow, 1, fps), 0);
    assert.ok(Math.abs(slow.scale - SLOW_SCALE) < 1e-6);
    assert.equal(run(slow, SLOW_SECONDS - 1 - 2 / fps, fps), 0);
    assert.ok(slow.active);
    assert.equal(run(slow, 4 / fps, fps), 1);
    assert.ok(!slow.active && slow.scale < .5);
    run(slow, .5, fps);
    assert.equal(slow.scale, 1);
    assert.equal(slow.strength, 0);
    assert.equal(slow.reach, 0);
  }
});

test("the arena's clock loses the time the player gains", () => {
  const slow = createSlowTime();
  slow.start();
  run(slow, SLOW_SECONDS, 60);
  assert.ok(slow.clock > SLOW_SECONDS * SLOW_SCALE && slow.clock < .75, String(slow.clock));
});

test("it recharges after use, sooner with kills, and a new wave fills it", () => {
  const slow = createSlowTime();
  slow.start();
  assert.equal(slow.start(), false);
  run(slow, SLOW_SECONDS + .1, 60);
  assert.equal(slow.start(), false);
  assert.ok(Math.abs(slow.recharge - SLOW_RECHARGE_SECONDS) < .2);
  const before = slow.recharge;
  slow.onKill();
  assert.equal(slow.recharge, before - SLOW_KILL_REFUND);
  slow.refill();
  assert.equal(slow.start(), true);
});

test("a teammate's costs nothing, and ending early never jumps", () => {
  const slow = createSlowTime();
  assert.equal(slow.start(true), true);
  run(slow, .08, 100);
  const scale = slow.scale;
  slow.stop();
  assert.ok(Math.abs(slow.scale - scale) < 1e-6);
  run(slow, .5, 60);
  assert.ok(slow.ready);
});
