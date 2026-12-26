/**
 * The sights themselves, on the gun: what the aiming camera looks through.
 *
 * The baked weapon models have closed lenses, a solid block for a pistol rear sight and a carry
 * handle in the way on the LMG, because nobody was ever meant to put an eye behind them. fitSights
 * opens those up once per model and adds the few parts that were missing. Coordinates are gun-local:
 * x runs along the barrel towards the muzzle, y is up.
 */
import type { GunType } from './gun_config';

type Box = [x0: number, x1: number, y0: number, y1: number, z: number];
export interface SightSpec {
  /** Where the eye sits: behind the gun, level with the middle of its sight. */
  eye: [x: number, y: number];
  /** Triangles that lie wholly inside one of these are removed (closed lenses, blocks in the way). */
  cut?: Box[];
  /** A scope: everything within `r` of the axis is bored out between the two x values. */
  bore?: { y: number; r: number; x0: number; x1: number };
  /** Parts ahead of this x and above this y leave the picture while the eye is at the scope. */
  front?: { x: number; y: number };
}

export const WEAPON_SIGHTS: Record<GunType, SightSpec> = {
  pistol: { eye: [-.62, .1215], cut: [[-.16, -.11, .09, .13, .034]] },
  rifle: { eye: [-.50, .178], cut: [[.078, .087, .14, .218, .04]] },
  shotgun: { eye: [-.72, .168] },
  smg: { eye: [-.48, .205], cut: [[.040, .048, .172, .238, .04]] },
  lmg: { eye: [-.58, .207], cut: [[.02, .345, .1, .26, .06]] },
  dmr: { eye: [-.42, .182], bore: { y: .182, r: .0305, x0: -.14, x1: .28 }, front: { x: -.098, y: 0 } },
  akimbo: { eye: [-.60, .17] },
  flak: { eye: [-.48, .216], cut: [[.006, .014, .185, .247, .05]] },
  sniper: { eye: [-.62, .200] },
};

const inBox = (b: Box, x: number, y: number, z: number) =>
  x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] && Math.abs(z) <= b[4];

/** Edits the shared model in place, once. Every gun cloned from it afterwards has the sights. */
export function fitSights(THREE: any, model: any, gunType: GunType) {
  if (model.userData.sightsFitted) return;
  model.userData.sightsFitted = true;
  const spec = WEAPON_SIGHTS[gunType];
  model.updateMatrixWorld(true);
  const inverse = model.matrixWorld.clone().invert(), toGun = new THREE.Matrix4(), v = new THREE.Vector3();
  let body: any = null, bodySize = 0;
  const meshes: any[] = [];
  model.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
  for (const mesh of meshes) {
    const geometry = mesh.geometry, position = geometry.attributes.position;
    if (position.count > bodySize) { body = mesh; bodySize = position.count; }
    toGun.multiplyMatrices(inverse, mesh.matrixWorld);
    const points = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(toGun).toArray(points, i * 3);
    const index = geometry.index ? geometry.index.array : Uint32Array.from({ length: position.count }, (_, i) => i);
    const keep: number[] = [], front: number[] = [];
    let cut = 0;
    for (let i = 0; i < index.length; i += 3) {
      const corners = [index[i], index[i + 1], index[i + 2]];
      const every = (test: (x: number, y: number, z: number) => boolean) =>
        corners.every(c => test(points[c * 3], points[c * 3 + 1], points[c * 3 + 2]));
      const bore = spec.bore;
      if (spec.cut?.some(box => every((x, y, z) => inBox(box, x, y, z)))
        || (bore && every((x, y, z) => x > bore.x0 && x < bore.x1 && Math.hypot(y - bore.y, z) < bore.r))) { cut++; continue; }
      const ahead = spec.front && every((x, y) => x > spec.front!.x && y > spec.front!.y);
      (ahead ? front : keep).push(...corners);
    }
    if (cut || front.length) geometry.setIndex(keep);
    if (front.length) {
      const geometryFront = geometry.clone();
      geometryFront.setIndex(front);
      const part = new THREE.Mesh(geometryFront, mesh.material);
      part.name = 'SightFront';
      mesh.add(part);
    }
  }
  if (!body) return;

  // New metal wears the gun's own baked material, pointed at one plain dark spot of its texture.
  const uv = body.geometry.attributes.uv;
  const plain = darkSpot(body) ?? (uv ? [uv.getX(0), uv.getY(0)] : [0, 0]);
  const metal = (geometry: any, x: number, y: number, z = 0) => {
    const coords = geometry.attributes.uv;
    for (let i = 0; i < coords.count; i++) coords.setXY(i, plain[0], plain[1]);
    const mesh = new THREE.Mesh(geometry, body.material);
    mesh.position.set(x, y, z);
    model.add(mesh);
    return mesh;
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => metal(new THREE.BoxGeometry(w, h, d), x, y, z);
  const glow = (color: number, x: number, y: number, z: number, r: number) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(r, 14), new THREE.MeshBasicMaterial({ color }));
    mesh.rotation.y = -Math.PI / 2; // faces the eye
    mesh.position.set(x, y, z);
    model.add(mesh);
  };
  const glass = (x: number, y: number, w: number, h: number, color: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .09, depthWrite: false }));
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(x, y, 0);
    mesh.name = 'SightGlass';
    model.add(mesh);
  };

  if (gunType === 'pistol') {
    // Two posts with a notch between them, three dots: two behind, one in front.
    box(-.134, .1025, 0, .036, .008, .062);
    for (const side of [-1, 1]) {
      box(-.134, .1125, side * .0205, .036, .018, .021);
      glow(0x9dffb0, -.1525, .1135, side * .0205, .0042);
    }
    glow(0xff8a4c, .2085, .1125, 0, .0042);
  } else if (gunType === 'rifle') glass(.083, .178, .07, .07, 0x7fd8ff);
  else if (gunType === 'smg') glass(.044, .205, .07, .062, 0xffc27a);
  else if (gunType === 'flak') glass(.010, .216, .085, .058, 0xffb27a);
  else if (gunType === 'shotgun') glow(0xff7a3c, .845, .1585, 0, .0046);
  else if (gunType === 'lmg') {
    // A wide open sight where the carry handle was.
    const x = -.03, y = .207;
    box(x, .159, 0, .12, .012, .05);
    box(x, .1685, 0, .05, .009, .098);
    box(x, .2475, 0, .05, .007, .098);
    for (const side of [-1, 1]) box(x, y, side * .0455, .05, .08, .007);
    glass(x + .012, y, .084, .072, 0x9dffb0);
  } else if (gunType === 'dmr') {
    const tube = metal(new THREE.CylinderGeometry(.0312, .0312, .05, 40, 1, true), -.112, spec.eye[1]);
    tube.rotation.z = Math.PI / 2;
    tube.geometry.scale(-1, 1, 1); // turned inside out: only its inner wall is ever seen
    const rim = metal(new THREE.TorusGeometry(.0335, .0032, 10, 44), -.137, spec.eye[1]);
    rim.rotation.y = Math.PI / 2;
    glass(-.105, spec.eye[1], .058, .058, 0x9ab6ff);
  }
}

/** The darkest place in the gun's baked texture that some of its surface already uses. */
function darkSpot(mesh: any): [number, number] | null {
  const image = mesh.material.map?.image, uv = mesh.geometry.attributes.uv;
  if (!image?.width || !uv || typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, 128, 128);
    const data = context.getImageData(0, 0, 128, 128).data;
    let best = Infinity, spot: [number, number] | null = null;
    for (let i = 0; i < uv.count; i += 7) {
      const u = uv.getX(i), t = uv.getY(i);
      const x = Math.min(127, Math.max(0, Math.floor(u * 128))), y = Math.min(127, Math.max(0, Math.floor(t * 128)));
      const at = (y * 128 + x) * 4;
      const score = Math.abs((data[at] + data[at + 1] + data[at + 2]) / 3 - 34); // near-black, not a black hole
      if (score < best) { best = score; spot = [u, t]; }
    }
    return spot;
  } catch { return null; }
}

/** Takes the front of a scope out of the way while the eye is behind it. */
export function setSightFront(gun: any, visible: boolean) {
  if (gun.userData.sightFrontShown === visible) return;
  let found = false;
  gun.traverse((o: any) => { if (o.name === 'SightFront') { o.visible = visible; found = true; } });
  if (found) gun.userData.sightFrontShown = visible;
}

/**
 * With the eye at the gun, the shoulders and collar would fill the bottom of the picture. This sorts
 * the triangles of the player's body so the arms come first, and returns the switch that draws only
 * those. No material changes, so nothing recompiles.
 */
export function splitArms(THREE: any, model: any): (on: boolean) => void {
  const split: { geometry: any; arms: number }[] = [], hidden: any[] = [];
  model.traverse((mesh: any) => {
    if (!mesh.isSkinnedMesh) return;
    if (/Vest|Helmet|Hair|Eyelash|Pants|Boots/i.test(mesh.name)) { hidden.push(mesh); return; }
    if (!/Body|Shirt/i.test(mesh.name) || !mesh.geometry.index || mesh.geometry.groups.length) return;
    // Its own copy: co-op players share the original.
    const geometry = mesh.geometry = mesh.geometry.clone();
    const { skinIndex, skinWeight } = geometry.attributes, index = geometry.index;
    const arm = mesh.skeleton.bones.map((bone: any) => /(Left|Right)(Arm|ForeArm|Hand)/i.test(bone.name));
    const onArm = (vertex: number) => {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (arm[skinIndex.getComponent(vertex, k)]) weight += skinWeight.getComponent(vertex, k);
      return weight > .5;
    };
    const arms: number[] = [], rest: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      (corners.every(onArm) ? arms : rest).push(...corners);
    }
    geometry.setIndex(arms.concat(rest));
    split.push({ geometry, arms: arms.length });
  });
  let shown = false;
  return on => {
    if (on === shown) return;
    shown = on;
    for (const mesh of hidden) mesh.visible = !on;
    for (const { geometry, arms } of split) geometry.setDrawRange(0, on ? arms : Infinity);
  };
}
