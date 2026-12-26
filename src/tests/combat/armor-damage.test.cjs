const test = require("node:test"), assert = require("node:assert/strict");
const THREE = require("three");
const { loadModule } = require("../helpers/enemy-sim.cjs");
const { armourUniforms, createArmourDamage, MAX_WOUNDS } = loadModule("modules/armor_damage.ts");

/** A box of armour fixed to one bone. */
function suit() {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), n = geometry.attributes.position.count, bone = new THREE.Bone();
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
  const body = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial()); body.add(bone); body.bind(new THREE.Skeleton([bone]));
  body.position.set(4, 2, -3); body.rotation.y = 1.1; body.updateMatrixWorld(true);
  const uniforms = armourUniforms(THREE, new THREE.Color(1, 1, 1)), armour = createArmourDamage(THREE, body, uniforms);
  const shoot = (x, y, hp, depth = .2) => armour.hit(bone.localToWorld(new THREE.Vector3(x, y, .5)), new THREE.Vector3(0, 0, -1).transformDirection(bone.matrixWorld), bone, depth, .1, hp, 100);
  return { armour, uniforms, shoot, bone };
}

test("a wound sits where the round went in, on a body that has moved and turned", () => {
  const { armour, uniforms, shoot, bone } = suit();
  shoot(.2, .3, 95);
  const at = uniforms.plWounds.value[0];
  assert.ok(Math.abs(at.x - .2) < 1e-4 && Math.abs(at.y - .3) < 1e-4 && Math.abs(at.z - .5) < 1e-4, JSON.stringify(at));
  assert.ok(armour.place(0, new THREE.Vector3()).distanceTo(bone.localToWorld(new THREE.Vector3(.2, .3, .5))) < 1e-4);
});

test("healthy armour is only scratched, and each stage breaks once", () => {
  const { armour, shoot } = suit(), lost = [];
  for (let hp = 99; hp > 76; hp--) lost.push(shoot(0, 0, hp));
  assert.ok(lost.every(l => l === 0)); assert.ok(armour.depth(0) <= .34);
  for (let hp = 76; hp > 0; hp--) lost.push(shoot(0, 0, hp));
  assert.deepEqual(lost.filter(Boolean), [1, 2, 3, 4]);
});

test("wounds are bounded, neighbours join, and a reset leaves nothing", () => {
  const { armour, uniforms, shoot } = suit();
  for (let i = 0; i < 6; i++) shoot(.01 * i, 0, 90);
  assert.equal(armour.count, 1);
  for (let i = 0; i < 60; i++) shoot(Math.sin(i * 2.4) * .45, Math.cos(i * 1.7) * .45, 20);
  assert.ok(armour.count <= MAX_WOUNDS);
  for (const v of uniforms.plWounds.value) assert.ok(v.w <= .43);
  armour.reset();
  assert.deepEqual([armour.count, armour.stage, uniforms.plHurt.value.x], [0, 0, 0]);
});

test("only badly hurt armour shorts out", () => {
  const { armour, shoot } = suit(); let faults = 0;
  shoot(0, 0, 60); for (let i = 0; i < 1200; i++) if (armour.update(1 / 60)) faults++;
  assert.equal(faults, 0);
  shoot(0, 0, 8); for (let i = 0; i < 1200; i++) if (armour.update(1 / 60)) faults++;
  assert.ok(faults > 10 && faults < 80, String(faults));
});
