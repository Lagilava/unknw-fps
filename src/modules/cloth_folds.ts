import * as THREE from "three";

// How the player's clothes answer the body. Creases bunch behind a bent knee, at the hip and in the crook of the elbow,
// the kneecap pulls the cloth smooth, and what hangs loose swings after the leg. The folds are a cloth simulation made in
// Blender (src/scripts/player_folds/build.py), kept as two shapes per garment: here is only how much of each to wear.
// The shader's half is `letFold` in environment.js.
//
//            shape A                 shape B
//   Pants    knee at 100 degrees     thigh lifted 80 degrees     left and right by themselves
//   Shirt    elbow at 100 degrees    arm down from the T-pose    left and right by themselves
//   Vest     back bent 45 degrees    waist turned 40 degrees

const FILE = "../assets/models/player-folds.bin.gz";
type Sheet = { from: number; pairs: Uint16Array; index: Uint16Array; lift: Int16Array; a: Int16Array; b: Int16Array; na: Int8Array; nb: Int8Array };

async function unpack(url: string): Promise<Record<string, Sheet>> {
  const answer = await fetch(new URL(url, window.location.href).href);
  if (!answer.ok) throw new Error(`${answer.status} ${url}`);
  let data = await answer.arrayBuffer();
  const head = new Uint8Array(data, 0, 2); // some servers have already unpacked it
  if (head[0] === 0x1f && head[1] === 0x8b) data = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const size = new DataView(data).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
  const kinds: any = { u16: Uint16Array, i16: Int16Array, i8: Int8Array }, sheets: any = {};
  for (const [name, parts] of Object.entries<any>(info)) {
    const sheet: any = sheets[name] = { from: parts.from };
    for (const [key, [kind, at, count]] of Object.entries<any>(parts.lists)) sheet[key] = new kinds[kind](data, 4 + size + at, count);
  }
  return sheets;
}

/** Cuts the clothes of a freshly loaded player finer and gives every point its folds. Once, before the model is copied. */
export async function addClothFolds(model: THREE.Object3D): Promise<boolean> {
  let sheets: Record<string, Sheet>;
  try { sheets = await unpack(FILE); } catch (error) { console.warn("The clothes stay stiff", error); return false; }
  for (const [name, sheet] of Object.entries(sheets)) {
    const mesh = model.getObjectByName(name) as THREE.SkinnedMesh;
    if (!mesh?.isSkinnedMesh || mesh.geometry.attributes.position.count !== sheet.from) { console.warn("Folds made for another", name); continue; }
    mesh.geometry = finer(mesh.geometry, sheet);
  }
  return true;
}

function finer(old: THREE.BufferGeometry, sheet: Sheet): THREE.BufferGeometry {
  const { from, pairs } = sheet, more = pairs.length / 2, count = from + more, out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const was = old.attributes[name], n = was.itemSize, list = new Float32Array(count * n);
    for (let i = 0; i < from; i++) for (let k = 0; k < n; k++) list[i * n + k] = was.getComponent(i, k);
    for (let i = 0; i < more; i++) for (let k = 0; k < n; k++)
      list[(from + i) * n + k] = (list[pairs[i * 2] * n + k] + list[pairs[i * 2 + 1] * n + k]) / 2;
    if (name === "position") for (let i = 0; i < more * 3; i++) list[from * 3 + i] += sheet.lift[i] / 1e5; // round, not flat between the old points
    if (name === "normal") for (let i = from * 3; i < list.length; i += 3) {
      const size = Math.hypot(list[i], list[i + 1], list[i + 2]) || 1;
      list[i] /= size; list[i + 1] /= size; list[i + 2] /= size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(list, n));
  }
  const bone = old.attributes.skinIndex, weight = old.attributes.skinWeight;
  const bones = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const both = new Map<number, number>();
    for (const v of i < from ? [i] : [pairs[(i - from) * 2], pairs[(i - from) * 2 + 1]]) for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(v, k), b = bone.getComponent(v, k);
      if (w > 0) both.set(b, (both.get(b) ?? 0) + w);
    }
    const best = [...both].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = best.reduce((s, p) => s + p[1], 0) || 1;
    best.forEach(([b, w], k) => { bones[i * 4 + k] = b; weights[i * 4 + k] = w / sum; });
  }
  out.setAttribute("skinIndex", new THREE.BufferAttribute(bones, 4));
  out.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  // Hundredths of a millimetre; the fourth number of A is how loose the cloth hangs there.
  out.setAttribute("foldA", new THREE.BufferAttribute(sheet.a, 4)); out.setAttribute("foldB", new THREE.BufferAttribute(sheet.b, 4));
  out.setAttribute("foldNA", new THREE.BufferAttribute(sheet.na, 4, true)); out.setAttribute("foldNB", new THREE.BufferAttribute(sheet.nb, 4, true));
  out.setIndex(new THREE.BufferAttribute(sheet.index, 1));
  out.userData.first = from;
  out.userData.plain = old; // a quarter of the triangles: teammates wear this one
  return out;
}

/** What the shader is told: how much of shape A and B on the left and on the right, and where loose cloth has swung to. */
export type FoldUniforms = { foldWear: { value: THREE.Vector4 }; foldSwingL: { value: THREE.Vector3 }; foldSwingR: { value: THREE.Vector3 } };

/** Folds go in a little late and settle with a small wobble, like cloth: a spring per number. */
class Follow {
  at = NaN; speed = 0;
  constructor(private rate: number, private calm: number) {}
  go(to: number, dt: number): number {
    if (!(dt > 0) || Number.isNaN(this.at)) { if (Number.isNaN(this.at)) this.at = to; return this.at; }
    for (let left = Math.min(dt, .1); left > 1e-5;) {
      const h = Math.min(left, 1 / 120); left -= h;
      this.speed += ((to - this.at) * this.rate * this.rate - this.speed * 2 * this.calm * this.rate) * h;
      this.at += this.speed * h;
    }
    return this.at;
  }
}

/** Loose cloth halfway along a limb: it is pulled along by the limb and overshoots when the limb stops. World metres. */
class Swing {
  private last = new THREE.Vector3(); private was = new THREE.Vector3(); private speed = new THREE.Vector3(); private fresh = true;
  readonly off = new THREE.Vector3();
  constructor(private rate: number, private calm: number, private most: number) {}
  go(at: THREE.Vector3, dt: number): void {
    if (this.fresh || at.distanceToSquared(this.last) > 1) { this.fresh = false; this.last.copy(at); this.was.set(0, 0, 0); this.speed.set(0, 0, 0); this.off.set(0, 0, 0); return; }
    if (!(dt > 0)) return;
    const now = pull.subVectors(at, this.last).divideScalar(dt); this.last.copy(at);
    const jerk = shove.subVectors(this.was, now); this.was.copy(now); // the limb's change of speed, turned round
    this.speed.addScaledVector(jerk, .55);
    for (let left = Math.min(dt, .1); left > 1e-5;) {
      const h = Math.min(left, 1 / 120); left -= h;
      this.speed.addScaledVector(this.off, -this.rate * this.rate * h).multiplyScalar(Math.exp(-2 * this.calm * this.rate * h));
      this.off.addScaledVector(this.speed, h);
    }
    // Cloth has only so much slack: it goes taut instead of flying off.
    const far = this.off.length();
    if (far > 1e-6) this.off.multiplyScalar(this.most * Math.tanh(far / this.most) / far);
  }
}
const pull = new THREE.Vector3(), shove = new THREE.Vector3();

/** Reads the skeleton each frame and dresses the clothes to match. Null when the model has no folds. */
export function createClothFolds(model: THREE.Object3D) {
  const wear = (name: string): FoldUniforms | null => {
    const mesh: any = model.getObjectByName(name);
    return mesh?.geometry?.attributes.foldA ? mesh.material.fold ?? null : null;
  };
  const pants = wear("Ch17_Pants"), shirt = wear("Ch17_Shirt"), vest = wear("Ch17_Vest");
  if (!pants || !shirt || !vest) return null;
  const mesh = model.getObjectByName("Ch17_Pants") as THREE.SkinnedMesh, bones: Record<string, THREE.Bone> = {}, rest: Record<string, THREE.Quaternion> = {};
  for (const part of ["Pants", "Shirt", "Vest", "Body"]) {
    const skeleton = (model.getObjectByName("Ch17_" + part) as THREE.SkinnedMesh)?.skeleton;
    skeleton?.bones.forEach((bone, i) => {
      const name = bone.name.replace(/^mixamorig[0-9]*:?/, "");
      bones[name] = bone;
      rest[name] ??= new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(skeleton.boneInverses[i])).invert();
    });
  }
  if (!["Hips", "Spine1", "Spine2", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg", "LeftFoot", "RightFoot", "LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"].every(n => bones[n])) return null;

  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  const q = new THREE.Quaternion(), p = new THREE.Quaternion(), size = new THREE.Vector3();
  const at = (name: string, out: THREE.Vector3) => out.setFromMatrixPosition(bones[name].matrixWorld);
  /** How a bone has turned from the pose the clothes were made in, in the world. */
  const turned = (name: string, out: THREE.Quaternion) => { bones[name].matrixWorld.decompose(d, out, size); return out.multiply(q2.copy(rest[name]).invert()); };
  const q2 = new THREE.Quaternion();
  const bend = (from: string, mid: string, to: string) => {
    at(mid, b); a.subVectors(b, at(from, a)); c.subVectors(at(to, c), b);
    return a.angleTo(c) * THREE.MathUtils.RAD2DEG;
  };
  const knee = [new Follow(30, .5), new Follow(30, .5)], hip = [new Follow(26, .55), new Follow(26, .55)];
  const elbow = [new Follow(30, .5), new Follow(30, .5)], arm = [new Follow(24, .6), new Follow(24, .6)];
  const back = new Follow(20, .5), waist = new Follow(20, .5);
  const legSwing = [new Swing(24, .22, .022), new Swing(24, .22, .022)], armSwing = [new Swing(30, .28, .012), new Swing(30, .28, .012)], hem = new Swing(19, .2, .026);
  const keep = THREE.MathUtils.clamp, numbers: any = {};

  function update(dt: number): void {
    // Into the space the clothes were cut in: the swing is added there, before the bones carry it.
    const home = (swing: Swing, bone: string, out: THREE.Vector3) => out.copy(swing.off).applyQuaternion(turned(bone, q).invert()).divideScalar(mesh.matrixWorld.getMaxScaleOnAxis());
    turned("Hips", p).invert();
    ["Left", "Right"].forEach((side, i) => {
      const leg = bend(side + "UpLeg", side + "Leg", side + "Foot");
      const thigh = a.subVectors(at(side + "Leg", a), at(side + "UpLeg", b)).applyQuaternion(p).normalize(); // seen from the hips
      const lift = Math.atan2(thigh.z, -thigh.y) * THREE.MathUtils.RAD2DEG;
      const k = knee[i].go(keep(leg / 100, 0, 1.3), dt), h = hip[i].go(keep(lift / 80, -.2, 1.35), dt);
      pants.foldWear.value.setComponent(i, k); pants.foldWear.value.setComponent(i + 2, h);
      const e = elbow[i].go(keep(bend(side + "Arm", side + "ForeArm", side + "Hand") / 100, 0, 1.3), dt);
      // The arm leaves the T-pose along its own side: 0 straight out, 1 where it holds a gun.
      turned("Spine2", q).invert();
      a.subVectors(at(side + "ForeArm", a), at(side + "Arm", b)).applyQuaternion(q).normalize();
      const s = arm[i].go(keep((1 - a.x * (i ? -1 : 1)) / .95, 0, 1.25), dt);
      shirt.foldWear.value.setComponent(i, e); shirt.foldWear.value.setComponent(i + 2, s);
      legSwing[i].go(at(side + "Leg", a).lerp(at(side + "Foot", b), .35), dt); armSwing[i].go(at(side + "ForeArm", a), dt);
      home(legSwing[i], side + "Leg", i ? pants.foldSwingR.value : pants.foldSwingL.value);
      home(armSwing[i], side + "ForeArm", i ? shirt.foldSwingR.value : shirt.foldSwingL.value);
      if (!i) Object.assign(numbers, { knee: k, hip: h, elbow: e, arm: s });
    });
    // The upper back against the hips: forward is a bend, round is a twist.
    turned("Spine2", q); turned("Hips", p); q.premultiply(p.invert());
    const w = q.w < 0 ? -2 : 2;
    const f = back.go(keep(w * q.x * THREE.MathUtils.RAD2DEG / 45, -.2, 1.5), dt), t = waist.go(keep(Math.abs(w * q.y) * THREE.MathUtils.RAD2DEG / 40, 0, 1.1), dt);
    vest.foldWear.value.set(f, f, t, t);
    hem.go(at("Spine", a), dt);
    home(hem, "Spine", vest.foldSwingL.value); vest.foldSwingR.value.copy(vest.foldSwingL.value);
    Object.assign(numbers, { bend: f, twist: t });
  }
  return { update, vest, numbers };
}
