// Foot grounding for in-place Mixamo clips.
//
// makeInPlaceClipForModel drops every position track (the source hips are in
// centimetres and would launch the skinned mesh). That also removes the pelvis
// HEIGHT, so the hips sit at bind (T-pose, straight-leg) height in every clip:
// any bent-knee pose lifts the feet off the floor. Measured on the player rig,
// idle hovered ~4.5 cm and the run/sprint clips never brought the lower foot
// within ~10 cm of the ground (the "floating runner").
//
// groundClip() puts a hips translation track back, built in the rig's own bone
// space so source units and model scale never matter:
//   1. the SOURCE pelvis bob (raw hips Y about its mean, or — for jumps — only
//      the crouch/absorb below the start pose, since the physics owns the
//      airborne rise) converted to metres,
//   2. plus a constant measured on the actual rig: sample the clip, find how far
//      the lowest ankle sits above its bind (flat-foot) height, and lower the
//      pelvis by exactly that. Loops are grounded at their lowest planted
//      moment; jumps at frame 0 (standing before the take-off).
// The offset runs along world-up expressed in the hips' parent space, so it is
// correct whatever rotation/scale the armature carries.

export type GroundMode = "loop" | "jump";

export interface GroundRig {
  model: any;          // object the mixer animates
  frame: any;          // heights are measured relative to this object's world Y
  hips: any;
  leftFoot: any;
  rightFoot: any;
  footRestY: number;   // lowest ankle height at bind pose, relative to `frame`
}

// Lowest ankle height (relative to frame) at bind pose. Call before any clip ran.
export function measureFootRest(THREE: any, frame: any, leftFoot: any, rightFoot: any) {
  const v = new THREE.Vector3();
  frame.updateMatrixWorld(true);
  const fy = frame.getWorldPosition(v).y;
  return Math.min(leftFoot.getWorldPosition(v).y, rightFoot.getWorldPosition(v).y) - fy;
}

// Jumps: the scaled source pelvis drop over-corrects (the crouch/landing sank the
// feet ~13 cm on "jump forward"), so ground them per sample instead: at every
// ground-contact sample (before `airFrom`, after `airTo`) the pelvis is lowered
// until the lowest ankle is flat on the floor; through the air span the offset
// is interpolated so the tuck stays authored and the physics carries the height.
function groundJumpClip(THREE: any, clip: any, rig: GroundRig, air: { from: number; to: number }) {
  const { model, frame, hips, leftFoot, rightFoot, footRestY } = rig;
  const trackName = `${hips.name}.position`;
  const saved: any[] = [];
  model.traverse((o: any) => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone()]); });
  const bindPos = hips.position.clone();
  frame.updateMatrixWorld(true);
  const tmp = new THREE.Vector3();
  const parentInv = new THREE.Matrix4().copy(hips.parent.matrixWorld).invert();
  const upLocal = new THREE.Vector3(0, 1, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(parentInv));

  const N = 40;
  const times: number[] = [];
  const offsets: number[] = [];
  const scratch = new THREE.AnimationMixer(model);
  const action = scratch.clipAction(clip);
  action.play();
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * clip.duration;
    action.time = t;
    scratch.update(0);
    frame.updateMatrixWorld(true);
    const fy = frame.getWorldPosition(tmp).y;
    const lowest = Math.min(leftFoot.getWorldPosition(tmp).y, rightFoot.getWorldPosition(tmp).y) - fy;
    times.push(t);
    offsets.push(Math.max(-0.6, Math.min(0.3, footRestY - lowest)));
  }
  scratch.stopAllAction();
  scratch.uncacheRoot(model);
  for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
  model.updateMatrixWorld(true);

  // Air span: straight line between the last take-off and first landing offsets.
  let a = -1, b = -1;
  for (let i = 0; i <= N; i++) {
    if (times[i] <= air.from) a = i;
    if (b < 0 && times[i] >= air.to) b = i;
  }
  if (a >= 0 && b > a) {
    // ...but never lower than what keeps the feet above the floor (an extended
    // leg near lift-off/touch-down would otherwise poke through it).
    for (let i = a + 1; i < b; i++) offsets[i] = Math.max(offsets[i], offsets[a] + (offsets[b] - offsets[a]) * ((i - a) / (b - a)));
  }
  const values = new Float32Array(times.length * 3);
  for (let i = 0; i < times.length; i++) {
    values[i * 3] = bindPos.x + upLocal.x * offsets[i];
    values[i * 3 + 1] = bindPos.y + upLocal.y * offsets[i];
    values[i * 3 + 2] = bindPos.z + upLocal.z * offsets[i];
  }
  const grounded = new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks, new THREE.VectorKeyframeTrack(trackName, times, values)]);
  grounded.userData = { ...(clip.userData || {}), groundMode: "jump" };
  return grounded;
}

export function groundClip(THREE: any, clip: any, rawClip: any, rig: GroundRig, mode: GroundMode = "loop",
  air?: { from: number; to: number }) {
  if (mode === "jump" && air && rig?.hips?.parent && rig.leftFoot && rig.rightFoot && clip
    && !clip.tracks.some((t: any) => t.name === `${rig.hips.name}.position`)) {
    return groundJumpClip(THREE, clip, rig, air);
  }
  const { model, frame, hips, leftFoot, rightFoot, footRestY } = rig;
  if (!hips?.parent || !leftFoot || !rightFoot || !clip) return clip;
  const trackName = `${hips.name}.position`;
  if (clip.tracks.some((t: any) => t.name === trackName)) return clip; // already has hips translation

  const saved: any[] = [];
  model.traverse((o: any) => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone()]); });
  const bindPos = hips.position.clone();

  frame.updateMatrixWorld(true);
  const tmp = new THREE.Vector3();
  const frameY = () => frame.getWorldPosition(tmp).y;
  // One world metre "up", expressed in the hips' parent (bone) space.
  const parentInv = new THREE.Matrix4().copy(hips.parent.matrixWorld).invert();
  const upLocal = new THREE.Vector3(0, 1, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(parentInv));
  const bindHipsHeight = hips.getWorldPosition(new THREE.Vector3()).y - frameY();

  // ── 1. source pelvis bob, in metres ─────────────────────────────────────────
  const raw = rawClip?.tracks?.find((t: any) => /Hips\.position$/.test(t.name));
  let times: number[] = [0, clip.duration];
  let bob: number[] = [0, 0];
  if (raw && raw.times.length > 1 && bindHipsHeight > 0.05) {
    const ys: number[] = [];
    for (let i = 0; i < raw.times.length; i++) ys.push(raw.values[i * 3 + 1]);
    const maxY = Math.max(...ys);
    if (maxY > 0) {
      // Metres per source unit, from the pelvis height (the standing-ish maximum
      // maps to the bind height; a few % off for a run's lower pelvis is < 1 mm of bob).
      const mps = bindHipsHeight / (mode === "jump" ? ys[0] || maxY : maxY);
      const ref = mode === "jump" ? ys[0] : ys.reduce((s, y) => s + y, 0) / ys.length;
      times = Array.from(raw.times);
      bob = ys.map(y => {
        const m = (y - ref) * mps;
        return mode === "jump" ? Math.min(0, m) : m;
      });
    }
  }

  const build = (offset: number) => {
    const values = new Float32Array(times.length * 3);
    for (let i = 0; i < times.length; i++) {
      const m = bob[i] + offset;
      values[i * 3] = bindPos.x + upLocal.x * m;
      values[i * 3 + 1] = bindPos.y + upLocal.y * m;
      values[i * 3 + 2] = bindPos.z + upLocal.z * m;
    }
    return new THREE.VectorKeyframeTrack(trackName, times, values);
  };

  // ── 2. measure the remaining clearance on the real rig ──────────────────────
  const probe = new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks, build(0)]);
  const scratch = new THREE.AnimationMixer(model);
  const action = scratch.clipAction(probe);
  action.play();
  const samples = mode === "jump" ? [0] : Array.from({ length: 36 }, (_, i) => (i / 36) * clip.duration);
  let lowest = Infinity;
  for (const t of samples) {
    action.time = t;
    scratch.update(0);
    frame.updateMatrixWorld(true);
    const y = Math.min(leftFoot.getWorldPosition(tmp).y, rightFoot.getWorldPosition(tmp).y) - frameY();
    lowest = Math.min(lowest, y);
  }
  scratch.stopAllAction();
  scratch.uncacheRoot(model);
  for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
  model.updateMatrixWorld(true);

  const correction = Math.max(-0.5, Math.min(0.5, footRestY - lowest));
  const grounded = new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks, build(correction)]);
  grounded.userData = { ...(clip.userData || {}), groundCorrection: correction, groundMode: mode };
  return grounded;
}
