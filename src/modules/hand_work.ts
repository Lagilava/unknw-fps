// The player's hands at the Pack-a-Punch and the mystery box: feeding a gun to the press and taking it back, throwing
// the lid up and taking a gun out of the air. The moves are animated in Blender on recordings of people
// (src/scripts/animate-hand-work.py) and only played here: do not pose them in code.
//
// They are laid on last, over whatever the body and the gun hold are doing. The clip was made with the rifle, so what is
// worked out here is the difference to the gun really held: where its grips are, and that no wrist folds too far for it.

import { clamp, createBodyRig } from "./body_rig";
import { WORK_ARMS, WORK_CLIPS, WORK_FINGERS, WORK_FPS, WORK_OPEN } from "./hand_work_clip";

export type Work = keyof typeof WORK_CLIPS;
export const workSeconds = (work: Work) => (WORK_CLIPS[work].length - 1) / WORK_FPS;
/** How far from the middle of the machine or the box the player stands; STAND and BOX in animate-hand-work.py. */
export const WORK_STAND: Record<Work, number> = { pack: 1.12, box: 1.0 };

const HIPS = 0, PELVIS = 3, TORSO = 4, HEAD = 7, PALM = 10, GUN = 13, HOLD = 17, ARMS = 19, WRIST = 56 * Math.PI / 180;
const BACK = [["Spine", .25], ["Spine1", .35], ["Spine2", .4]] as const, NECK = [["Neck", .45], ["Head", .55]] as const;

export function createHandWork(THREE: typeof import("three"), root: any, model: any) {
  const rig = createBodyRig(THREE, root, model), hips = rig.bone("Hips");
  const hands = [rig.limb("RightArm", "RightForeArm", "RightHand"), rig.limb("LeftArm", "LeftForeArm", "LeftHand")];
  const knuckles = [rig.bone("RightHandMiddle1"), rig.bone("LeftHandMiddle1")];
  const legs = [rig.limb("LeftUpLeg", "LeftLeg", "LeftFoot"), rig.limb("RightUpLeg", "RightLeg", "RightFoot")];
  const arms = WORK_ARMS.map(rig.bone), fingers = WORK_FINGERS.map(rig.bone), trunk = [...BACK, ...NECK].map(([n]) => rig.bone(n));
  if (!hips || [...hands, ...legs, ...knuckles, ...arms, ...trunk].some(b => !b)) return null;
  const spots = [...new Set([hips, ...trunk, ...arms, ...fingers.filter(Boolean), ...legs.flatMap(l => [l!.a, l!.b, l!.c])])];
  const keep = rig.keeper(spots, hips);
  const quat = () => new THREE.Quaternion(), vec = () => new THREE.Vector3();
  const q = quat(), q2 = quat(), e = new THREE.Euler(), inverse = quat(), v = vec(), hint = vec(), at = vec(), fore = vec(), along = vec(), scale = vec();
  const gunQ = quat(), wantQ = quat(), palm = vec(), LEVEL = quat().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const live = hands.map(() => ({ palm: vec(), q: quat(), rel: quat(), inner: vec(), on: vec() }));
  const feet = legs.map(() => ({ at: vec(), q: quat(), knee: vec() })), offset = vec();
  const row = new Float64Array(ARMS + arms.length * 4), other = new Float64Array(row.length);
  let on = false;

  function read(work: Work, t: number, out: Float64Array) {
    const rows = WORK_CLIPS[work], f = clamp(t * WORK_FPS, 0, rows.length - 1), i = Math.min(rows.length - 2, Math.floor(f)), k = f - i;
    for (let n = 0; n < out.length; n++) out[n] = rows[i][n] + (rows[i + 1][n] - rows[i][n]) * k;
  }
  const palmOf = (i: number, out: any) => out.setFromMatrixPosition(hands[i]!.c.matrixWorld).lerp(v.setFromMatrixPosition(knuckles[i].matrixWorld), .45);
  /** Turns a joint about the body's own axes: lean ahead, turn left, tip left, in degrees. */
  function bend(bone: any, lean: number, twist: number, tilt: number) {
    const r = THREE.MathUtils.degToRad;
    q.setFromEuler(e.set(-r(lean), r(twist), r(tilt), "XYZ")).premultiply(rig.rootQ).multiply(inverse);
    rig.worldQ(bone.parent, q2);
    bone.quaternion.premultiply(q2).premultiply(q).premultiply(q2.invert());
    bone.updateWorldMatrix(false, true);
  }

  return {
    /** Takes it off again: before anything else is taken off, because it went on last. */
    restore() { if (on) keep.restore(); on = false; },

    /** `t` seconds into the work, `weight` of it. `from` is a second to blend out of, `mix` how far that has gone. */
    apply(work: Work, t: number, weight: number, gun: any, from = 0, mix = 1) {
      if (weight <= .001 || !gun || gun.parent !== root) return;
      rig.begin(); keep.save(); on = true; inverse.copy(rig.rootQ).invert();
      read(work, t, row);
      if (mix < 1) { read(work, from, other); for (let n = 0; n < row.length; n++) row[n] = other[n] + (row[n] - other[n]) * mix; }
      const w = weight;
      // How this gun is held now.
      gun.matrixWorld.decompose(at, gunQ, scale);
      q2.copy(gunQ).invert();
      live.forEach((hand, i) => {
        palmOf(i, hand.palm); rig.worldQ(hands[i]!.c, hand.q);
        hand.rel.copy(q2).multiply(hand.q);
        hand.inner.copy(hand.palm).sub(v.setFromMatrixPosition(hands[i]!.c.matrixWorld)).applyQuaternion(q.copy(hand.q).invert());
        hand.on.copy(hand.palm).sub(live[0].palm).applyQuaternion(q2);
      });
      offset.copy(at).sub(live[0].palm).applyQuaternion(q2);
      feet.forEach((foot, i) => {
        const l = legs[i]!; foot.at.setFromMatrixPosition(l.c.matrixWorld); rig.worldQ(l.c, foot.q);
        foot.knee.setFromMatrixPosition(l.b.matrixWorld).sub(v.setFromMatrixPosition(l.a.matrixWorld).add(foot.at).multiplyScalar(.5));
      });
      // Hips, back and head; then the legs, whose feet stay where they stand.
      v.setFromMatrixPosition(hips.matrixWorld).add(at.set(row[HIPS], row[HIPS + 1], row[HIPS + 2]).multiplyScalar(w).applyQuaternion(rig.rootQ));
      hips.position.copy(hips.parent.worldToLocal(v)); hips.updateWorldMatrix(false, true);
      const lean = row[TORSO], twist = row[TORSO + 1], tilt = row[TORSO + 2], pelvis = row[PELVIS];
      bend(hips, pelvis * w, twist * .25 * w, 0);
      BACK.forEach(([, share], i) => bend(trunk[i], (lean - pelvis) * share * w, twist * .75 * share * w, tilt * share * w));
      NECK.forEach(([, share], i) => bend(trunk[3 + i], row[HEAD] * share * w, row[HEAD + 1] * share * w, row[HEAD + 2] * share * w));
      feet.forEach((foot, i) => { rig.reach(legs[i], foot.at, foot.knee, 1); rig.level(legs[i], foot.q); legs[i]!.c.updateWorldMatrix(false, true); });
      // Both arms as they were animated.
      arms.forEach((bone, i) => { bone.quaternion.slerp(q.fromArray(row as any, ARMS + i * 4).normalize(), w); });
      arms[0].updateWorldMatrix(false, true); arms[4].updateWorldMatrix(false, true);
      // The gun, by its grip.
      q.set(row[GUN], row[GUN + 1], row[GUN + 2], row[GUN + 3]).normalize().multiply(LEVEL).premultiply(rig.rootQ);
      gunQ.slerp(q, w);
      palm.copy(live[0].palm).lerp(at.set(row[PALM], row[PALM + 1], row[PALM + 2]).applyMatrix4(root.matrixWorld), w);
      // Then each hand that holds it goes to this gun's own grip.
      live.forEach((hand, i) => {
        const l = hands[i]!, hold = 1 - w + row[HOLD + i] * w;
        if (hold < .01) return;
        rig.worldQ(l.c, q2); wantQ.copy(q2).slerp(q.copy(gunQ).multiply(hand.rel), hold);
        palmOf(i, at).lerp(along.copy(hand.on).applyQuaternion(gunQ).add(palm), hold);
        for (let pass = 0; pass < 3; pass++) {
          hint.setFromMatrixPosition(l.b.matrixWorld).sub(v.setFromMatrixPosition(l.a.matrixWorld).add(fore.setFromMatrixPosition(l.c.matrixWorld)).multiplyScalar(.5));
          v.copy(at).sub(along.copy(hand.inner).applyQuaternion(wantQ)); rig.reach(l, v, hint, 1);
          fore.setFromMatrixPosition(l.c.matrixWorld).sub(v.setFromMatrixPosition(l.b.matrixWorld)).normalize();
          along.copy(knuckles[i].position).applyQuaternion(wantQ).normalize();
          const over = (along.angleTo(fore) - WRIST) * w;
          if (over > .002) wantQ.premultiply(q.setFromAxisAngle(along.cross(fore).normalize(), over));
        }
        v.copy(at).sub(along.copy(hand.inner).applyQuaternion(wantQ)); rig.reach(l, v, hint, 1);
        rig.level(l, wantQ); l.c.updateWorldMatrix(false, true);
      });
      const flat = WORK_OPEN[work];
      fingers.forEach((bone, i) => {
        const open = (1 - row[HOLD + (WORK_FINGERS[i].startsWith("Right") ? 0 : 1)]) * w;
        if (bone && open > .01 && i * 4 < flat.length) bone.quaternion.slerp(q.fromArray(flat, i * 4), open);
      });
      gun.position.copy(root.worldToLocal(at.copy(offset).applyQuaternion(gunQ).add(palm)));
      gun.quaternion.copy(inverse).multiply(gunQ);
      gun.updateMatrixWorld(true);
    },

    /** Where the right palm is at second `t`, in the player's space, and how the gun lies there (its turn from level ahead). */
    grip(work: Work, t: number, out: any, turn: any) {
      read(work, t, other); out.set(other[PALM], other[PALM + 1], other[PALM + 2]);
      turn.set(other[GUN], other[GUN + 1], other[GUN + 2], other[GUN + 3]).normalize().multiply(LEVEL); return out;
    },
  };
}
export type HandWork = NonNullable<ReturnType<typeof createHandWork>>;
