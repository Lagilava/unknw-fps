const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

async function load() {
  const { build } = require('esbuild');
  const out = await build({ entryPoints: [path.join(__dirname, '../modules/body_moves.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}
const run = (m, seconds, hold, each, ground = true) => { for (let t = 0; t < seconds - 1e-9; t += 1 / 60) { m.update(1 / 60, hold, ground); each?.(m); } };

test('a roll covers a few metres, is safe only at first, and cannot be chained at once', async () => {
  const { createMoves, MOVES } = await load(), m = createMoves();
  assert.ok(m.roll(3, 0)); assert.equal(m.dirX, 1);
  let metres = 0, safe = 0;
  run(m, MOVES.roll.seconds + .02, false, m => { if (m.rolling) metres += m.speed() / 60; if (m.safe) safe += 1 / 60; });
  assert.ok(metres > 3.5 && metres < 5.5, `rolled ${metres} m`);
  assert.ok(safe > .3 && safe < .5, `safe for ${safe} s`);
  assert.equal(m.kind, ''); assert.equal(m.roll(1, 0), false);
  run(m, .4, false); assert.ok(m.roll(1, 0));
});
test('a slide slows down and ends crouched while the key is held, standing when it is not', async () => {
  const { createMoves } = await load();
  for (const hold of [true, false]) {
    const m = createMoves(); assert.ok(m.slide(0, -6.3));
    let last = 99;
    run(m, 1.1, hold, m => { if (m.sliding) { assert.ok(m.speed() <= last); last = m.speed(); } });
    assert.equal(m.kind, ''); assert.equal(m.crouched, hold);
  }
});
test('no slide from a slow walk, and leaving the ground ends one', async () => {
  const { createMoves } = await load(), m = createMoves();
  assert.equal(m.slide(0, 2), false);
  assert.ok(m.slide(0, 6)); m.update(1 / 60, true, false);
  assert.equal(m.kind, ''); assert.equal(m.crouched, false);
});
test('the eyes come back up after every move', async () => {
  const { createMoves } = await load(), m = createMoves();
  run(m, .6, true); assert.ok(m.drop > .4);
  m.roll(1, 0); run(m, 1, false); run(m, .6, false);
  assert.ok(m.drop < .01);
});
