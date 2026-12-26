// The joint work shared by bodies that are solved on top of a clip (zombie_body.ts, crew_body.ts): turning a joint
// about the body's own axes, reaching with an arm or a leg, and springs for what happens after a knock.
//
// Space: x to its right, y up, z the way it faces, in metres. Turns are about those axes too: +x bows forward,
// +y turns to its left, +z tips it to its left. The root itself faces -z.

export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const ease = (n: number) => { const c = clamp(n, 0, 1); return c * c * (3 - 2 * c); };
export const follow = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

export function createBodyRig(THREE: any, root: any, model: any) {
  const bone = (n: string) => model.getObjectByName(`mixamorig${n}`) || null;
  const limb = (a: string, b: string, c: string) => { const l = { a: bone(a), b: bone(b), c: bone(c) }; return l.a && l.b && l.c ? l : null; };
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), rootQ = new THREE.Quaternion();
  const e1 = new THREE.Euler(0, 0, 0, "YXZ"), scale = new THREE.Vector3(), pos = new THREE.Vector3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), dir = new THREE.Vector3(), pole = new THREE.Vector3(), axis = new THREE.Vector3(), mid = new THREE.Vector3();
  const worldQ = (o: any, out: any) => { o.matrixWorld.decompose(pos, out, scale); return out; };

  /** Call once a frame, before the first turn. Returns the root's scale. */
  function begin() { root.updateWorldMatrix(true, true); worldQ(root, rootQ); return scale.x; }
  /** Turn a joint about the body's own axes. */
  function turn(b: any, x: number, y: number, z: number) {
    if (!b || (!x && !y && !z)) return;
    // The root faces -z, so the body's right is the root's +x but its forward is the root's -z.
    e1.set(-x, y, z); q1.setFromEuler(e1);
    q2.copy(rootQ).multiply(q1).multiply(q3.copy(rootQ).invert());        // the turn, in the world
    worldQ(b.parent, q1);
    b.quaternion.premultiply(q1).premultiply(q2).premultiply(q1.invert());
  }
  const bodyPoint = (out: any, x: number, y: number, z: number) => out.set(x, y, -z).applyMatrix4(root.matrixWorld);
  function swing(b: any, from: any, to: any) {
    q1.setFromUnitVectors(from.normalize(), to.normalize());
    worldQ(b.parent, q2);
    b.quaternion.premultiply(q2).premultiply(q1).premultiply(q2.invert());
    b.updateWorldMatrix(false, true);
  }
  /** Two-joint reach: puts `c` at `target`, the middle joint bending towards `hint`. */
  function reach(l: any, target: any, hint: any, amount: number) {
    if (amount < .004) return;
    A.setFromMatrixPosition(l.a.matrixWorld); B.setFromMatrixPosition(l.b.matrixWorld); C.setFromMatrixPosition(l.c.matrixWorld);
    const upper = A.distanceTo(B), lower = B.distanceTo(C);
    T.copy(target).lerp(C, 1 - amount);
    dir.copy(T).sub(A);
    const d = Math.min(Math.max(dir.length(), Math.abs(upper - lower) + .01), (upper + lower) * .995);
    dir.normalize(); T.copy(A).addScaledVector(dir, d);
    // Middle joint: on the circle both bones allow, on the hint's side.
    const along = (upper * upper - lower * lower + d * d) / (2 * d), off = Math.sqrt(Math.max(0, upper * upper - along * along));
    pole.copy(hint).addScaledVector(dir, -hint.dot(dir));
    if (pole.lengthSq() < 1e-6) pole.copy(B).sub(A).addScaledVector(dir, -axis.copy(B).sub(A).dot(dir));
    pole.normalize();
    mid.copy(A).addScaledVector(dir, along).addScaledVector(pole, off);
    swing(l.a, B.sub(A), axis.copy(mid).sub(A));
    B.setFromMatrixPosition(l.b.matrixWorld); C.setFromMatrixPosition(l.c.matrixWorld);
    swing(l.b, C.sub(B), axis.copy(T).sub(B));
  }
  /** Turns the last joint of a limb back to a world rotation, after the joints above it have moved. */
  function level(l: any, rotation: any) { worldQ(l.b, q1); l.c.quaternion.copy(q1.invert()).multiply(rotation); }

  /** Remembers the clip's own pose, so what is added here never builds up from one frame to the next. */
  function keeper(joints: any[], hips: any) {
    const pose = joints.map(b => b.quaternion.clone()), home = hips ? hips.position.clone() : null;
    return {
      save() { joints.forEach((b, i) => pose[i].copy(b.quaternion)); if (hips) home.copy(hips.position); },
      restore() { joints.forEach((b, i) => b.quaternion.copy(pose[i])); if (hips) hips.position.copy(home); },
    };
  }
  return { bone, limb, rootQ, worldQ, begin, turn, bodyPoint, reach, level, keeper };
}

/** Damped springs, solved exactly, so any frame time is stable. */
export function createSprings(hz: number[], damping: number[]) {
  const n = hz.length, x = new Float64Array(n), v = new Float64Array(n);
  function step(dt: number) {
    for (let i = 0; i < n; i++) {
      const w = hz[i] * Math.PI * 2, z = damping[i], wd = w * Math.sqrt(1 - z * z), k = (v[i] + z * w * x[i]) / wd;
      const decay = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), d = x[i];
      x[i] = decay * (d * c + k * s); v[i] = decay * (v[i] * c - (z * w * k + wd * d) * s);
    }
  }
  return { x, v, step, clear() { x.fill(0); v.fill(0); } };
}
