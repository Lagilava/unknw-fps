// The zombie's own body on top of its clips: weight, aim and pain.
//
// The moves themselves (gaits, blows, leaps) are animated in Blender: never pose one here. Only what depends on the
// moment (where you are, which way the bullet went) is solved here, after the mixer, in this order: remember where the
// feet are, move the hips, bend the spine and head, put the feet back with the leg joints. Because the feet are put
// back, the hips can drop or be knocked sideways and the legs take the load instead of sliding.
// The joint work itself, and the axes, are in body_rig.ts.
import { clamp, createBodyRig, createSprings, ease, follow } from "./body_rig";
import type { Grip } from "./zombie_hold";

type V3 = [number, number, number];
/** Things it does when nobody is near: seconds each. */
const HABITS = { sniff: 1.7, shudder: .9, crack: 1.2 } as const;
type Habit = keyof typeof HABITS;
const HABIT_NAMES = Object.keys(HABITS) as Habit[];
const STUMBLE_SECONDS = 1;

export interface BodyInput {
  /** Metres to the target and which way it is, in the body's frame. */
  distance: number; bearing: number; targetHeight: number;
  hunting: boolean; speed: number; accel: number; turn: number;
  /** 0..1, how much the gait is a run, and its phase in radians. */
  stride: number;
  /** On all fours, or lying: only the neck and the pain are added. */
  crawling: boolean; busy: boolean;
  /** 0..1, in the middle of a blow: the clip owns the back, and the shoulders only turn to you. */
  striking: number;
  /** 0..1, how close to dying it is. */
  wounds?: number;
  /** Who it has hold of: where each wrist goes, right first (zombie_hold.ts). */
  grips?: Grip[];
}

export function createZombieBody(THREE: any, root: any, model: any) {
  const rig = createBodyRig(THREE, root, model), { bone, limb, rootQ, worldQ, turn, bodyPoint, reach } = rig;
  const hips = bone("Hips"), spine = [bone("Spine"), bone("Spine1"), bone("Spine2")].filter(Boolean), neck = bone("Neck"), head = bone("Head");
  const legs = [limb("RightUpLeg", "RightLeg", "RightFoot"), limb("LeftUpLeg", "LeftLeg", "LeftFoot")];
  const arms = [limb("RightArm", "RightForeArm", "RightHand"), limb("LeftArm", "LeftForeArm", "LeftHand")];
  const jawDown = bone("JawDowm"), jawUp = bone("JawUp");       // the rig's own spelling
  const whole = !!(hips && spine.length === 3 && neck && head && legs[0] && legs[1] && arms[0] && arms[1]);
  // Every joint this file writes.
  const { save, restore } = rig.keeper([hips, ...spine, neck, head, jawDown, jawUp, ...[...legs, ...arms].flatMap(l => l ? [l.a, l.b, l.c] : [])].filter(Boolean), hips);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), axis = new THREE.Vector3();
  const footAt = [new THREE.Vector3(), new THREE.Vector3()], footQ = [new THREE.Quaternion(), new THREE.Quaternion()];
  const inverse = new THREE.Matrix4(), handQ = new THREE.Quaternion(), gripQ = new THREE.Quaternion(), restQ = new THREE.Quaternion();
  /** A turn whose y lies along `f` and whose x is as near `t` as that allows. */
  const facing = (q: any, f: any, t: any) => { B.copy(f).normalize(); A.copy(t).addScaledVector(B, -B.dot(t)).normalize(); C.crossVectors(A, B); return q.setFromRotationMatrix(inverse.makeBasis(A, B, C)); };
  /** How each hand lies in its own bone: fingers and thumb. */
  const palms = arms.map((l, i) => {
    const s = i ? "Left" : "Right", m = bone(`${s}HandMiddle1`) || bone(`${s}HandIndex1`), t = bone(`${s}HandThumb1`);
    return l && m && t ? facing(new THREE.Quaternion(), m.position.clone(), t.position.clone()).invert() : null;
  });
  let size = 1;

  // ── Springs: what a body does after it is knocked ──────────────────────────
  const [HX, HY, HZ, TILT, ROLL, YAW, BEND, SIDE, TWIST, NOD, SHAKE, LEG_R, LEG_L] = Array.from({ length: 13 }, (_, i) => i);
  const { x, v, step: springs, clear } = createSprings([2, 2.3, 2, 2.1, 2, 2.2, 2.6, 2.4, 2.5, 3.2, 3.2, 1.9, 1.9], [.7, .72, .7, .6, .6, .6, .5, .5, .5, .38, .4, .8, .8]);
  /** (hx, hz): the way the bullet travels in the body's frame. (atX, atY): where it went in, metres right and up. */
  function hurt(hx: number, hz: number, power: number, atX: number, atY: number) {
    const leg = atY < .85, high = atY > 1.55, side = atX >= 0 ? 1 : -1;
    if (stumble <= 0 && (leg || power > 1.25) && atHand < 24) { stumble = STUMBLE_SECONDS; stumbleSide = side; cue("stumble"); }
    power *= 2;
    v[HX] += hx * power * .9; v[HZ] += hz * power * 1.3;
    if (leg) {
      v[HY] -= power * 1.5; v[atX >= 0 ? LEG_R : LEG_L] += 9 * power; v[TILT] += 2.6 * power; v[ROLL] -= side * 2.6 * power;
      return;
    }
    // A round off centre spins the shoulder it hits; one in the head snaps the neck and the chest follows.
    v[BEND] += hz * power * (high ? 3.6 : 7.5); v[SIDE] -= hx * power * 4;
    v[TWIST] += (hz * atX * 26 + hx * 2.2) * power;
    v[NOD] += hz * power * (high ? 15 : -4.5); v[SHAKE] -= hx * power * (high ? 11 : -3);
    v[HY] -= power * .35; v[TILT] += hz * power * 1.2;
  }

  // ── State ──────────────────────────────────────────────────────────────────
  /** Moves worth hearing. The game empties this list and plays them (`playBodyCue`). */
  const cues: string[] = root.userData.cues ||= [];
  const cue = (name: string) => { if (cues.length < 8) cues.push(name); };
  let detail = 1;
  let lean = 0, bank = 0, lookY = 0, lookX = 0, jaw = 0, clock = Math.random() * 50;
  let stumble = 0, stumbleSide = 1, atHand = 60;
  let habit: Habit | null = null, habitTime = 0, habitIn = 1 + Math.random() * 5;
  const out = new THREE.Vector3(), hint = new THREE.Vector3();
  const limp = Math.random() < .5 ? 1 : -1, limpiness = .4 + Math.random() * .7, stoop = Math.random() * .1, cant = (Math.random() - .5) * .2;

  function update(dt: number, input: BodyInput, stepPhase: number) {
    if (!whole) return;
    clock += dt;
    springs(dt);
    const near = !input.crawling && !input.busy;

    const hit = input.striking, calm = 1 - hit;
    // ── Stumble, habits ────────────────────────────────────────────────
    atHand = input.distance;
    stumble = Math.max(0, stumble - dt);
    const fall = stumble > 0 ? ease((STUMBLE_SECONDS - stumble) / .18) * ease(stumble / .55) : 0;
    const settled = near && input.speed < .3 && !hit && input.distance > 4;
    if (habit) { habitTime += dt; if (habitTime > HABITS[habit] || !settled) { habit = null; habitIn = 3 + Math.random() * 6; } }
    else if (settled && (habitIn -= dt) <= 0) act(HABIT_NAMES[Math.floor(Math.random() * HABIT_NAMES.length)]);
    const h = habit ? habitTime / HABITS[habit] : 0, held = habit ? ease(h / .2) * (1 - ease((h - .78) / .22)) : 0;
    const sniff = habit === "sniff" ? held : 0, shake = habit === "shudder" ? held : 0, crack = habit === "crack" ? held : 0;
    const wounds = clamp(input.wounds || 0, 0, 1) * (input.busy ? 0 : 1), tremor = shake * .16 + wounds * .025;

    // ── Body targets ─────────────────────────────────────────────────────────
    lean = follow(lean, clamp(input.accel * .035 + input.speed * .012, -.2, .16) * calm, 7, dt);
    bank = follow(bank, clamp(input.turn * .13 * Math.min(1, input.speed / 2), -.38, .38), 6, dt);
    const seen = input.hunting && near ? 1 : 0;
    lookY = follow(lookY, seen * clamp(input.bearing, -1.05, 1.05), 7, dt);
    lookX = follow(lookX, seen * clamp((1.62 - input.targetHeight) / Math.max(.8, input.distance), -.35, .45), 7, dt);
    const run = input.stride, foot = Math.sin(stepPhase), twice = Math.cos(stepPhase * 2);
    const drag = Math.max(0, foot * limp) * limpiness * (input.speed > .1 ? 1 : 0) * .06;
    const roam = seen ? 0 : 1, breath = Math.sin(clock * 2.1), loll = Math.sin(clock * .53) * .6 + Math.sin(clock * .83 + 1) * .4;
    const alive = input.busy ? 0 : 1;

    // Nothing to put back or reach for at a distance: only the turns, no joint solving.
    detail = input.distance < 24 ? 1 : 0;
    size = rig.begin();
    if (detail) for (let i = 0; i < 2; i++) { footAt[i].setFromMatrixPosition(legs[i].c.matrixWorld); worldQ(legs[i].c, footQ[i]); }

    // ── Hips ─────────────────────────────────────────────────────────────────
    const dip = drag - x[HY] + Math.abs(bank) * .1 + fall * .3 + wounds * .05;
    const hipX = x[HX] - bank * .16;
    const hipZ = fall * .12 + x[HZ] + lean * .12;
    if (detail && !input.crawling) {
      inverse.copy(hips.parent.matrixWorld).invert();
      A.setFromMatrixPosition(hips.matrixWorld);
      out.set(hipX, -clamp(dip, -.36, .46), -hipZ).applyQuaternion(rootQ).multiplyScalar(size).add(A);
      hips.position.copy(out.applyMatrix4(inverse));
    }
    if (!input.crawling) turn(hips, lean * .5 + clamp(x[TILT], -.4, .5), lookY * (.12 + .3 * hit) + clamp(x[YAW], -.4, .4), bank * .5 + limp * drag * 1.2 + clamp(x[ROLL], -.4, .4));
    hips.updateWorldMatrix(false, true);

    // ── Spine, a third each, then neck and head: each joint adds a little ─────
    const bow = (lean + stoop * calm) + breath * .012 * alive + clamp(x[BEND], -.8, .7) + fall * .75 + wounds * .16 * calm - sniff * .12;
    const yawing = lookY * (.4 + .2 * hit) - foot * run * .05 + clamp(x[TWIST], -.9, .9) + loll * .05 * roam * alive + Math.sin(clock * 41) * tremor + fall * stumbleSide * .3;
    const tip = bank * .6 - limp * drag * 1.6 + clamp(x[SIDE], -.5, .5) + loll * .03 * alive + wounds * limp * .1;
    for (const s of spine) { turn(s, bow / 3, yawing / 3, tip / 3); s.updateWorldMatrix(false, true); }
    turn(neck, sniff * -.28 + Math.sin(clock * 37) * tremor + lookX * .4 - bow * .3 + clamp(x[NOD], -.9, .8) * .45, lookY * .22 + clamp(x[SHAKE], -.7, .7) * .3 + loll * .14 * roam * alive, clamp(x[SHAKE], -.8, .8) * .4 - tip * .3 + crack * limp * (.5 + .22 * Math.sin(h * 40)));
    neck.updateWorldMatrix(false, true);
    turn(head, sniff * (-.24 + .1 * Math.sin(clock * 24)) + lookX * .6 - bow * .34 + twice * run * .04 + clamp(x[NOD], -.9, .8) * .55, lookY * .26 + loll * .22 * roam * alive + sniff * Math.sin(h * 9) * .5 + Math.sin(clock * 47) * tremor, cant + crack * limp * .3 + clamp(x[SHAKE], -.8, .8) * .6 - tip * .4 + Math.sin(clock * .41) * .07 * alive);

    // ── Jaw: the clip opens and shuts it; breath and pain work it a little ─────
    jaw = follow(jaw, (.06 * breath + Math.abs(x[NOD]) * .4 + wounds * .25) * alive, 22, dt);
    if (jawDown) { head.updateWorldMatrix(false, true); turn(jawDown, jaw * .6, 0, 0); turn(jawUp, -jaw * .22, 0, 0); }
    // ── Hands on somebody: laid where that body really is, elbows out and down ──
    if (detail && input.grips) for (let i = 0; i < 2; i++) {
      const g = input.grips[i]; if (g.weight <= .004) continue;
      hint.set(i ? -.75 : .75, -.6, .25).applyQuaternion(rootQ);
      worldQ(arms[i].c, handQ); rig.reach(arms[i], out.set(g.x, g.y, g.z), hint, g.weight); 
      if (palms[i]) handQ.slerp(gripQ.copy(facing(restQ, g.finger, g.thumb)).multiply(palms[i]), g.weight);
      rig.level(arms[i], handQ);
    }
    if (!detail || input.crawling) return;

    // ── Feet back where the clip had them, knees taking the difference ────────
    hint.set(0, 0, -1).applyQuaternion(rootQ);
    for (let i = 0; i < 2; i++) {
      const give = clamp(x[i ? LEG_L : LEG_R], 0, .5);                     // a leg shot out from under it slides back
      out.set(0, 0, give * .5).applyQuaternion(rootQ).multiplyScalar(size).add(footAt[i]);
      reach(legs[i], out, hint, 1);
      rig.level(legs[i], footQ[i]);
    }

    // ── Stumbling, one hand catches the ground ────────────────────────────────
    if (fall > .01) for (let i = 0; i < 2; i++) {
      const mine = i ? -1 : 1; if (mine !== stumbleSide) continue;
      bodyPoint(T, mine * .34, .1, .55); axis.copy(T);
      hint.set(mine * .8, -.55, .5).applyQuaternion(rootQ);
      footAt[i].copy(axis); reach(arms[i], footAt[i], hint, fall);
    }
  }

  function act(name: Habit) { cue(name); habit = name; habitTime = 0; }
  /** For the lab: start a move now. */
  function perform(name: string) { if (name === "stumble") stumble = STUMBLE_SECONDS; else if (name in HABITS) act(name as Habit); }
  function reset() {
    stumble = 0; habit = null; habitIn = 1 + Math.random() * 5;
    clear(); lean = bank = lookY = lookX = jaw = 0;
  }
  /** Death keeps only the knock: springs on the spine and head while the clip falls. */
  function dying(dt: number, amount: number) {
    if (!whole || amount <= 0) return;
    springs(dt);
    rig.begin();
    for (const s of spine) { turn(s, clamp(x[BEND], -.9, .8) * amount / 3, clamp(x[TWIST], -1, 1) * amount / 3, clamp(x[SIDE], -.6, .6) * amount / 3); s.updateWorldMatrix(false, true); }
    turn(neck, clamp(x[NOD], -.9, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5); neck.updateWorldMatrix(false, true);
    turn(head, clamp(x[NOD], -.9, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5);
  }
  return { cue, update, dying, perform, hurt, reset, save, restore, whole, _diag: () => ({ springs: Array.from(x, n => +n.toFixed(3)) }) };
}
