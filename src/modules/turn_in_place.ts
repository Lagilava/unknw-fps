// Turning on the spot. The gun and shoulders follow the aim at once; the feet stay where they are until the body has
// wound up too far over them, then step round one at a time, and the hips follow the feet.
//
// Laid over whatever standing clip is playing, after the mixer and before the arms: the turn in the hips is taken out
// again up the spine, so nothing above the chest moves and the aim cannot shift.
//
// Each foot is one number, the heading it is planted at. Its place on the ground is the clip's own foot position swung
// round the body to that heading, so a planted foot is exactly still in the world while the body turns above it.
import { clamp, createBodyRig, ease } from "./body_rig.js";

export const TURN = {
  windUp: .5,        // how far a foot is left behind before it has to step (29 degrees)
  leftover: .2,      // once the turn is over, a foot further out than this is brought home
  settle: .3,        // how long the aim must hold still first
  reach: 1.15,       // past this a foot cannot stay down: in a spin it pivots along
  stepSeconds: .34,
  quickest: .15,     // a step in the fastest turns
  lead: .32,         // while still turning, a foot lands ahead of the body
  lift: .075,
  hips: .6,          // share of the feet's heading the pelvis takes
};

export type Foot = { heading: number; from: number; aim: number; t: number; seconds: number };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The decisions, without a body: which foot is where, and when it steps. */
export function createStance() {
  const foot = (): Foot => ({ heading: 0, from: 0, aim: 0, t: 1, seconds: 1 });
  const left = foot(), right = foot(), feet = [left, right];
  let facing = 0, rate = 0, still = 0, last: Foot | null = null, started = false;

  function plant(heading: number) { for (const f of feet) { f.heading = f.from = f.aim = heading; f.t = 1; } facing = heading; rate = 0; still = 0; last = null; started = true; }

  /** `heading` grows turning left. Returns the foot that touched down this frame, if any. */
  function update(dt: number, heading: number, standing: boolean): Foot | null {
    if (!started) plant(heading);
    if (dt <= 0) return null;
    const turned = wrap(heading - facing); facing = heading;
    rate += (clamp(turned / dt, -14, 14) - rate) * (1 - Math.exp(-16 * dt));
    still = Math.abs(turned) / dt < .35 ? still + dt : 0;
    if (!standing) {
      // Walking, jumping, falling: the clip has the legs. Hand them over within a few frames.
      const k = 1 - Math.exp(-16 * dt);
      for (const f of feet) { f.heading += wrap(heading - f.heading) * k; f.t = Math.min(1, f.t + dt / .1); }
      last = null;
      return null;
    }
    let landed: Foot | null = null;
    for (const f of feet) if (f.t < 1) {
      f.t = Math.min(1, f.t + dt / f.seconds);
      // It is put down where the body is going, not where it was when the foot came up.
      const goal = heading + clamp(rate * .16, -TURN.lead, TURN.lead), k = ease(f.t);
      f.aim += wrap(goal - f.aim) * (1 - Math.exp(-14 * dt));
      f.heading = f.from + wrap(f.aim - f.from) * k;
      if (f.t >= 1) { landed = last = f; }
    }
    const pace = clamp(Math.abs(rate) / 7, 0, 1), seconds = TURN.stepSeconds + (TURN.quickest - TURN.stepSeconds) * pace;
    if (left.t >= 1 && right.t >= 1) {
      const limit = still > TURN.settle ? TURN.leftover : TURN.windUp;
      // The foot on the side it turns to opens the turn; after that they take turns.
      const need = (f: Foot) => {
        const behind = wrap(heading - f.heading), inside = (behind > 0) === (f === left);
        return Math.abs(behind) - (f === last ? .35 : 0) + (!last && inside ? .12 : 0);
      };
      const next = need(left) >= need(right) ? left : right, behind = Math.abs(wrap(heading - next.heading));
      const other = next === left ? right : left, otherBehind = Math.abs(wrap(heading - other.heading));
      const go = behind > limit ? next : otherBehind > limit ? other : null;
      if (go) { go.from = go.heading; go.aim = heading; go.t = 0; go.seconds = seconds; }
      else if (Math.max(behind, otherBehind) < .05) last = null;
    }
    for (const f of feet) {
      const behind = wrap(f.heading - heading), held = clamp(behind, -TURN.reach, TURN.reach);
      if (held !== behind) { f.heading = heading + held; f.from += held - behind; }
    }
    return landed;
  }
  return { left, right, update, plant, get turnRate() { return rate; } };
}

export function createTurnInPlace(THREE: any, root: any, model: any) {
  const rig = createBodyRig(THREE, root, model), { bone, limb, turn, reach, worldQ } = rig;
  const hips = bone("Hips"), spine = [bone("Spine"), bone("Spine1"), bone("Spine2")].filter(Boolean);
  const legs: any[] = [limb("LeftUpLeg", "LeftLeg", "LeftFoot"), limb("RightUpLeg", "RightLeg", "RightFoot")];
  if (!hips || !spine.length || !legs[0] || !legs[1]) return null;
  const stance = createStance(), feet = [stance.left, stance.right];
  const keep = rig.keeper([hips, ...spine, ...legs.flatMap((l: any) => [l.a, l.b, l.c])], hips);
  let applied = false, lastX = NaN, lastZ = NaN;
  const ankle = [new THREE.Vector3(), new THREE.Vector3()], hint = [new THREE.Vector3(), new THREE.Vector3()], sole = [new THREE.Quaternion(), new THREE.Quaternion()];
  const up = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(), q = new THREE.Quaternion(), hipPoint = new THREE.Vector3(), shift = new THREE.Vector3();

  /** Takes last frame's work off again. Call before the mixer writes. */
  function restore() { if (applied) { keep.restore(); applied = false; } }

  /** Call after the mixer. Returns how hard a foot came down this frame (0 = none did). */
  function update(dt: number, standing: boolean): number {
    restore();
    const heading = root.rotation.y, p = root.position;
    // Put somewhere else (a respawn, a cutscene): start from standing square.
    if (!(Math.hypot(p.x - lastX, p.z - lastZ) < 1)) stance.plant(heading);
    lastX = p.x; lastZ = p.z;
    const landed = stance.update(dt, heading, standing);
    const off = feet.map(f => wrap(f.heading - heading));
    if (Math.abs(off[0]) < .002 && Math.abs(off[1]) < .002 && feet[0].t >= 1 && feet[1].t >= 1) return 0;

    keep.save(); applied = true;
    const scale = rig.begin();
    legs.forEach((l: any, i: number) => {
      hipPoint.setFromMatrixPosition(l.a.matrixWorld); ankle[i].setFromMatrixPosition(l.c.matrixWorld);
      hint[i].setFromMatrixPosition(l.b.matrixWorld).sub(across.addVectors(hipPoint, ankle[i]).multiplyScalar(.5));
      worldQ(l.c, sole[i]);
    });
    const pelvis = (off[0] + off[1]) * .5 * TURN.hips;
    const air = feet.map(f => f.t < 1 ? Math.sin(Math.PI * f.t) : 0);
    // The weight goes over the foot that stays, and the hips sink a little as they wind up.
    const lean = (air[1] - air[0]) * .02, sink = Math.min(.03, Math.abs(pelvis) * .03) + (air[0] + air[1]) * .008;
    shift.set(-lean * scale, -sink * scale, 0).applyQuaternion(rig.rootQ);
    hipPoint.setFromMatrixPosition(hips.matrixWorld).add(shift);
    hips.position.copy(hips.parent.worldToLocal(hipPoint));
    turn(hips, 0, pelvis, 0);
    hips.updateWorldMatrix(false, true);
    for (const s of spine) { turn(s, 0, -pelvis / spine.length, 0); s.updateWorldMatrix(false, true); }

    legs.forEach((l: any, i: number) => {
      const f = feet[i], a = air[i];
      ankle[i].x -= p.x; ankle[i].z -= p.z;
      ankle[i].applyAxisAngle(up, off[i]);
      ankle[i].x += p.x; ankle[i].z += p.z;
      ankle[i].y += a * TURN.lift * scale;
      hint[i].applyAxisAngle(up, (off[i] + pelvis) * .5);
      reach(l, ankle[i], hint[i], 1);
      // Heel first off the ground, toes a little up as it comes down.
      const roll = f.t < 1 ? a * (.42 - .62 * f.t) : 0;
      across.set(1, 0, 0).applyQuaternion(rig.rootQ).applyAxisAngle(up, off[i]);
      sole[i].premultiply(q.setFromAxisAngle(up, off[i])).premultiply(q.setFromAxisAngle(across, -roll));
      rig.level(l, sole[i]);
      l.c.updateWorldMatrix(false, true);
    });
    return landed ? clamp(Math.abs(stance.turnRate) / 6, .35, 1) : 0;
  }
  return { update, restore, stance };
}
