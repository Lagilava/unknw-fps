const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { transformSync } = require("esbuild");
const THREE = require("three");

function load(file) {
  const module = { exports: {} };
  // Sibling modules are TypeScript too, so they load the same way.
  const sibling = (id) => id.startsWith("./") ? load(path.join(path.dirname(file), `${id}.ts`)) : require(id);
  vm.runInNewContext(transformSync(fs.readFileSync(file, "utf8"), { loader: "ts", format: "cjs" }).code,
    { module, exports: module.exports, require: sibling });
  return module.exports;
}
const { getImpactSurface, normalizeImpactSurface, SURFACE_IMPACTS } = load("src/modules/surface_impacts.ts");
const { defineSurfaceHits, emitSurfaceHit } = load("src/modules/surface_hits.ts");
const { createParticleFX } = load("src/modules/particle_fx.ts");
const { accelerateStaticRaycasts } = load("src/modules/static_raycast.ts");

test("ray hits choose the triangle material on grouped, accelerated and instanced targets", () => {
  const wood = new THREE.MeshStandardMaterial(); wood.userData.impactSurface = "wood";
  const metal = new THREE.MeshStandardMaterial({ metalness: .9 });
  const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: .5, roughness: .05 });
  const materials = [wood, metal, glass, wood, metal, glass];
  const geometry = new THREE.BoxGeometry(2, 2, 2, 6, 6, 6);
  const mesh = new THREE.Mesh(geometry, materials);
  const group = new THREE.Group(); group.add(mesh); group.updateMatrixWorld(true);
  assert.equal(accelerateStaticRaycasts([group, mesh]), 1, "group children indexed once");
  for (const [origin, expected] of [[[5, 0, 0], "wood"], [[-5, 0, 0], "metal"], [[0, 5, 0], "glass"]]) {
    const from = new THREE.Vector3(...origin);
    const ray = new THREE.Raycaster(from, from.clone().negate().normalize());
    const hit = ray.intersectObjects([group], true)[0];
    assert.ok(hit);
    assert.equal(getImpactSurface(hit), expected);
  }
  const instances = new THREE.InstancedMesh(geometry, wood, 1);
  instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 0, 0));
  instances.updateMatrixWorld(true);
  const hit = new THREE.Raycaster(new THREE.Vector3(3, 0, 5), new THREE.Vector3(0, 0, -1)).intersectObject(instances)[0];
  assert.equal(getImpactSurface(hit), "wood");
  geometry.dispose(); materials.forEach(m => m.dispose());
});

test("authored tags override appearance; transparency and invalid network tags are handled conservatively", () => {
  assert.equal(getImpactSurface({ object: { material: { metalness: .9, userData: { impactSurface: "rubber" } } } }), "rubber");
  assert.equal(getImpactSurface({ object: { material: { transparent: true, opacity: .5, roughness: 1 } } }), "concrete");
  assert.equal(getImpactSurface({ object: { material: { name: "aged timber" } } }), "wood");
  for (const value of ["__proto__", "constructor", "unknown", null, {}]) assert.equal(normalizeImpactSurface(value), "concrete");
  assert.equal(normalizeImpactSurface("glass"), "glass");
  assert.equal(SURFACE_IMPACTS.water.decal, null);
});

for (const backend of ["webgl", "webgpu"]) {
  test(`${backend}: material bursts stay in two pooled layers, and only hard surfaces throw light`, () => {
    const scene = new THREE.Scene();
    const fx = createParticleFX(THREE, scene, { backend });
    defineSurfaceHits(fx);
    const layers = () => scene.children.filter(o => o.name.startsWith("particleFX:"));
    assert.equal(layers().length, 2);
    const additive = layers().find(o => o.renderOrder === 34);
    for (const surface of Object.keys(SURFACE_IMPACTS)) {
      fx.clear();
      emitSurfaceHit(fx, surface, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.6, -0.8, 0), 1);
      fx.update(0);
      assert.ok(fx.count() > 0, `${surface} emits`);
      assert.ok(fx.count() <= fx.capacity());
      const hasGlints = (additive.isMesh ? additive.geometry.instanceCount : additive.geometry.drawRange.count) > 0;
      assert.equal(hasGlints, ["metal", "glass", "concrete", "brick"].includes(surface), `${surface} glow`);
      for (let i = 0; i < 180; i++) fx.update(1 / 60);
      assert.equal(fx.count(), 0, `${surface} drains`);
    }
    assert.equal(layers().length, 2);
    assert.equal(scene.children.filter(o => o.isLight).length, 0);
    fx.dispose();
  });
}
