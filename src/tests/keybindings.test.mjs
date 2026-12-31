import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';

const source = fs.readFileSync(new URL('../modules/settings.ts', import.meta.url), 'utf8');
const { savedKeybindings, KEY_LAYOUT } = await import(`data:text/javascript,${encodeURIComponent(transformSync(source, { loader: 'ts' }).code)}`);
const move = keybindings => savedKeybindings({ keybindings });

test('keys saved before looking back moved to V are carried over', () => {
  assert.deepEqual(savedKeybindings(null), {});
  assert.deepEqual(move({}), {});
  assert.deepEqual(move({ KeyV: 'KeyB' }), {}); // B was the knife's, which is gone
  assert.deepEqual(move({ KeyG: 'KeyQ' }), { KeyG: 'KeyQ' });
  assert.deepEqual(move({ KeyE: 'KeyV', KeyV: 'KeyE' }), { KeyE: 'KeyV', KeyV: 'KeyE' }); // V was in use
});

test('a key saved for the knife is dropped', () => {
  assert.deepEqual(savedKeybindings({ keybindings: { KeyQ: 'KeyG', KeyG: 'KeyQ', KeyV: 'KeyB' }, keyLayout: 2 }), { KeyG: 'KeyQ', KeyV: 'KeyB' });
});

test('keys saved with the new layout are left alone', () => {
  const keybindings = { KeyV: 'KeyB', KeyB: 'KeyV' };
  assert.deepEqual(savedKeybindings({ keybindings, keyLayout: KEY_LAYOUT }), keybindings);
});
