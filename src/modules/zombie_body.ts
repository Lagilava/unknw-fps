// The zombie's own body on top of its motion-capture clips: weight, aim, blows and pain.
//
// Clips give the gait. Everything that depends on the moment (where you are, which way the bullet went, when the
// blow lands) is solved here, after the mixer, in this order: remember where the feet are, move the hips, bend the
// spine and head, put the feet back with the leg joints, then reach with the arms. Because the feet are put back,
// the hips can drop, lunge or be knocked sideways and the legs take the load instead of sliding.
// The joint work itself, and the axes, are in body_rig.ts.
import { clamp, createBodyRig, createSprings, ease, follow } from "./body_rig";

type V3 = [number, number, number];
/** Hand path over one blow: cocked, half way, contact, follow-through. `reach` stands for the target. */
interface Blow { right: V3[]; left: V3[]; twist: number; dip: number; lunge: number; bite?: boolean; seconds: number }

const REACH = 99;                                        // replaced by the distance to the target
const mirror = (b: Blow): Blow => ({ ...b, twist: -b.twist, right: b.left.map(p => [-p[0], p[1], p[2]] as V3), left: b.right.map(p => [-p[0], p[1], p[2]] as V3) });
const hook: Blow = {
  right: [[.62, 1.72, -.16], [.66, 1.55, .4], [.02, 1.36, REACH], [-.5, .98, .3]],
  left: [[-.26, 1.2, .5], [-.36, 1.18, .36], [-.42, 1.08, .12], [-.44, .98, -.1]],
  twist: .75, dip: .1, lunge: .2, seconds: .62,
};
const rake: Blow = {
  right: [[.34, 1.9, -.12], [.32, 1.94, .42], [.12, 1.34, REACH], [.06, .7, .34]],
  left: [[-.34, 1.32, .3], [-.36, 1.28, .32], [-.4, 1.12, .2], [-.42, .98, .02]],
  twist: .45, dip: .17, lunge: .22, seconds: .62,
};
const slam: Blow = {
  right: [[.3, 1.94, -.1], [.26, 1.96, .4], [.15, 1.3, REACH], [.2, .62, .36]],
  left: [[-.3, 1.94, -.1], [-.26, 1.96, .4], [-.15, 1.3, REACH], [-.2, .62, .36]],
  twist: .06, dip: .24, lunge: .24, seconds: .68,
};
const grab: Blow = {
  right: [[.52, 1.3, .12], [.46, 1.42, .44], [.2, 1.46, REACH], [.2, 1.4, .4]],
  left: [[-.52, 1.3, .12], [-.46, 1.42, .44], [-.2, 1.46, REACH], [-.2, 1.4, .4]],
  twist: 0, dip: .07, lunge: .3, bite: true, seconds: .7,
};
/** Comes up from the hip into the belly. */
const gut: Blow = {
  right: [[.4, .82, -.3], [.44, .74, .3], [.06, 1.12, REACH], [-.1, 1.62, .5]],
  left: [[-.4, 1.34, .42], [-.42, 1.3, .34], [-.46, 1.1, .1], [-.46, .96, -.12]],
  twist: .68, dip: .26, lunge: .26, seconds: .64,
};
/** Across the body and out again with the back of the arm. */
const backhand: Blow = {
  right: [[-.4, 1.52, .3], [-.3, 1.56, .56], [.14, 1.42, REACH], [.78, 1.3, .3]],
  left: [[-.5, 1.12, .1], [-.5, 1.1, 0], [-.46, 1.04, -.16], [-.44, .98, -.2]],
  twist: -.8, dip: .08, lunge: .18, seconds: .62,
};
/** Both arms flung wide and shut on the head between them. */
const clap: Blow = {
  right: [[.86, 1.56, -.12], [.8, 1.6, .42], [.1, 1.5, REACH], [.14, 1.12, .44]],
  left: [[-.86, 1.56, -.12], [-.8, 1.6, .42], [-.1, 1.5, REACH], [-.14, 1.12, .44]],
  twist: 0, dip: .1, lunge: .26, bite: true, seconds: .68,
};
const BLOWS: Blow[] = [hook, mirror(hook), rake, mirror(rake), slam, grab, gut, mirror(gut), backhand, mirror(backhand), clap];
/** Names for the lab and the review hook. */
export const BLOW_NAMES = ["hook", "hookLeft", "rake", "rakeLeft", "slam", "grab", "gut", "gutLeft", "backhand", "backhandLeft", "clap"];
/** How each one carries its arms when it runs: [right, left] hand, and how much of the clip's own swing is replaced. */
const CARRY: { hands: [V3, V3]; weight: number }[] = [
  { hands: [[.3, 1, .2], [-.3, 1, .2]], weight: 0 },                     // as captured
  { hands: [[.2, 1.34, .62], [-.24, 1.22, .56]], weight: .8 },            // both reaching for you
  { hands: [[.26, 1.42, .6], [-.36, .72, -.06]], weight: .85 },           // one reaching, one dead at its side
  { hands: [[.52, .98, -.42], [-.5, 1.04, -.38]], weight: .8 },           // arms trailing behind, face first
  { hands: [[-.02, 1.12, .3], [-.4, 1.16, .5]], weight: .82 },            // holding its own ribs
];
/** Things it does when nobody is near: seconds each. */
const HABITS = { sniff: 1.7, shudder: .9, claw: 2.1, crack: 1.2 } as const;
type Habit = keyof typeof HABITS;
const HABIT_NAMES = Object.keys(HABITS) as Habit[];
const LEAP_SECONDS = .52, STUMBLE_SECONDS = 1;
/** Seconds from the start of a blow to contact: the game's melee wind-up. */
export const CONTACT = .14;

export interface BodyInput {
  /** Metres to the target and which way it is, in the body's frame. */
  distance: number; bearing: number; targetHeight: number;
  hunting: boolean; speed: number; accel: number; turn: number;
  /** Seconds until it can hit again. */
  cooldown: number;
  /** 0..1, how much the gait is a run, and its phase in radians. */
  stride: number;
  crawling: boolean; busy: boolean;
  /** 0..1, how close to dying it is. */
  wounds?: number;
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
  const inverse = new THREE.Matrix4();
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
  let next = 0, blow: Blow | null = null, blowTime = 0, cock = 0, armWeight = 0, detail = 1;
  let lean = 0, bank = 0, lookY = 0, lookX = 0, jaw = 0, jawGoal = 0, clock = Math.random() * 50;
  let leap = 0, leapWait = 1.5 + Math.random() * 3, stumble = 0, stumbleSide = 1, atHand = 60;
  let habit: Habit | null = null, habitTime = 0, habitIn = 1 + Math.random() * 5, habitSide = 1, carry = 0;
  const style = CARRY[Math.floor(Math.random() * CARRY.length)];
  const hand = [new THREE.Vector3(), new THREE.Vector3()], handFrom = [new THREE.Vector3(), new THREE.Vector3()], out = new THREE.Vector3(), hint = new THREE.Vector3();
  const limp = Math.random() < .5 ? 1 : -1, limpiness = .4 + Math.random() * .7, stoop = Math.random() * .1, cant = (Math.random() - .5) * .2;

  function strike(which = next) {
    if (!blow) hand.forEach((h, i) => handFrom[i].copy(h));
    next = which;
    blow = BLOWS[next]; blowTime = 0; cue("swing");
    v[NOD] -= 2; v[HY] -= .5;
  }
  function chooseNext() { let n = Math.floor(Math.random() * BLOWS.length); if (n === next) n = (n + 1) % BLOWS.length; next = n; }
  const nameToBlow = (name: string) => BLOW_NAMES.indexOf(name);

  /** Hand `i` (0 right) at blow phase `u`: 0 cocked, 1 contact, 2 end of the follow-through. */
  function pathPoint(b: Blow, i: number, u: number, far: number, to: any) {
    const p = i ? b.left : b.right, f = clamp(u, 0, 2) * 1.5;               // 3 spans over 0..2
    const k = Math.min(2, Math.floor(f)), t = f - k;
    const at = (n: number, c: number) => { const w = p[clamp(n, 0, 3)][c]; return w === REACH ? far : w; };
    // Catmull-Rom, so the hand carries its speed through every key.
    const get = (c: number) => { const a = at(k - 1, c), b0 = at(k, c), c0 = at(k + 1, c), d = at(k + 2, c);
      return b0 + .5 * t * (c0 - a + t * (2 * a - 5 * b0 + 4 * c0 - d + t * (3 * (b0 - c0) + d - a))); };
    return to.set(get(0), get(1), get(2));
  }

  function update(dt: number, input: BodyInput, stepPhase: number) {
    if (!whole) return;
    clock += dt;
    springs(dt);
    const near = !input.crawling && !input.busy;

    // ── Timing of the blow ───────────────────────────────────────────────────
    let phase = -1;
    if (blow) {
      blowTime += dt;
      phase = blowTime < CONTACT ? (blowTime / CONTACT) ** 1.5 : 1 + ease((blowTime - CONTACT) / .2);
      if (blowTime > blow.seconds) { blow = null; chooseNext(); }
    }
    // It winds up before the game says "hit": on the run-in, and between blows.
    const wants = near && !blow && input.hunting && input.distance < 2.9 && Math.abs(input.bearing) < 1.1 ? ease((.42 - input.cooldown) / .34) * ease((2.9 - input.distance) / 1.1) : 0;
    cock = follow(cock, wants, wants > cock ? 11 : 7, dt);
    const plan = blow || BLOWS[next];
    const hitting = blow ? ease(blowTime / .05) * (1 - ease((blowTime - .36) / (blow.seconds - .36))) : 0;
    armWeight = near ? Math.max(cock * .92, hitting) : follow(armWeight, 0, 14, dt);
    const drive = blow ? Math.sin(Math.PI * clamp(blowTime / .42, 0, 1)) ** .8 : 0;     // 0 → 1 at contact → 0
    const twist = blow ? (phase < 1 ? -1 + 2 * phase : 1) * hitting : -cock;

    // ── Leap, stumble, habits ────────────────────────────────────────────────
    atHand = input.distance;
    leapWait -= dt; leap = Math.max(0, leap - dt * (blow ? 3 : 1)); stumble = Math.max(0, stumble - dt);
    if (near && input.hunting && leapWait <= 0 && !stumble && !blow && input.speed > 2.8 && input.distance > 2.3 && input.distance < 4.6 && Math.abs(input.bearing) < .35) {
      leapWait = 4 + Math.random() * 5;
      if (Math.random() < .6) { leap = LEAP_SECONDS; cue("leap"); }
    }
    const jump = leap > 0 ? 1 - leap / LEAP_SECONDS : -1, air = jump >= 0 ? Math.sin(Math.PI * jump) : 0, open = jump >= 0 ? ease(jump / .3) * (1 - ease((jump - .7) / .3)) : 0;
    const fall = stumble > 0 ? ease((STUMBLE_SECONDS - stumble) / .18) * ease(stumble / .55) : 0;
    const settled = near && input.speed < .3 && !blow && cock < .05 && input.distance > 4;
    if (habit) { habitTime += dt; if (habitTime > HABITS[habit] || !settled) { habit = null; habitIn = 3 + Math.random() * 6; } }
    else if (settled && (habitIn -= dt) <= 0) act(HABIT_NAMES[Math.floor(Math.random() * HABIT_NAMES.length)]);
    const h = habit ? habitTime / HABITS[habit] : 0, held = habit ? ease(h / .2) * (1 - ease((h - .78) / .22)) : 0;
    const sniff = habit === "sniff" ? held : 0, shake = habit === "shudder" ? held : 0, claw = habit === "claw" ? held : 0, crack = habit === "crack" ? held : 0;
    const wounds = clamp(input.wounds || 0, 0, 1) * (input.busy ? 0 : 1), tremor = shake * .16 + wounds * .025;

    // ── Body targets ─────────────────────────────────────────────────────────
    lean = follow(lean, clamp(input.accel * .035 + input.speed * .02, -.22, .2), 7, dt);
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
    const dip = plan.dip * drive + cock * .07 + drag - x[HY] + Math.abs(bank) * .1 + fall * .3 + wounds * .05 - air * .34;
    const hipX = x[HX] - bank * .16 - Math.sin(twist) * plan.twist * .08;
    const hipZ = fall * .12 + x[HZ] + plan.lunge * drive - cock * .11 + lean * .12;
    if (detail && !input.crawling) {
      inverse.copy(hips.parent.matrixWorld).invert();
      A.setFromMatrixPosition(hips.matrixWorld);
      out.set(hipX, -clamp(dip, -.36, .46), -hipZ).applyQuaternion(rootQ).multiplyScalar(size).add(A);
      hips.position.copy(out.applyMatrix4(inverse));
    }
    if (!input.crawling) turn(hips, lean * .5 + drive * .14 - cock * .05 + clamp(x[TILT], -.4, .5), twist * plan.twist * .38 + lookY * .12 + clamp(x[YAW], -.4, .4), bank * .5 + limp * drag * 1.2 + clamp(x[ROLL], -.4, .4));
    hips.updateWorldMatrix(false, true);

    // ── Spine, a third each, then neck and head: each joint adds a little ─────
    const bow = lean + stoop + run * .06 + drive * .42 - cock * .2 + breath * .012 * alive + clamp(x[BEND], -.8, .7) + fall * .75 + open * .34 + wounds * .16 - sniff * .12 + claw * .3;
    const yawing = twist * plan.twist * .8 + lookY * .4 - foot * run * .09 + clamp(x[TWIST], -.9, .9) + loll * .05 * roam * alive + Math.sin(clock * 41) * tremor + fall * stumbleSide * .3 + claw * Math.sin(clock * 9) * .1;
    const tip = bank * .6 - limp * drag * 1.6 + clamp(x[SIDE], -.5, .5) + loll * .03 * alive + wounds * limp * .1;
    for (const s of spine) { turn(s, bow / 3, yawing / 3, tip / 3); s.updateWorldMatrix(false, true); }
    const bite = blow?.bite ? drive : 0;
    turn(neck, sniff * -.28 + claw * .2 + Math.sin(clock * 37) * tremor + lookX * .4 - bow * .3 + bite * .35 + clamp(x[NOD], -.9, .8) * .45, lookY * .22 - twist * plan.twist * .45 + clamp(x[SHAKE], -.7, .7) * .3 + loll * .14 * roam * alive, clamp(x[SHAKE], -.8, .8) * .4 - tip * .3 + crack * limp * (.5 + .22 * Math.sin(h * 40)));
    neck.updateWorldMatrix(false, true);
    turn(head, sniff * (-.24 + .1 * Math.sin(clock * 24)) + lookX * .6 - bow * .34 - bite * .2 + twice * run * .04 + clamp(x[NOD], -.9, .8) * .55, lookY * .26 - twist * plan.twist * .45 + loll * .22 * roam * alive + sniff * Math.sin(h * 9) * .5 + Math.sin(clock * 47) * tremor, cant + crack * limp * .3 + clamp(x[SHAKE], -.8, .8) * .6 - tip * .4 + Math.sin(clock * .41) * .07 * alive);

    // ── Jaw: slack, open before a blow, shut on it ────────────────────────────
    jawGoal = blow ? (blow.bite ? (blowTime < .12 ? .62 : blowTime < .3 ? 0 : .3) : .5 - .4 * ease((blowTime - .2) / .3)) : Math.max(cock * .5, .08 + .06 * breath + Math.abs(x[NOD]) * .4 + open * .6 + wounds * .25 + claw * .4);
    jaw = follow(jaw, jawGoal * alive, 22, dt);
    if (jawDown) { head.updateWorldMatrix(false, true); turn(jawDown, jaw * .6, 0, 0); turn(jawUp, -jaw * .22, 0, 0); }
    if (!detail || input.crawling) return;

    // ── Feet back where the clip had them, knees taking the difference ────────
    hint.set(0, 0, -1).applyQuaternion(rootQ);
    for (let i = 0; i < 2; i++) {
      const give = clamp(x[i ? LEG_L : LEG_R], 0, .5);                     // a leg shot out from under it slides back
      out.set(0, 0, give * .5).applyQuaternion(rootQ).multiplyScalar(size).add(footAt[i]);
      // In the air both knees come up and the feet trail; the lead foot reaches for the landing.
      if (air > 0) { bodyPoint(A, 0, 0, 0); bodyPoint(B, 0, air * (i === (limp > 0 ? 0 : 1) ? .5 : .4), air * (jump > .55 ? .22 : -.22)); out.add(B).sub(A); }
      reach(legs[i], out, hint, 1);
      rig.level(legs[i], footQ[i]);
    }

    // ── Hands ────────────────────────────────────────────────────────────────
    carry = follow(carry, near && !blow ? style.weight * ease((input.speed - 1.4) / 1.8) * (1 - cock) : 0, 6, dt);
    const spare = Math.max(carry, open, fall, claw);
    if (spare > .01 && armWeight < .99) {
      for (let i = 0; i < 2; i++) {
        const c = style.hands[i], mine = i ? -1 : 1, swingBy = Math.sin(stepPhase + i * Math.PI) * run;
        let weight = carry;
        out.set(c[0] + swingBy * .03, c[1] + Math.cos(stepPhase * 2 + i) * .05 * run, c[2] + swingBy * .1);
        // Leaping, both claws go for the throat. Stumbling, one hand catches the ground. Clawing, it tears at its own scalp.
        if (open > .01) { T.set(mine * .3, 1.4 + air * .3, .82); out.lerp(T, open); weight = Math.max(weight, open); }
        if (fall > .01) { const down = mine === stumbleSide; T.set(mine * (down ? .34 : .5), down ? .1 : 1, down ? .55 : -.1); out.lerp(T, fall); weight = Math.max(weight, down ? fall : fall * .7); }
        if (claw > .01 && mine === habitSide) { T.set(mine * (.17 + .03 * Math.sin(clock * 11)), 1.6 + .07 * Math.sin(clock * 13), .2); out.lerp(T, claw); weight = Math.max(weight, claw); }
        else if (claw > .01) weight *= 1 - claw;
        bodyPoint(T, out.x, out.y, out.z); axis.copy(T);
        hint.set(mine * .8, -.55, .5).applyQuaternion(rootQ);
        footAt[i].copy(axis);
        reach(arms[i], footAt[i], hint, weight * (1 - armWeight));
      }
    }
    if (armWeight < .01) { for (let i = 0; i < 2; i++) { C.setFromMatrixPosition(arms[i].c.matrixWorld); hand[i].copy(root.worldToLocal(C)); hand[i].z *= -1; } return; }
    const far = clamp(input.distance + .14, .8, 1.12);                      // past the hips' own lunge, or the hands meet its face
    for (let i = 0; i < 2; i++) {
      pathPoint(plan, i, blow ? phase : 0, far, out);
      if (!blow) out.y += Math.sin(clock * 17 + i) * .012 * cock;             // the held arm trembles
      if (blow && blowTime < .07) out.lerpVectors(handFrom[i], out, ease(blowTime / .07));
      out.y *= .985 - dip * .2;
      hand[i].copy(out);
      bodyPoint(T, out.x, out.y, out.z); axis.copy(T);
      hint.set(i ? -.8 : .8, -.55, .5).applyQuaternion(rootQ);
      footAt[i].copy(axis);
      reach(arms[i], footAt[i], hint, armWeight);
      // Claws lead: the wrist breaks back as it draws and whips through on contact.
      const wrist = blow ? (phase < 1 ? -.7 + 1.5 * phase : .8 - (phase - 1) * .5) : -.7;
      turn(arms[i].c, wrist * armWeight * .8, 0, 0);
    }
  }

  function act(name: Habit) { cue(name); habit = name; habitTime = 0; habitSide = Math.random() < .5 ? 1 : -1; }
  /** For the lab: start a move now. */
  function perform(name: string) { if (name === "leap") leap = LEAP_SECONDS; else if (name === "stumble") stumble = STUMBLE_SECONDS; else if (name in HABITS) act(name as Habit); }
  function reset() {
    leap = stumble = carry = 0; habit = null; habitIn = 1 + Math.random() * 5; leapWait = 1.5 + Math.random() * 3;
    clear(); blow = null; blowTime = cock = armWeight = lean = bank = lookY = lookX = jaw = 0; chooseNext();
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
  return { cue, update, dying, perform, strike, hurt, reset, save, restore, nameToBlow, whole, get blowing() { return !!blow; }, _diag: () => ({ next: BLOW_NAMES[next], cock, armWeight, springs: Array.from(x, n => +n.toFixed(3)) }) };
}
