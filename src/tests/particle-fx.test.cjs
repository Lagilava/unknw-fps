const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const THREE = require('three');
const path = require('node:path');
// Transpile a module and, recursively, the ./siblings it imports.
const load = (file) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const exported = {};
  new Function('exports', 'require', code)(exported, id => id.startsWith('./') ? load(path.join(path.dirname(file), `${id}.ts`)) : require(id));
  return exported;
};
const exported = load('src/modules/particle_fx.ts');
// WebGL draws instanced quads, WebGPU draws points.
const drawn = (geometry) => geometry.isInstancedBufferGeometry ? geometry.instanceCount : geometry.drawRange.count;
for (const backend of ['webgl', 'webgpu']) {
  test(`${backend}: burst saturation, expiration and clearing stay bounded`, () => {
    const scene = new THREE.Scene();
    const fx = exported.createParticleFX(THREE, scene, { backend, lowEnd: true });
    const p = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 300; i++) fx.emit('enemyDeathMetal', p);
    assert.ok(fx.count() <= fx.capacity());
    assert.equal(scene.children.length, 2);
    fx.update(.016);
    fx.trim(.1);
    assert.ok(fx.count() <= fx.capacity() * .1);
    fx.update(3);
    assert.equal(fx.count(), 0);
    for (const object of fx.objects) assert.equal(drawn(object.geometry), 0);
    fx.emit('enemyArmorHit', p); fx.update(.016); fx.clear();
    for (const object of fx.objects) assert.equal(drawn(object.geometry), 0);
    fx.dispose();
    assert.equal(scene.children.length, 0);
  });
}
test('distant effects and zero budgets emit nothing', () => {
  const fx = exported.createParticleFX(THREE, new THREE.Scene(), { viewerPosition: () => ({ x: 0, y: 0, z: 0 }) });
  fx.emit('enemyDeathMetal', { x: 100, y: 0, z: 0 });
  assert.equal(fx.count(), 0);
  fx.setBudget(0);
  fx.emit('enemyDeathMetal', { x: 0, y: 1, z: 0 });
  assert.equal(fx.count(), 0);
  fx.dispose();
});

test('low density preserves the impact signature and delayed rupture ages correctly', () => {
  const fx = exported.createParticleFX(THREE, new THREE.Scene(), { lowEnd: true });
  fx.setBudget(.001);
  fx.emit('enemyDeathMetal', { x: 0, y: 1, z: 0 });
  const geometry = fx.objects[0].geometry;
  // Brightest drawn particle of a shape; sprites are re-sorted every update.
  const alphaOf = shape => {
    const { aStyle, aColorAlpha } = geometry.attributes;
    let alpha = -1;
    for (let i = 0; i < geometry.instanceCount; i++) if (aStyle.getX(i) === shape) alpha = Math.max(alpha, aColorAlpha.getW(i));
    return alpha;
  };
  fx.update(0);
  assert.ok(alphaOf(6) >= 0, 'instant flare');
  fx.update(.02);
  assert.ok(alphaOf(2) <= 0);
  assert.ok(alphaOf(3) <= 0);
  fx.update(.025);
  assert.ok(alphaOf(2) > 0);
  assert.ok(alphaOf(3) <= 0);
  fx.update(.03);
  assert.ok(alphaOf(3) > 0);
  fx.update(3);
  assert.equal(fx.count(), 0);
  fx.dispose();
});
