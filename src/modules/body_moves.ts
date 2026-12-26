// The dodge roll, the slide and the crouch. `createMoves` is the rules (when one starts, how fast the player goes, what
// it costs), without three.js. `createMoveBody` is the picture: a recorded roll and an animator's slide and crouch, fitted by
// src/scripts/fit-body-moves.py. The poses are only played here: do not pose them in code.
//
// Slide and crouch go on after the mixer and BEFORE the gun is placed: they own the hips and legs, and the chest is put
// back facing the aim, so the player can shoot from both. The roll goes on AFTER the gun is placed: the whole body turns
// over, with the gun pulled in and carried by the chest. Both are taken off again before the next mixer step.
import { clamp, createBodyRig, ease, follow } from "./body_rig.js";
import { CROUCH_STRIDE, MOVE_BONES, MOVE_CLIPS, THIGH } from "./body_moves_clip.js";

export const MOVES = {
  roll: { seconds: .95, fast: 6.4, slow: 3, safeFrom: .06, safeTo: .46, stamina: 22, rest: .2 },
  slide: { seconds: 1, boost: 1.12, slow: 2, rest: .2 },
  crouch: { speed: 1.7, drop: .47, slideDrop: .8, rollDrop: .75 },   // drops: metres the camera and the enemies' aim come down
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function createMoves() {
  const m = {
    kind: "" as "" | "roll" | "slide", t: 0, dirX: 0, dirZ: 0, from: 0, rest: 0,
    /** Crouched, or on the way down into it. */
    crouched: false,
    /** How far the eyes are down, eased, in metres. */
    drop: 0,
    get rolling() { return m.kind === "roll"; },
    get sliding() { return m.kind === "slide"; },
    get low() { return m.crouched || m.kind === "slide"; },
    /** Nothing hurts in the first half of a roll. */
    get safe() { return m.kind === "roll" && m.t >= MOVES.roll.safeFrom && m.t <= MOVES.roll.safeTo; },
    /** `x`, `z`: which way, in the world. */
    roll(x: number, z: number) {
      const n = Math.hypot(x, z);
      if (m.kind === "roll" || m.rest > 0 || n < .01) return false;
      m.kind = "roll"; m.t = 0; m.dirX = x / n; m.dirZ = z / n; m.crouched = false;
      return true;
    },
    slide(vx: number, vz: number) {
      const n = Math.hypot(vx, vz);
      if (m.kind || m.rest > 0 || n < 3.5) return false;
      m.kind = "slide"; m.t = 0; m.dirX = vx / n; m.dirZ = vz / n; m.from = n * MOVES.slide.boost; m.crouched = true;
      return true;
    },
    /** Speed along `dirX`, `dirZ` while a move runs. */
    speed() {
      if (m.kind === "roll") return MOVES.roll.fast + (MOVES.roll.slow - MOVES.roll.fast) * ease((m.t / MOVES.roll.seconds - .4) / .6);
      return m.from + (MOVES.slide.slow - m.from) * Math.pow(clamp(m.t / MOVES.slide.seconds, 0, 1), 1.5);
    },
    end() { if (m.kind) m.rest = MOVES[m.kind].rest; m.kind = ""; m.t = 0; },
    stand() { m.end(); m.crouched = false; },
    /** `hold`: the player wants to be down. `ground`: the feet are on something. */
    update(dt: number, hold: boolean, ground: boolean) {
      m.rest = Math.max(0, m.rest - dt);
      if (m.kind) { m.t += dt; if (m.t >= MOVES[m.kind].seconds) m.end(); }
      if (m.kind === "slide" && !ground) m.end();
      if (m.kind !== "slide") m.crouched = hold && ground && m.kind !== "roll";
      const c = MOVES.crouch, want = m.kind === "roll" ? c.rollDrop * Math.sin(Math.PI * clamp(m.t / MOVES.roll.seconds, 0, 1)) : m.kind === "slide" ? c.slideDrop : m.crouched ? c.drop : 0;
      m.drop = follow(m.drop, want, 11, dt);
    },
  };
  return m;
}
export type Moves = ReturnType<typeof createMoves>;

/** What the body needs to know, so a teammate's body can be driven from the network. */
export type MoveView = { kind: string; t: number; dirX: number; dirZ: number; crouched: boolean };

const KNEE = MOVE_CLIPS.crouch[0], RISEN = MOVE_CLIPS.slide[MOVE_CLIPS.slide.length - 1], HIPS = MOVE_BONES.length * 4;
/** How much of the slide's lean the chest takes. SQUARE: how much of the side-on stance it gives up, or lying back would
 *  drop one shoulder. HOLD: how far the gun goes out from the shoulders and up, in metres, to stay clear of the
 *  chest. DEEP: past this lean, in radians, the chest hardly follows: the clip dips back for a moment as it lands.
 *  RELOAD: the same for a reload, whose hands work low; the head bows less, clear of the raised gun. */
const LIE = .85, DEEP = .6, SQUARE = .75, HOLD = { out: .13, up: .03, pistols: .19 }, RELOAD = { out: .26, up: .24, head: .3 };
const ARMS = ["LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand"];

export function createMoveBody(THREE: typeof import("three"), root: any, model: any) {
  const rig = createBodyRig(THREE, root, model), hips = rig.bone("Hips");
  const bones = MOVE_BONES.map(n => rig.bone(n)), arms = ARMS.map(n => rig.bone(n));
  if (!hips || bones.some(b => !b)) return null;
  const all = [...bones, ...arms.filter(Boolean)], keepLegs = rig.keeper(all, hips), keepRoll = rig.keeper(all, hips);
  const left = rig.limb("LeftArm", "LeftForeArm", "LeftHand"), right = rig.limb("RightArm", "RightForeArm", "RightHand");
  const spine = ["Spine", "Spine1", "Spine2"].map(n => rig.bone(n)), chest = spine[2], neck = rig.bone("Neck"), head = rig.bone("Head");
  const unit = rig.bone("LeftLeg").position.length() / THIGH, rest = hips.position.y;
  const quat = () => new THREE.Quaternion(), vec = () => new THREE.Vector3();
  const pose = MOVE_BONES.map(quat), q = quat(), q2 = quat(), spin = quat(), chestQ = quat(), neckQ = quat(), headQ = quat(), gunTurn = quat(), now = quat(), parent = quat(), part = quat(), lean = quat();
  const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), v = vec(), hint = vec();
  const gun0 = new THREE.Matrix4(), gun1 = new THREE.Matrix4(), m = new THREE.Matrix4(), carry = new THREE.Matrix4(), handL = new THREE.Matrix4(), handR = new THREE.Matrix4();
  const gunAt = vec(), e = new THREE.Euler(.9, -.1, 0, "YXZ"), GRIP = new THREE.Vector3(-.09, -.13, .27), gp = vec(), gq = quat(), was = [vec(), vec()], wasQ = [quat(), quat()], mid = vec(), side = vec(), gs = vec(), tq = quat(), tp = vec();
  let legsOn = false, rollOn = false, heldGun: any = null, low = 0, slid = 0, walk = 0, phase = 0, facing = 0, started = false, lift = 0, height = 0;

  const read = (row: number[]) => { for (let i = 0; i < pose.length; i++) pose[i].fromArray(row, i * 4); height = row[HIPS]; };
  const mix = (row: number[], k: number) => { if (k <= 0) return; for (let i = 0; i < pose.length; i++) pose[i].slerp(q.fromArray(row, i * 4), k); height += (row[HIPS] - height) * k; };
  /** The clip `k` of the way through. */
  const sample = (clip: number[][], k: number) => { const f = clamp(k, 0, 1) * (clip.length - 1), i = Math.min(clip.length - 2, Math.floor(f)); read(clip[i]); mix(clip[i + 1], f - i); };
  /** Puts the pose on, `w` of it, with the hips turned by `turn` from the way the body faces. */
  function lay(w: number, turn: number) {
    pose[0].premultiply(spin.setFromAxisAngle(UP, turn));
    for (let i = 0; i < pose.length; i++) bones[i].quaternion.slerp(pose[i], w);
    hips.position.y += (rest + height * unit - hips.position.y) * w;
    hips.updateWorldMatrix(false, true);
  }
  /** Turns a joint to a world rotation, or part of the way there. */
  function aim(b: any, want: any, share: number) {
    rig.worldQ(b, now); rig.worldQ(b.parent, parent);
    part.identity().slerp(q2.copy(want).multiply(now.invert()), share);
    b.quaternion.premultiply(parent).premultiply(part).premultiply(parent.invert());
    b.updateWorldMatrix(false, true);
  }
  /** The point between the shoulders, and the line from the left one to the right one. */
  const shoulders = () => { side.setFromMatrixPosition(right!.a.matrixWorld); mid.setFromMatrixPosition(left!.a.matrixWorld); side.sub(mid); mid.addScaledVector(side, .5); };
  const heading = (s: MoveView, yaw: number) => wrap(Math.atan2(-s.dirX, -s.dirZ) - yaw);

  return {
    get weight() { return low; },
    /** Takes the roll off again: first of all, because it went on last. */
    restoreRoll() {
      if (!rollOn) return;
      rollOn = false; keepRoll.restore();
      if (heldGun) { heldGun.position.copy(gunAt); heldGun.quaternion.copy(gunTurn); heldGun = null; }
    },
    /** Takes the slide or crouch off again: after the aim's own turns, before the mixer. */
    restoreLegs() { if (legsOn) keepLegs.restore(); legsOn = false; },

    /** Slide and crouch. After the mixer, before the arms. `vx`, `vz`: the speed over the ground, in the world.
     *  `pistols` are held lower than a long gun, so a slide lifts them over the raised knee.
     *  `reloading` brings any gun up and out, because the hands work lower and closer then. */
    legs(dt: number, s: MoveView, yaw: number, vx: number, vz: number, pistols = false, reloading = false) {
      const down = s.crouched || s.kind === "slide", sliding = s.kind === "slide";
      low = down ? Math.min(1, low + dt / .15) : Math.max(0, low - dt / .24);
      if (!started) { facing = yaw; started = true; }
      if (low <= 0) { slid = walk = 0; facing = yaw; return; }
      rig.begin(); keepLegs.save(); legsOn = true;
      rig.worldQ(chest, chestQ); rig.worldQ(neck, neckQ); rig.worldQ(head, headQ);
      let stance = 0;
      if (left && right) { // where the hands are from the shoulders, before the body goes down
        shoulders();
        [left, right].forEach((l, i) => { was[i].setFromMatrixPosition(l.c.matrixWorld).sub(mid); rig.worldQ(l.c, wasQ[i]); });
        side.applyQuaternion(q.copy(rig.rootQ).invert()); stance = Math.atan2(-side.z, side.x);
      }
      const speed = Math.hypot(vx, vz), going = wrap(Math.atan2(-vx, -vz) - yaw);
      let turn = 0;
      slid = sliding ? 1 : Math.max(0, slid - dt / .2);
      if (sliding) { sample(MOVE_CLIPS.slide, s.t / MOVES.slide.seconds); turn = heading(s, yaw); facing = yaw + turn; walk = 0; }
      else {
        // Walking crouched: the hips go the way the body goes, backwards in reverse. Standing: they stay put until the aim is too far round.
        const moving = speed > .25, back = moving && Math.abs(going) > 1.9;
        const off = wrap(yaw - facing), stepping = !moving && Math.abs(off) > .12 && (Math.abs(off) > .6 || walk > .3);
        const goal = moving ? yaw + (back ? wrap(going + Math.PI) : going) : stepping ? yaw : facing;
        facing += wrap(goal - facing) * (1 - Math.exp(-(moving ? 12 : 6) * dt));
        walk = follow(walk, moving || stepping ? 1 : 0, moving ? 14 : 9, dt);
        phase = (((phase + (moving ? speed * (back ? -1 : 1) : stepping ? 1.1 : 0) * dt / CROUCH_STRIDE) % 1) + 1) % 1;
        sample(MOVE_CLIPS.walk, phase); mix(KNEE, 1 - ease(walk)); mix(RISEN, ease(slid));   // out of a slide it goes on from where that ended
        turn = wrap(facing - yaw);
      }
      const w = ease(low);
      lay(w, turn);
      // The chest faces the aim again: bent forward a little in a crouch, lying back in a slide as far as the clip does.
      // The turn back is shared along the spine.
      const ahead = v.set(0, 0, -1).applyQuaternion(rig.rootQ), ax = ahead.x, az = ahead.z;
      const bent = (of: any) => { hint.copy(UP).applyQuaternion(of); return Math.atan2(hint.x * ax + hint.z * az, hint.y); };
      const lie = (bent(rig.worldQ(chest, now)) - bent(chestQ)) * LIE, back = Math.max(lie, -DEEP + (lie + DEEP) * .15) * slid * w, tip = back + .2 * (1 - slid) * w;
      lean.setFromAxisAngle(v.copy(RIGHT).applyQuaternion(rig.rootQ), -tip);
      chestQ.premultiply(q.setFromAxisAngle(UP, -stance * SQUARE * slid * w)).premultiply(lean);
      for (let i = 0; i < 3; i++) { rig.worldQ(chest, now); q.copy(chestQ).multiply(now.invert()); rig.worldQ(spine[i], now); tq.copy(q).multiply(now); aim(spine[i], tq, 1 / (3 - i)); }
      lift = follow(lift, reloading && sliding ? 1 : 0, 14, dt);
      if (lift > .01) { q.setFromAxisAngle(v.copy(RIGHT).applyQuaternion(rig.rootQ), RELOAD.head * lift); neckQ.premultiply(q); headQ.premultiply(q); }
      aim(neck, neckQ, 1); aim(head, headQ, 1);
      // The hands keep their place in front of the shoulders, a little further out: carried back with the chest, the gun
      // would go through it.
      if (slid > 0 && left && right) {
        shoulders();
        const up = pistols ? HOLD.pistols : HOLD.up + (RELOAD.up - HOLD.up) * lift;
        v.set(0, up, -HOLD.out - (RELOAD.out - HOLD.out) * lift).applyQuaternion(rig.rootQ); const px = v.x, py = v.y, pz = v.z, k = slid * w;
        [left, right].forEach((l, i) => {
          v.copy(mid).add(was[i]); v.x += px; v.y += py; v.z += pz;
          rig.worldQ(l.c, now); now.slerp(wasQ[i], k); q2.copy(now);
          hint.set(i ? .7 : -.7, -1, .2).applyQuaternion(rig.rootQ);
          rig.reach(l, v, hint, k); rig.level(l, q2); l.c.updateWorldMatrix(false, true);
        });
      }
    },

    /** The roll. After the gun is placed. `gun` is what the hands hold; `tuck` false leaves the arms to a reload. */
    roll(s: MoveView, yaw: number, gun: any, tuck: boolean) {
      if (s.kind !== "roll") return;
      const T = MOVES.roll.seconds, w = ease(s.t / .15) * (1 - ease((s.t - T + .17) / .17));
      if (w <= .001) return;
      rig.begin(); keepRoll.save(); rollOn = true;
      const held = gun?.parent, inHand = held && held !== root && held !== root.parent;
      if (held) gun0.copy(gun.matrixWorld);
      if (held && tuck && left && right) {
        // The gun comes in against the chest, muzzle up, and the hands stay where they hold it. It is placed by the
        // hand on the grip: a little to the right, low on the chest and clear of the vest.
        gun0.decompose(gp, gq, gs);
        const k = w * .92;
        q.setFromEuler(e); q.premultiply(rig.rootQ).multiply(q2.copy(rig.rootQ).invert());
        tq.identity().slerp(q, k);
        chest.matrixWorld.decompose(v, q, tp);
        const metre = 1 / tp.x;
        tp.copy(GRIP).multiplyScalar(metre).applyMatrix4(chest.matrixWorld);
        hint.setFromMatrixPosition(right.c.matrixWorld);
        tp.lerp(hint, 1 - k).add(v.copy(gp).sub(hint).applyQuaternion(tq));
        gun1.compose(tp, tq.multiply(gq), gs);
        m.copy(gun1).multiply(carry.copy(gun0).invert());
        handL.multiplyMatrices(m, left.c.matrixWorld); handR.multiplyMatrices(m, right.c.matrixWorld);
        for (const [l, h, side] of [[left, handL, -1], [right, handR, 1]] as const) {
          h.decompose(v, q, gs);
          hint.set(side * .8, -1, .3).applyQuaternion(rig.rootQ);
          rig.reach(l, v, hint, 1); rig.level(l, q); l.c.updateWorldMatrix(false, true);
        }
        gun0.copy(gun1);
      }
      carry.copy(chest.matrixWorld).invert();
      sample(MOVE_CLIPS.roll, s.t / T);
      // Turn into the roll at once; turn back to the aim while getting up.
      lay(w, heading(s, yaw) * (1 - ease((s.t / T - .66) / .34)));
      if (held && !inHand) {
        heldGun = gun; gunAt.copy(gun.position); gunTurn.copy(gun.quaternion);
        m.copy(gun.parent.matrixWorld).invert().multiply(chest.matrixWorld).multiply(carry).multiply(gun0);
        m.decompose(gun.position, gun.quaternion, gs);
        gun.updateWorldMatrix(false, true);
      }
    },
  };
}
