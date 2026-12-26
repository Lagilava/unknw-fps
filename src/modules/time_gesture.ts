// The reach for the device on the player's back (the ability on G). The support hand leaves the gun, goes up over
// its own shoulder, takes the grip on the strap, pulls it forward on its cord, lets go and comes back to the gun.
// The arm's path is a recording of a person, fitted to the player in Blender and kept inside what human joints can
// do (src/scripts/animate-slow-reach.py). It is only played here: do not pose it in code.
//
// The arm's keys are turns inside the chest, so the hand meets the handle whatever the legs, the aim and
// the gun are doing. The ends blend with the live gun hold, so it leaves any gun and comes back to it.

import { CLIP_BONES, CLIP_FPS, CLIP_FRAMES, CLIP_STRIKE } from "./time_gesture_clip";

/** Seconds from the button until the hand has the handle, which is when time slows. */
export const GESTURE_STRIKE = CLIP_STRIKE / CLIP_FPS;
export const GESTURE_SECONDS = (CLIP_FRAMES.length - 1) / CLIP_FPS;
/** Seconds the hand takes to leave the live hold, and to settle back into it. */
const LEAVE = .1, SETTLE = .22;
const TORSO = [["Spine", .25], ["Spine1", .35], ["Spine2", .4]] as const, HEAD = [["Neck", .45], ["Head", .55]] as const;
const BODY = CLIP_BONES.length * 4;

type Turn = (bone: any, worldDelta: any) => void;
/** `record` notes a turn put in front of a bone's own, so the game can take it off again next frame. */
export function createTimeGesture(THREE: typeof import("three"), turn: Turn, record: Turn) {
  const quat = () => new THREE.Quaternion();
  const q = quat(), q2 = quat(), frame = quat(), inverse = quat(), euler = new THREE.Euler();
  const found = new WeakMap<any, Map<string, any>>();
  const bonesOf = (model: any) => {
    let map = found.get(model);
    if (!map) {
      map = new Map();
      model.traverse((o: any) => { if (o.isBone) map!.set(o.name.replace(/^mixamorig:?/, ""), o); });
      found.set(model, map);
    }
    return map;
  };
  const at = (t: number) => {
    const f = THREE.MathUtils.clamp(t * CLIP_FPS, 0, CLIP_FRAMES.length - 1), i = Math.min(CLIP_FRAMES.length - 2, Math.floor(f));
    return [CLIP_FRAMES[i], CLIP_FRAMES[i + 1], f - i] as const;
  };

  return {
    /** The torso and head; before the arms and the gun are placed. */
    body(t: number, weight: number, root: any, model: any) {
      if (weight <= .001) return;
      const bones = bonesOf(model), [a, b, k] = at(t);
      root.getWorldQuaternion(frame); inverse.copy(frame).invert();
      const bend = (list: readonly (readonly [string, number])[], from: number) => {
        const v = (i: number) => THREE.MathUtils.degToRad(a[from + i] + (b[from + i] - a[from + i]) * k) * weight;
        for (const [name, share] of list) {
          q.setFromEuler(euler.set(-v(0) * share, v(1) * share, v(2) * share, "XYZ"));
          const bone = bones.get(name);
          if (!bone) continue;
          turn(bone, q.premultiply(frame).multiply(inverse));
          bone.updateMatrixWorld(true);
        }
      };
      bend(TORSO, BODY); bend(HEAD, BODY + 3);
    },
    /** The left arm; after the gun is posed. `weight` below 1 gives the hand back to whatever else needs it. */
    arm(t: number, weight: number, model: any) {
      const own = weight * THREE.MathUtils.smoothstep(t, 0, LEAVE) * (1 - THREE.MathUtils.smoothstep(t, GESTURE_SECONDS - SETTLE, GESTURE_SECONDS));
      if (own <= .001) return;
      const bones = bonesOf(model), [a, b, k] = at(t);
      CLIP_BONES.forEach((name, i) => {
        const bone = bones.get(name);
        if (!bone) return;
        q.fromArray(a, i * 4).slerp(q2.fromArray(b, i * 4), k).normalize();
        q2.copy(bone.quaternion).slerp(q, own);
        q.copy(bone.quaternion).invert().premultiply(q2); // what to put in front of the live turn
        bone.quaternion.copy(q2);
        record(bone, q);
      });
      bones.get(CLIP_BONES[0])?.updateMatrixWorld(true);
    },
  };
}
