const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

async function load() {
  const { build } = require('esbuild');
  const out = await build({ entryPoints: [path.join(__dirname, '../modules/turn_in_place.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Swings the aim along `path(t)` and notes every step and how far feet move while they are down. */
function swing(stance, path, seconds, dt = 1 / 60, standing = () => true) {
  const steps = []; let slip = 0, both = 0;
  for (let t = dt; t <= seconds + 1e-9; t += dt) {
    const before = [stance.left, stance.right].map(f => ({ h: f.heading, down: f.t >= 1 }));
    const landed = stance.update(dt, path(t), standing(t));
    [stance.left, stance.right].forEach((f, i) => { if (before[i].down && f.t >= 1) slip = Math.max(slip, Math.abs(wrap(f.heading - before[i].h))); });
    if (stance.left.t < 1 && stance.right.t < 1) both++;
    if (landed) steps.push(landed === stance.left ? 'L' : 'R');
  }
  return { steps, slip, both };
}

test('a small look round leaves the feet alone', async () => {
  const { createStance } = await load(), s = createStance(); s.plant(0);
  const r = swing(s, t => .15 * Math.sin(t * 3), 3);
  assert.deepEqual(r.steps, []); assert.equal(r.slip, 0);
});

test('a turn is stepped round, one foot at a time, and ends square', async () => {
  const { createStance } = await load();
  for (const way of [1, -1]) {
    const s = createStance(); s.plant(0);
    const r = swing(s, t => way * Math.min(Math.PI / 2, t * 1.8), 3);
    assert.equal(r.steps[0], way > 0 ? 'L' : 'R', 'the foot on the inside opens the turn');
    assert.ok(r.steps.length >= 2 && r.steps.length <= 6, r.steps.join(''));
    assert.equal(r.both, 0); assert.ok(r.slip < 1e-9, `planted foot slid ${r.slip}`);
    for (const f of [s.left, s.right]) assert.ok(Math.abs(wrap(f.heading - way * Math.PI / 2)) < .21);
  }
});

test('a steady turn keeps alternating feet at any frame rate', async () => {
  const { createStance } = await load();
  for (const dt of [1 / 144, 1 / 60, 1 / 25]) {
    const s = createStance(); s.plant(0);
    const r = swing(s, t => t * 2, 6, dt), order = r.steps.join('');
    assert.ok(!/LLL|RRR/.test(order) && order.length > 8, order);
    assert.ok(r.slip < 1e-9, `slid ${r.slip} at ${dt}`);
  }
});

test('a wild spin never leaves the legs wrapped, and settles', async () => {
  const { createStance, TURN } = await load(), s = createStance(); s.plant(0);
  for (let t = 0; t < 2.5; t += 1 / 60) {
    const h = Math.min(t, .5) * 25; s.update(1 / 60, h, true);
    for (const f of [s.left, s.right]) assert.ok(Math.abs(wrap(f.heading - h)) <= TURN.reach + 1e-6);
  }
  for (const f of [s.left, s.right]) assert.ok(Math.abs(wrap(f.heading - 12.5)) < .21);
});

test('walking off mid-turn gives the legs back within a few frames', async () => {
  const { createStance } = await load(), s = createStance(); s.plant(0);
  swing(s, t => t * 2, .4); swing(s, () => .8, .3, 1 / 60, () => false);
  for (const f of [s.left, s.right]) { assert.ok(Math.abs(wrap(f.heading - .8)) < .02); assert.equal(f.t, 1); }
});
