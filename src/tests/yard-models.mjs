// Run with node src/tests/yard-models.mjs after Blender export and meshopt packing.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Box3, Vector3, Group } from 'three';

async function load(path) {
  const bytes = readFileSync(new URL('../../assets/' + path + '.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  scene.updateMatrixWorld(true);
  return scene;
}
const bounds = object => new Box3().setFromObject(object, true);
const kit = await load('world/yard-kit');
for (const name of ['Hatch','Medallion','Salvage','ReceiverPack','Antenna']) {
  const part = kit.getObjectByName(name);
  assert(part, name);
  assert(!bounds(part).isEmpty(), name);
}
const hinge = new Group();
hinge.position.set(0,.79,-.51);
hinge.add(kit.getObjectByName('Hatch'));
const body = bounds(kit.getObjectByName('Salvage'));
hinge.updateMatrixWorld(true);
assert(bounds(hinge).min.y > .72 && bounds(hinge).max.y < 1.1);
// Allow 0.1 mm of quantisation on the front catches.
assert(body.max.x < 1 && body.max.z <= .6501);
hinge.rotation.x = -2;
hinge.updateMatrixWorld(true);
assert(bounds(hinge).max.y > 1.68 && bounds(hinge).max.z < -.4);
const radio = bounds(kit.getObjectByName('ReceiverPack'));
assert(radio.max.z < 0 && radio.min.y > 1.15 && radio.max.y < 1.6);
const antenna = bounds(kit.getObjectByName('Antenna'));
assert(Math.abs(antenna.min.y + .18) < .01);
const guardian = await load('world/quay-guardian');
let beacons = 0;
guardian.traverse(o => { if (o.material?.name.startsWith('Pilot')) beacons++; });
assert(beacons > 0);
const flame = await load('models/weapons/flamethrower');
let meshes = 0;
flame.traverse(o => { if (o.isMesh) meshes++; });
assert(meshes <= 10);
const nozzle = flame.getObjectByName('FlameNozzle').getWorldPosition(new Vector3());
assert(nozzle.distanceTo(new Vector3(.84,.05,0)) < .0001);
console.log('Yard models OK. Incinerator meshes',meshes);
