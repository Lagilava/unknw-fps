const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { transformSync } = require('esbuild');
const { acceptsGzip } = require('../../http_assets.cjs');
test('HTTP compression respects client encoding preferences', () => {
  assert.equal(acceptsGzip('br, gzip, deflate'), true);
  assert.equal(acceptsGzip('gzip; q=0.5'), true);
  assert.equal(acceptsGzip('br, gzip;q=0'), false);
  assert.equal(acceptsGzip('gzip;q=0.00, identity'), false);
  assert.equal(acceptsGzip(''), false);
});
function moduleAt(file, globals = {}) {
  const mod = { exports: {} };
  vm.runInNewContext(transformSync(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' }).code,
    { module: mod, exports: mod.exports, ...globals });
  return mod.exports;
}
const { acceptPosition } = moduleAt('src/modules/network_position.ts');
test('one bad position cannot teleport a peer; an ordered respawn resynchronizes', () => {
  const peer = { target: { x: 0, z: 0 } };
  assert.equal(acceptPosition(peer, 70, 0).accepted, false);
  assert.equal(acceptPosition(peer, 1, 0).snap, false);
  peer.target = { x: 1, z: 0 };
  assert.equal(acceptPosition(peer, 70, 0).accepted, false);
  assert.equal(acceptPosition(peer, -70, 0).accepted, false);
  assert.equal(acceptPosition(peer, -69.8, 0).snap, true);
  peer.target = { x: -69.8, z: 0 };
  assert.equal(acceptPosition(peer, -69, 0).accepted, true);
});
test('animation bank retains every source track and fits under 2 MB', async () => {
  const THREE = await import('three');
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  global.window = { URL, innerWidth: 1280, innerHeight: 720 };
  const oldLoad = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = () => new THREE.Texture();
  const { PLAYER_ANIMATION_PATHS } = moduleAt('src/modules/asset_paths.ts');
  const { readPlayerAnimationBank } = moduleAt('src/modules/player_animation_bank.ts', { Blob, Response, DecompressionStream });
  const buffer = fs.readFileSync('assets/models/player/animation-bank.json.gz');
  assert.ok(buffer.length < 2 * 1048576);
  const bank = await readPlayerAnimationBank(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), THREE);
  assert.deepEqual(Object.keys(bank).sort(), Object.keys(PLAYER_ANIMATION_PATHS).sort());
  try {
    for (const [key, path] of Object.entries(PLAYER_ANIMATION_PATHS)) {
      const raw = fs.readFileSync(path.replace(/^\.\.\//, ''));
      const source = new FBXLoader().parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), '').animations[0];
      assert.equal(bank[key].duration, source.duration, key);
      assert.equal(bank[key].tracks.length, source.tracks.length, key);
      bank[key].tracks.forEach((track, index) => {
        assert.equal(track.name, source.tracks[index].name, key);
        assert.deepEqual(Array.from(track.times), Array.from(source.tracks[index].times), key);
        assert.deepEqual(Array.from(track.values), Array.from(source.tracks[index].values), key);
      });
    }
  } finally { THREE.TextureLoader.prototype.load = oldLoad; delete global.window; }
});
