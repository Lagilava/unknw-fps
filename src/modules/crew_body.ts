// The clones' bodies on top of the player's clips: how the six workers stand, look, shoot, take a hit and pass the time.
//
// Same method as zombie_body.ts (joints and axes: body_rig.ts). Each frame goes: restore() -> mixer -> save() ->
// update() for the body -> the weapon fit puts the gun in the right hand -> hands() for a left hand that is doing
// something else (reloading, pointing, wiping a brow). While `free` is true the weapon fit must leave that hand alone.
import { clamp, createBodyRig, createSprings, ease, follow } from "./body_rig";
import { createFace } from "./face";

type V3 = [number, number, number];
export const RELOAD_SECONDS = 1.7;
const SPOT_SECONDS = 1.05;
const ORDER_SECONDS = 1.35;                             // CALLS.call: an order has to be read from 20 m with the sound off
const FACE_METRES = 22;
const KNEEL_DROP = .5;                                  // share of the hips' height lost on one knee

/** What they do with a free hand when nothing is happening: left-hand keys over 0..1, a nod, a turn and a lean. */
interface Habit { seconds: number; hand?: V3[]; nod?: number; turn?: number; tilt?: number; rub?: number; roll?: number }
const HABITS: Record<string, Habit> = {
  brow:    { seconds: 2.2, hand: [[-.3, 1.3, .3], [-.1, 1.6, .22], [.09, 1.61, .2], [-.3, 1.2, .26]], nod: .16, tilt: .12 },
  radio:   { seconds: 3.4, hand: [[-.24, 1.3, .2], [-.13, 1.42, .16], [-.13, 1.43, .16], [-.24, 1.2, .2]], nod: .2, turn: .42, tilt: .24 },
  neck:    { seconds: 2.6, hand: [[-.36, 1.4, .06], [-.13, 1.53, -.1], [-.12, 1.5, -.1], [-.34, 1.2, .14]], nod: .24, tilt: -.2, rub: .03 },
  watch:   { seconds: 2.4, hand: [[-.3, 1.2, .3], [-.08, 1.34, .3], [-.08, 1.35, .3], [-.3, 1.15, .26]], nod: .5, turn: .16 },
  chin:    { seconds: 2.8, hand: [[-.26, 1.3, .24], [-.04, 1.48, .17], [-.04, 1.48, .17], [-.26, 1.2, .24]], nod: .06, turn: -.3, rub: .016 },
  stretch: { seconds: 2.4, nod: -.34, roll: .3 },
  scan:    { seconds: 3.6, turn: .95 },
  dust:    { seconds: 1.9, hand: [[-.26, 1.1, .2], [-.16, .92, .24], [-.18, .74, .24], [-.26, 1, .2]], nod: .56, turn: .1, rub: .06 },
};
const HABIT_NAMES = Object.keys(HABITS);
/** What each trade is most likely to do. Everyone does the rest now and then. */
const TRADE: Record<string, string[]> = {
  rigger: ["scan", "stretch"], groundworker: ["brow", "dust"], welder: ["neck", "brow"],
  sprayer: ["dust", "stretch"], foreman: ["radio", "watch"], carpenter: ["chin", "dust"],
};

export interface CrewInput {
  distance: number; bearing: number; targetHeight: number;
  aggroed: boolean; sees: boolean;
  /** Metres a second in its own frame, right and forward, and how fast it is turning. */
  right: number; forward: number; turn: number;
  /** One knee down to shoot. */
  /** Shooting without looking: the barrel climbs over everybody's head. */
  wild?: boolean;
  /** Crouched where he stands: his foreman just went down. */
  cowers?: boolean;
  /** Running for it: the gun comes along, nothing more. */
  bolts?: boolean;
  kneel: boolean; airborne: boolean; stride: number; wounds: number;
}

export function createCrewBody(THREE: any, root: any, model: any, trade = "") {
  const rig = createBodyRig(THREE, root, model), { bone, limb, rootQ, worldQ, turn, bodyPoint, reach } = rig;
  const hips = bone("Hips"), spine = [bone("Spine"), bone("Spine1"), bone("Spine2")].filter(Boolean), neck = bone("Neck"), head = bone("Head");
  const legs = [limb("RightUpLeg", "RightLeg", "RightFoot"), limb("LeftUpLeg", "LeftLeg", "LeftFoot")];
  const right = limb("RightArm", "RightForeArm", "RightHand"), left = limb("LeftArm", "LeftForeArm", "LeftHand");
  const whole = !!(hips && spine.length === 3 && neck && head && legs[0] && legs[1] && right && left);
  const shoulder = bone("LeftShoulder");
  const { save, restore } = rig.keeper([hips, ...spine, neck, head, shoulder, ...[...legs, right, left].flatMap(l => l ? [l.a, l.b, l.c] : [])].filter(Boolean), hips);
  const A = new THREE.Vector3(), out = new THREE.Vector3(), T = new THREE.Vector3(), hint = new THREE.Vector3(), seat = new THREE.Vector3();
  const footAt = [new THREE.Vector3(), new THREE.Vector3()], footQ = [new THREE.Quaternion(), new THREE.Quaternion()], tilt = new THREE.Quaternion(), toe = new THREE.Vector3();
  const inverse = new THREE.Matrix4(), face = createFace(model);
  let size = 1, tall = 1;                                // tall: this worker against the 1.65 m body the numbers are for

  const [HX, HY, HZ, TILT, ROLL, BEND, SIDE, TWIST, NOD, SHAKE, LEG_R, LEG_L, KICK] = Array.from({ length: 13 }, (_, i) => i);
  const { x, v, step: springs, clear } = createSprings([1.9, 2, 1.9, 2, 2, 2.1, 2.1, 2.1, 2.9, 2.9, 2.2, 2.2, 5.5], [.75, .75, .75, .68, .68, .6, .6, .58, .5, .5, .85, .85, .62]);

  let clock = Math.random() * 50, kneel = 0, lean = 0, bank = 0, lookY = 0, lookX = 0, ready = 0, cover = 0;
  let lastForward = 0, lastRight = 0, pushF = 0, pushR = 0;
  /** Moves worth hearing. The game empties this list and plays them (`playBodyCue`). */
  const cues: string[] = root.userData.cues ||= [];
  const cue = (name: string) => { if (cues.length < 8) cues.push(name); };
  let wasAggroed = false, spot = 0, spotLasts = SPOT_SECONDS, pointAt: number | null = null, cower = 0, habit: Habit | null = null, habitTime = 0, habitIn = 1 + Math.random() * 4, side = 1;
  let reload = -1, high = 0, handWeight = 0, stagger = 0;
  const stoop = (Math.random() - .3) * .1, cant = (Math.random() - .5) * .1, swagger = .5 + Math.random() * .8;

  /** (hx, hz): the way the bullet travels in the body's frame. (atX, atY): where it went in, metres right and up. */
  function hurt(hx: number, hz: number, power: number, atX: number, atY: number) {
    const leg = atY < .8, high = atY > 1.45;
    face.hurt(power); power *= 1.7; stagger = Math.max(stagger, power > 1.9 || leg ? .75 : .3); cover = Math.min(1, cover + .5); habit = null;
    v[HX] += hx * power * 1.8; v[HZ] += hz * power * 2.2;
    if (leg) { v[HY] -= power * 1.8; v[atX >= 0 ? LEG_R : LEG_L] += 8 * power; v[TILT] += 3 * power; v[ROLL] -= Math.sign(atX || 1) * 2.4 * power; return; }
    v[BEND] += hz * power * (high ? 5 : -7.5);           // hit in the body he folds over it; in the head it goes back
    v[SIDE] -= hx * power * 4.5; v[TWIST] += (hz * atX * 38 + hx * 3.4) * power;
    v[NOD] += hz * power * (high ? 15 : -5); v[SHAKE] -= hx * power * (high ? 11 : -3);
    v[HY] -= power * 1; v[TILT] += hz * power * -1.2;
  }
  /** One round out of the barrel. */
  function shot() { v[KICK] += 3.4; v[BEND] -= 1; v[HZ] -= .5; v[TWIST] -= .8; v[NOD] -= .7; }
  /** Shouts to the others and shows them where to go. */
  /** `way`: where the arm points, as a bearing from the way he faces (left is positive); without it, at the player.
   *  To one side it goes well out to that side: an arm that comes towards you cannot be seen from a distance. */
  function call(name: string, way: number | null = null) {
    spot = spotLasts = way === null ? SPOT_SECONDS : ORDER_SECONDS;
    pointAt = way === null || Math.abs(way) < .35 ? way : Math.sign(way) * clamp(Math.abs(way), 1.05, 1.6);
    habit = null; reload = -1; cue(name); v[HY] -= 1.6; v[NOD] -= 3.4;
  }
  /** Off to one side at once: `right` is 1 or -1 in his own frame. First he drops onto his legs, then he is gone. */
  function spring(right: number) { habit = null; spot = 0; v[HY] -= 2.6; v[ROLL] -= right * 4.2; v[SIDE] -= right * 3.4; v[NOD] += 2; v[LEG_R] += 3; v[LEG_L] += 3; }
  function startReload() { if (reload < 0) { reload = 0; habit = null; } }
  function act(name: string) { cue(name); habit = HABITS[name] || null; habitTime = 0; side = Math.random() < .5 ? 1 : -1; }

  function update(dt: number, input: CrewInput, stepPhase: number) {
    if (!whole) return;
    clock += dt; springs(dt);
    size = rig.begin();
    stagger = Math.max(0, stagger - dt); cover = Math.max(0, cover - dt * .55);
    const speed = Math.hypot(input.right, input.forward);
    const pf = (input.forward - lastForward) / Math.max(dt, .001), pr = (input.right - lastRight) / Math.max(dt, .001);
    pushF = follow(pushF, clamp(pf, -20, 20), 9, dt); pushR = follow(pushR, clamp(pr, -20, 20), 9, dt);
    lastForward = input.forward; lastRight = input.right;

    // ── What is on his mind ──────────────────────────────────────────────────
    if (input.aggroed && !wasAggroed) { spot = spotLasts = SPOT_SECONDS; pointAt = null; habit = null; cue("spot"); v[HY] -= 1.4; v[NOD] -= 3; }
    wasAggroed = input.aggroed;
    spot = Math.max(0, spot - dt);
    if (reload >= 0 && (reload += dt / RELOAD_SECONDS) >= 1) reload = -1;
    if (habit) { habitTime += dt; if (habitTime > habit.seconds || input.aggroed) { habit = null; habitIn = 2.5 + Math.random() * 5; } }
    else if (!input.aggroed && speed < 1.6 && (habitIn -= dt) <= 0) {
      const own = TRADE[trade];
      act(own && Math.random() < .55 ? own[Math.floor(Math.random() * own.length)] : HABIT_NAMES[Math.floor(Math.random() * HABIT_NAMES.length)]);
    }
    const h = habit ? habitTime / habit.seconds : 0, held = habit ? ease(h / .2) * (1 - ease((h - .8) / .2)) : 0;
    const calling = spot > 0 ? ease((spotLasts - spot) / .2) * ease(spot / .25) : 0;
    const order = pointAt === null ? 0 : calling;
    const swap = reload >= 0 ? ease(reload / .15) * (1 - ease((reload - .85) / .15)) : 0;

    // ── Stance ───────────────────────────────────────────────────────────────
    const down = input.kneel && speed < .9 && !input.airborne && stagger < .4;
    cower = follow(cower, input.cowers ? 1 : 0, input.cowers ? 13 : 5, dt);
    kneel = follow(kneel, down ? 1 : 0, down ? 10 : 7, dt);
    if (kneel < .002) kneel = 0;
    lean = follow(lean, clamp(pushF * .018 + input.forward * .018, -.2, .22), 8, dt);
    bank = follow(bank, clamp(-pushR * .02 - input.right * .02 + input.turn * .05 * Math.min(1, speed / 3), -.32, .32), 8, dt);
    const seen = input.aggroed && !input.bolts ? 1 : 0;
    lookY = follow(lookY, seen * clamp(input.bearing, -1.15, 1.15), 9, dt);
    lookX = follow(lookX, seen * clamp((1.5 - input.targetHeight) / Math.max(1, input.distance), -.3, .3), 7, dt);
    // Gun down by the hip until there is somebody to point it at, and out of the way when he runs.
    high = follow(high, input.wild ? 1 : 0, input.wild ? 12 : 5, dt);
    if (high > .3) { v[SIDE] += Math.sin(clock * 23) * 22 * dt * high; v[TWIST] += Math.sin(clock * 9) * 9 * dt * high; }
    ready = follow(ready, seen ? 1 - calling * .85 : 0, 9, dt);

    const detail = input.distance < 34;
    if (detail) for (let i = 0; i < 2; i++) { footAt[i].setFromMatrixPosition(legs[i].c.matrixWorld); worldQ(legs[i].c, footQ[i]); }
    A.setFromMatrixPosition(hips.matrixWorld);
    const hipHeight = root.worldToLocal(out.copy(A)).y;
    tall = hipHeight > .5 && !input.airborne ? follow(tall, hipHeight / .93, 4, dt) : tall;

    // ── Hips ─────────────────────────────────────────────────────────────────
    const breath = Math.sin(clock * (input.aggroed ? 2.6 : 1.7)), shift = Math.sin(clock * .41) * (speed < .2 ? 1 : 0) * (1 - kneel);
    const duck = cover * .09 * seen + high * .07 + cower * .16 + Math.max(0, Math.abs(bank) - .1) * .4;
    const dip = kneel * KNEEL_DROP * hipHeight + duck + swap * .03 - x[HY] + input.wounds * .04;
    if (detail) {
      inverse.copy(hips.parent.matrixWorld).invert();
      out.set(x[HX] - bank * .2 + shift * .035, -clamp(dip, -.05, .58), -(x[HZ] + lean * .1 - kneel * .06)).applyQuaternion(rootQ).multiplyScalar(size).add(A);
      hips.position.copy(out.applyMatrix4(inverse));
    }
    turn(hips, lean * .35 + clamp(x[TILT], -.4, .5) + kneel * .06, lookY * .15 - kneel * .3, bank * .45 + clamp(x[ROLL], -.4, .4) - shift * .04);
    hips.updateWorldMatrix(false, true);

    // ── Spine, neck and head ─────────────────────────────────────────────────
    const run = input.stride, foot = Math.sin(stepPhase);
    const bow = lean * .8 + stoop + cover * .2 * seen + breath * .014 + kneel * .1 + cower * .42 + swap * .14 + input.wounds * .14 + clamp(x[BEND], -.7, .8) + (habit?.nod || 0) * held * .3 - calling * .1 - high * .16;
    const toArm = calling * clamp(pointAt ?? 0, -1.6, 1.6) * (pointAt! < 0 ? .7 : .45);   // the shoulders go with the arm
    const yawing = lookY * .35 + kneel * .3 + clamp(x[TWIST], -.8, .8) + (habit?.turn || 0) * held * .35 * side - foot * run * .05 * swagger + (calling - order) * .3 + toArm;
    const tip = bank * .5 + clamp(x[SIDE], -.5, .5) + (habit?.roll || 0) * held * Math.sin(h * 9) * .5 + shift * .05 + foot * run * .03 * swagger;
    for (const s of spine) { turn(s, bow / 3, yawing / 3, tip / 3); s.updateWorldMatrix(false, true); }
    const roam = input.aggroed ? 0 : 1, wander = (Math.sin(clock * .37) * .6 + Math.sin(clock * .61 + 2) * .4) * roam * (1 - held);
    // Calling out, he throws his head back round to the others and then looks where he is pointing.
    const shout = calling * (spot > spotLasts * .5 ? 1 : 0) * .7;
    const nod = lookX + (habit?.nod || 0) * held - bow * .55 + clamp(x[NOD], -.8, .8) + swap * .3 * (reload < .6 ? 1 : .2);
    const swivel = lookY * .5 + wander * .55 + (habit?.turn || 0) * held * .65 * side * (habit === HABITS.scan ? Math.sin(h * Math.PI * 2) : 1) - yawing * .45 + shout;
    const roll = cant + (habit?.tilt || 0) * held - tip * .6 + clamp(x[SHAKE], -.7, .7) - kneel * .1 * seen;
    turn(neck, nod * .45, swivel * .45, roll * .45); neck.updateWorldMatrix(false, true);
    turn(head, nod * .55, swivel * .55, roll * .55); head.updateWorldMatrix(false, true);

    // ── Feet: where the clip had them, or one knee on the ground ─────────────
    if (detail && !input.airborne) for (let i = 0; i < 2; i++) {
      const rear = i === 0, give = clamp(x[i ? LEG_L : LEG_R], 0, .5);
      out.set(0, 0, give * .4).applyQuaternion(rootQ).multiplyScalar(size).add(footAt[i]);
      hint.set(0, 0, -1);
      if (kneel > 0) {
        bodyPoint(T, rear ? .17 : -.15, (rear ? .15 : .095) * tall, rear ? -.4 * tall : .3 * tall);
        out.lerp(T, kneel); out.y += Math.sin(Math.PI * kneel) * .05;
        if (rear) hint.set(.12 * kneel, -.9 * kneel, -1);
      }
      reach(legs[i], out, hint.applyQuaternion(rootQ).normalize(), 1);
      if (kneel > 0 && rear) { toe.set(1, 0, 0).applyQuaternion(rootQ); tilt.setFromAxisAngle(toe, -1 * kneel); footQ[i].premultiply(tilt); }
      rig.level(legs[i], footQ[i]);
    }

    // ── The right arm: gun low when idle, up when it matters ─────────────────
    const low = (1 - ready) * (1 - .3 * held);
    if (low > .01 || x[KICK]) turn(right.a, low * (.42 + order * .45) - clamp(x[KICK], -.2, .5) * .25, 0, 0);
    right.a.updateWorldMatrix(false, true);
    handWeight = Math.max(habit?.hand ? held : 0, calling, swap);

    // ── Face: only near enough to read, and the eyes get there before the head does ──
    if (input.distance > FACE_METRES) face.rest();
    else face.update(dt, { aim: ready * (input.sees ? .8 : .45) * (1 - swap), strain: clamp(x[KICK] * 1.6, 0, 1), wounds: input.wounds, breath: input.wounds * .6,
      lookLeft: seen * (input.bearing - lookY), lookDown: seen * -lookX * .3 + swap * .3 });
  }

  /** After the gun is in his hand. `magazine` is the gun's own clip: it goes with the hand that changes it. */
  function hands(gun: any, magazine: any) {
    const home = magazine?.userData.crewHome || (magazine && (magazine.userData.crewHome = magazine.position.clone()));
    if (magazine) { magazine.position.copy(home); magazine.visible = true; }
    if (!whole || handWeight < .01) return;
    let bentOut = -.5, wrist = 0;
    if (reload >= 0) {
      // Hand to the magazine, pull it, down to the pouch, a new one up into the well, and a slap on the bolt.
      gun.updateWorldMatrix(true, true);
      const well = magazine ? T.setFromMatrixPosition(magazine.matrixWorld) : T.setFromMatrixPosition(gun.matrixWorld);
      root.worldToLocal(seat.copy(well)); seat.z *= -1; seat.y -= .07;
      const u = reload, away = ease((u - .2) / .16) * (1 - ease((u - .48) / .17));
      out.copy(seat); A.set(-.2 * tall, .86 * tall - kneel * .42, .1);
      out.lerp(A, away); out.y -= Math.sin(Math.PI * clamp((u - .44) / .2, 0, 1)) * .05;
      const bolt = ease((u - .7) / .08) * (1 - ease((u - .84) / .08));
      out.y += bolt * .15; out.z -= bolt * .1; wrist = .3 * away;
    } else if (spot > 0) {
      const beat = Math.sin((spotLasts - spot) * 15) * .05, yawTo = pointAt ?? lookY;
      if (pointAt !== null) {
        // Straight up over his head, then the whole arm thrown out that way, and once more.
        const t = spotLasts - spot, thrown = ease((t - .24) / .2) - .3 * ease((t - .62) / .14) * (1 - ease((t - .76) / .14));
        out.set(-.16 - Math.sin(yawTo) * .72 * thrown, (2.08 - .56 * thrown) * tall, .08 + Math.cos(yawTo) * .66 * thrown);
      } else out.set(-.12 - Math.sin(yawTo) * .5, (1.56 + beat) * tall, Math.cos(yawTo) * .62 + .05);   // that way, there
      bentOut = -.3;
    } else if (habit?.hand) {
      const f = clamp(habitTime / habit.seconds, 0, 1) * 3, k = Math.min(2, Math.floor(f)), a = habit.hand[k], b = habit.hand[k + 1], t = ease(f - k), rub = (habit.rub || 0) * Math.sin(clock * 13);
      out.set(a[0] + (b[0] - a[0]) * t + rub, (a[1] + (b[1] - a[1]) * t) * tall - kneel * .4 + rub * .6, a[2] + (b[2] - a[2]) * t);
      bentOut = -.75;
    }
    bodyPoint(T, out.x, out.y, out.z);
    hint.set(bentOut, -.8, .25).applyQuaternion(rootQ);
    left.a.updateWorldMatrix(true, true);
    reach(left, T, hint, ease(handWeight * 1.05));
    if (wrist) { turn(left.c, wrist * handWeight, 0, 0); left.c.updateWorldMatrix(false, true); }
    if (reload >= 0 && magazine) {
      // Carried from the pull until it is seated; the old one is let go at the pouch and a new one comes back.
      if (reload > .2 && reload < .65) {
        T.setFromMatrixPosition(left.c.matrixWorld); bodyPoint(out, seat.x, seat.y, seat.z); T.sub(out);
        A.setFromMatrixPosition(magazine.matrixWorld).add(T);
        magazine.position.copy(magazine.parent.worldToLocal(A));
      }
      magazine.visible = !(reload > .38 && reload < .46);
    }
  }

  /** Death keeps only the knock: springs on the spine and head while the clip falls. */
  function dying(dt: number, amount: number) {
    face.update(dt, { dead: true });
    if (!whole || amount <= 0) return;
    springs(dt); rig.begin();
    for (const s of spine) { turn(s, clamp(x[BEND], -.8, .9) * amount / 3, clamp(x[TWIST], -1, 1) * amount / 3, clamp(x[SIDE], -.6, .6) * amount / 3); s.updateWorldMatrix(false, true); }
    turn(neck, clamp(x[NOD], -.8, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5); neck.updateWorldMatrix(false, true);
    turn(head, clamp(x[NOD], -.8, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5);
  }
  /** `entering`: up off one knee as the wave begins. */
  function reset(entering = false) {
    clear(); face.reset(); kneel = entering ? 1 : 0; lean = bank = lookY = lookX = ready = cover = spot = stagger = cower = handWeight = pushF = pushR = lastForward = lastRight = 0;
    wasAggroed = false; habit = null; reload = -1; habitIn = 1 + Math.random() * 4;
  }
  return {
    save, restore, update, hands, hurt, shot, call, spring, startReload, act, dying, reset, whole, face, habits: HABIT_NAMES,
    /** The left hand is off the gun. */
    get free() { return handWeight > .01; },
    get reloading() { return reload >= 0; },
    /** Added to the gun's own pitch: down when he is only carrying it, up with every shot and through a reload. */
    get gunPitch() { return (1 - ready) * -.62 + high * (.24 + .05 * Math.sin(clock * 7)) + clamp(x[KICK], -.1, .5) * .3 + (reload >= 0 ? .24 * ease(reload / .15) * (1 - ease((reload - .85) / .15)) : 0); },
    get gunBank() { return reload >= 0 ? .5 * ease(reload / .15) * (1 - ease((reload - .7) / .2)) : 0; },
    _diag: () => ({ kneel, reload, spot, ready, handWeight, springs: Array.from(x, n => +n.toFixed(3)) }),
  };
}
