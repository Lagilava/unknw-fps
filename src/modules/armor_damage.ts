// Where a drone has been hit, kept on its armour. Every suit remembers a few wounds: a place on the plates, how
// wide, how deep and how hot. The plate shader (drone_finish.ts) paints them: soot and bare scratches first, then
// a ragged hole with the wiring showing. No extra draws, no lights, and only uniforms change, so nothing recompiles.
//
// A wound can only get as deep as the drone's health allows (armourStage), so a suit wears down the way its health
// does, and at the place where the rounds went in.

import { armourStage } from "./combat_impact";

export const MAX_WOUNDS = 8;
/** Deepest a wound may be at each armour stage, and where the last one jumps to when a stage is lost. */
const DEEPEST = [.34, .56, .82, 1, 1], BREAKS_TO = [0, .44, .72, .9, 1];

export interface ArmourUniforms {
  /** xyz: place on the unposed body. w: radius. */
  plWounds: { value: any[] };
  /** x: depth 0..1, y: heat 0..1, z: a number per wound. */
  plWoundNow: { value: any[] };
  /** x: wounds in use, y: armour stage, z: how brightly the wiring burns this frame. */
  plHurt: { value: any };
  plGlow: { value: any };
}

export function armourUniforms(THREE: any, glow: any): ArmourUniforms {
  const list = () => Array.from({ length: MAX_WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0));
  return { plWounds: { value: list() }, plWoundNow: { value: list() }, plHurt: { value: new THREE.Vector4(0, 0, 1, 0) }, plGlow: { value: glow.clone() } };
}

export interface Fault { x: number; y: number; z: number; strong: boolean }

/** `body` is the drone's one skinned mesh, every corner of it fixed to a single bone. */
export function createArmourDamage(THREE: any, body: any, uniforms: ArmourUniforms) {
  const now = uniforms.plHurt.value, pos = body.geometry.attributes.position, skin = body.geometry.attributes.skinIndex, index = body.geometry.index;
  const wounds: Array<{ bone: number; depth: number; heat: number; radius: number; first: number }> = [];
  const ray = new THREE.Vector3(), from = new THREE.Vector3(), at = new THREE.Vector3(), toBind = new THREE.Matrix4(), inverse = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), s = new THREE.Vector3();
  let stage = 0, last = -1, faultIn = 1, flicker = 0, clock = 0;

  /** The first plate the round meets, on the unposed body. Returns a corner of that triangle, or -1. */
  function firstPlate(): number {
    let best = Infinity, corner = -1;
    const n = index ? index.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const ia = index ? index.getX(i) : i;
      a.fromBufferAttribute(pos, ia);
      // Most of the body is nowhere near the line.
      s.subVectors(a, from); const along = s.dot(ray);
      if (along > best + .5 || s.lengthSq() - along * along > .3) continue;
      b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1); c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
      e1.subVectors(b, a); e2.subVectors(c, a); p.crossVectors(ray, e2);
      const det = e1.dot(p); if (Math.abs(det) < 1e-9) continue;
      s.subVectors(from, a); const u = s.dot(p) / det; if (u < 0 || u > 1) continue;
      q.crossVectors(s, e1); const v = ray.dot(q) / det; if (v < 0 || u + v > 1) continue;
      const t = e2.dot(q) / det; if (t > 0 && t < best) { best = t; corner = ia; }
    }
    if (corner >= 0) at.copy(from).addScaledVector(ray, best);
    return corner;
  }

  const write = (i: number) => { const w = wounds[i]; uniforms.plWounds.value[i].w = w.radius; uniforms.plWoundNow.value[i].set(w.depth, w.heat, (w.first * 7.31) % 1, 0); };

  /**
   * A round went in at `point` travelling along `dir` (both in the world) on the part carried by `bone`.
   * `depth` and `size` come from the weapon. Returns the stage that was just lost, or 0.
   */
  function hit(point: any, dir: any, bone: any, depth: number, size: number, hp: number, maxHp: number): number {
    const boneAt = body.skeleton.bones.indexOf(bone); if (boneAt < 0) return 0;
    toBind.copy(body.skeleton.boneInverses[boneAt]).invert().multiply(inverse.copy(bone.matrixWorld).invert());
    ray.copy(dir).transformDirection(toBind);
    from.copy(point).applyMatrix4(toBind).addScaledVector(ray, -.3);
    const reached = armourStage(hp, maxHp), lost = reached > stage ? reached : 0;
    stage = Math.max(stage, reached);
    const corner = firstPlate();
    if (corner >= 0) {
      const scale = bone.matrixWorld.getMaxScaleOnAxis() || 1, radius = size / scale;
      let i = -1, near = Infinity;
      for (let k = 0; k < wounds.length; k++) {
        const far = at.distanceTo(uniforms.plWounds.value[k]) / Math.max(wounds[k].radius, radius);
        if (far < near) { near = far; i = k; }
      }
      if (near > 1.05 && wounds.length < MAX_WOUNDS) {
        i = wounds.length;
        wounds.push({ bone: skin.getX(corner), depth: 0, heat: 0, radius, first: i + Math.random() });
        uniforms.plWounds.value[i].set(at.x, at.y, at.z, radius);
      } else if (near > 2.2) {
        // Every place is taken: the shallowest scratch makes way.
        i = 0; for (let k = 1; k < wounds.length; k++) if (wounds[k].depth < wounds[i].depth) i = k;
        Object.assign(wounds[i], { bone: skin.getX(corner), depth: 0, heat: 0, radius });
        uniforms.plWounds.value[i].set(at.x, at.y, at.z, radius);
      }
      const w = wounds[i];
      w.radius = Math.min(Math.max(w.radius, radius) * (1 + depth * .22), .2 / scale * 1.9);
      w.depth = Math.max(w.depth, Math.min(DEEPEST[stage], w.depth + depth));
      w.heat = Math.min(1, w.heat + .25 + depth);
      last = i;
    }
    if (lost && last >= 0) {
      const w = wounds[last]; w.depth = Math.max(w.depth, BREAKS_TO[stage]); w.heat = 1; w.radius = Math.min(w.radius * 1.35, .42 / (bone.matrixWorld.getMaxScaleOnAxis() || 1));
    }
    if (last >= 0) write(last);
    now.x = wounds.length; now.y = stage;
    return lost;
  }

  /** Where a wound is now, in the world. */
  function place(i: number, out: any) {
    const w = wounds[i], v = uniforms.plWounds.value[i];
    return out.set(v.x, v.y, v.z).applyMatrix4(body.skeleton.boneInverses[w.bone]).applyMatrix4(body.skeleton.bones[w.bone].matrixWorld);
  }

  /** Cools the wounds and works the faults. Returns one when something shorts out this frame. */
  function update(dt: number): Fault | null {
    if (!wounds.length) return null;
    clock += dt;
    for (let i = 0; i < wounds.length; i++) if (wounds[i].heat > .001) { wounds[i].heat *= Math.exp(-1.5 * dt); write(i); }
    flicker = Math.max(0, flicker - dt * 3.2);
    // Sound wiring glows evenly; from stage three it stutters, and near the end it is dark more than it is lit.
    const stutter = stage < 3 ? 1 : (Math.sin(clock * 31) * Math.sin(clock * 12.7) > (stage > 3 ? .1 : -.35) ? 1 : .12);
    now.z = stutter * (.75 + .25 * Math.sin(clock * 5.3)) + flicker * 1.6;
    if (stage < 3) return null;
    faultIn -= dt;
    if (faultIn > 0) return null;
    faultIn = stage > 3 ? .3 + Math.random() * .7 : .9 + Math.random() * 1.8;
    flicker = 1;
    let i = Math.floor(Math.random() * wounds.length);
    for (let k = 0; k < wounds.length; k++) if (wounds[k].depth > wounds[i].depth && Math.random() < .6) i = k;
    place(i, at);
    return { x: at.x, y: at.y, z: at.z, strong: stage > 3 };
  }

  /** After death: the metal cools and the wiring dies. */
  function cool(dt: number) {
    now.z = Math.max(0, now.z - dt * 1.4) * (Math.random() < .12 ? .3 : 1);
    for (let i = 0; i < wounds.length; i++) if (wounds[i].heat > .001) { wounds[i].heat *= Math.exp(-1.1 * dt); write(i); }
  }

  function reset() { wounds.length = 0; stage = 0; last = -1; faultIn = 1; flicker = 0; now.set(0, 0, 1, 0); }
  return { hit, update, cool, place, reset, get stage() { return stage; }, get count() { return wounds.length; }, depth: (i: number) => wounds[i]?.depth ?? 0 };
}
