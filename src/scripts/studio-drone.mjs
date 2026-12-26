// The drones exactly as createDroneMesh builds them in the game (plates, finish, colours, build), hanging in their idle pose.
// Loaded in the browser by photograph-menu.cjs and export-warden.cjs, so the pictures cannot drift from the game.
import { createStormWarden, loadDroneMotion } from "/src/modules/storm_warden.ts";
import { celestialPlates } from "/src/modules/celestial_plates.ts";

await loadDroneMotion("/assets/models/drones/motion.json.gz");
const TYPES = {
  warden: { name: "Siege Drone", colour: 0x77cfff, glow: 0x0a5cff, build: [1.02, 1, 1.01] },
  seraph: { name: "Blink Seraph", colour: 0xb28cff, glow: 0x6e31ff, build: [.9, 1.12, .88] },
  cherub: { name: "Null Cherub", colour: 0x62ffd6, glow: 0x00aa88, build: [1.08, .9, 1.04] },
};

export function studioDrone(THREE, mergeGeometries, kind, seconds = 1.5) {
  const { name, colour, glow, build } = TYPES[kind];
  const body = createStormWarden(THREE, mergeGeometries, { kind, plates: celestialPlates[name] ?? celestialPlates["Storm Warden"],
    palette: { accent: colour, accent2: glow, accent3: 0xb266ff } });
  const mesh = new THREE.Group(), rig = new THREE.Group();
  mesh.add(rig); rig.add(body.root); rig.scale.set(...build);
  mesh.updateMatrixWorld(true);
  const enemy = { alive: true, typeName: name, mesh, body, aggroed: true, staged: true, hp: 100, maxHp: 100, meleeWindUp: -1, vx: 0, vz: 0, yaw: 0,
    visualSpeed: 0, visualTurn: 0, smoothVelX: 0, smoothVelZ: 0, attackPulse: 0, targetHeight: 1.45, targetDist: 9, goalX: 0, goalZ: 9 };
  for (let t = 0; t < seconds; t += 1 / 60) body.update(1 / 60, enemy);
  mesh.updateMatrixWorld(true);
  mesh.userData.head = body.rig.head;
  return mesh;
}
