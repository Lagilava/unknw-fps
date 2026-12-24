// How the three drones act. This module only decides angles; storm_warden.ts owns the body and puts them on it.
//
// Every joint is a CHANNEL. A pose is a list of channel targets, and an ability is a short score of poses
// (anticipate, strike, overshoot, settle). Channels never jump to their target: each is a real spring with its own
// weight, so the hips lead, the elbow drags behind the shoulder, the hand behind the elbow and the wings last.
// That lag is what makes a hard body look heavy; do not write angles past the springs.
//
// Signs: the front of the rig is +z and its left is +x. x turns: + bows forward, - leans back or raises an arm in
// front. `out` lifts an arm away from the body on either side. Wings: open - folds them behind, + brings them round
// the front; lift + raises the tips.

export type DroneKind = "warden" | "seraph" | "cherub";

const CHANNELS = [
  "px", "py", "pz", "bow", "turn", "bank",                       // whole body (pelvis)
  "spineX", "spineY", "spineZ", "chestX", "chestY", "chestZ",
  "headX", "headY", "headZ",
  "lArm", "lTwist", "lOut", "lElbow", "lHand", "lHandZ",         // claw arm (its left)
  "rArm", "rTwist", "rOut", "rElbow", "rHand",                   // cannon arm (its right)
  "wingOpen", "wingLift", "wingCurl", "fan",
] as const;
type Channel = typeof CHANNELS[number];
export type Pose = Record<Channel, number>;
type Part = Partial<Pose>;

// Springs, [cycles per second, damping]. Below 1 a joint swings past and comes back.
const WEIGHT: Record<string, [number, number]> = {
  body: [1.7, .78], spine: [2.5, .7], head: [3.1, .74], arm: [2.5, .66], elbow: [2.15, .54], hand: [1.95, .42], wing: [1.65, .46], fan: [1.9, .4],
};
const groupOf = (c: Channel) => c.startsWith("wing") ? "wing" : c === "fan" ? "fan" : c.startsWith("head") ? "head"
  : /Hand/.test(c) ? "hand" : /Elbow/.test(c) ? "elbow" : /^[lr][A-Z]/.test(c) ? "arm" : /^(spine|chest)/.test(c) ? "spine" : "body";
const GROUPS = Object.keys(WEIGHT);
const GROUP = CHANNELS.map(c => GROUPS.indexOf(groupOf(c)));

// ── Poses ────────────────────────────────────────────────────────────────────
// Warden: a siege engine. Square, slow, everything from the shoulders.
// Seraph: a duellist. Hands kept close to the chest, chin up, tall wings.
// Cherub: a puppet. Hung by the shoulders, head on one side, nothing quite in time.
const POSES: Record<DroneKind, Record<string, Part>> = {
  warden: {
    idle: { spineX: .05, chestX: -.03, headX: .06, lArm: -.12, lOut: .3, lElbow: -.62, lHand: -.3, rArm: .1, rOut: .24, rElbow: -.42, wingOpen: -.12, wingLift: -.04 },
    rush: { bow: .2, spineX: .14, chestX: .04, headX: -.3, lArm: .72, lOut: .5, lElbow: -.5, lHand: .25, rArm: .5, rOut: .3, rElbow: -1.05, wingOpen: -.62, wingLift: .2, wingCurl: .2, fan: -.7 },
    anchor: { spineX: -.04, headX: .1, lArm: -.5, lOut: .42, lElbow: -.95, lHand: -.2, rArm: .05, rOut: .36, rElbow: -1.1, wingOpen: .1, wingLift: .12, fan: .45 },
    recover: { spineX: .12, headX: .1, lArm: .05, lOut: .2, lElbow: -.35, lHand: .1, rArm: .12, rOut: .16, rElbow: -.2, wingOpen: -.3, wingLift: -.2 },
    draw: { py: .16, pz: -.12, bow: -.12, spineX: -.16, spineY: -.2, chestY: -.42, headX: .1, headY: .55, lArm: -1.45, lTwist: -.1, lOut: .12, lElbow: -.3, lHand: -.75,
      rArm: .85, rOut: .42, rElbow: -2.05, wingOpen: .3, wingLift: .42, wingCurl: .22, fan: 1.1 },
    thrust: { py: .06, pz: .34, bow: .2, spineX: .24, spineY: .24, chestY: .52, headX: -.16, headY: -.6, lArm: .7, lOut: .5, lElbow: -1.5, lHand: .3,
      rArm: -1.62, rTwist: .1, rOut: .02, rElbow: -.05, wingOpen: -.55, wingLift: .1, fan: .5 },
    recoil: { py: .12, pz: -.42, bow: -.26, spineX: -.2, spineY: -.06, chestY: .12, headX: .2, headY: -.1, lArm: .25, lOut: .8, lElbow: -.7, lHand: .5,
      rArm: -2.2, rOut: .2, rElbow: -.5, rHand: -.3, wingOpen: .4, wingLift: -.3, wingCurl: -.2, fan: -.5 },
    call: { py: .42, bow: -.1, spineX: -.2, chestX: -.14, headX: -.42, lArm: -2.75, lOut: .42, lElbow: -.35, lHand: -.5, rArm: -2.6, rOut: .42, rElbow: -.3, wingOpen: .2, wingLift: .5, wingCurl: .3, fan: 1.5 },
    hammer: { py: .16, bow: .26, spineX: .26, chestX: .16, headX: .1, lArm: -1.1, lOut: .5, lElbow: -.75, lHand: .5, rArm: -1.05, rOut: .5, rElbow: -.7, rHand: .3, wingOpen: -.4, wingLift: -.45, fan: .3 },
  },
  seraph: {
    idle: { spineX: -.07, chestX: -.05, headX: .1, lArm: -.62, lTwist: -.5, lOut: .1, lElbow: -1.72, lHand: -.35, rArm: -.3, rTwist: -.2, rOut: .14, rElbow: -1.35, wingOpen: -.3, wingLift: .14 },
    rush: { bow: .32, spineX: .12, chestX: -.08, headX: -.36, lArm: .95, lOut: .22, lElbow: -.25, lHand: .35, rArm: .85, rOut: .2, rElbow: -.3, wingOpen: -.95, wingLift: .3, wingCurl: .15, fan: -.8 },
    orbit: { spineX: -.02, chestX: -.06, headX: .06, lArm: -.95, lTwist: -.25, lOut: .25, lElbow: -1.1, lHand: -.5, rArm: .3, rOut: .35, rElbow: -.9, wingOpen: -.35, wingLift: .22 },
    draw: { py: -.12, bow: .16, spineX: .16, chestX: .12, spineY: -.3, chestY: -.3, headX: .06, headY: .55, lArm: -1.35, lTwist: -.95, lOut: -.12, lElbow: -1.75, lHand: -.5,
      rArm: -1.15, rTwist: -.9, rOut: -.1, rElbow: -1.8, wingOpen: .75, wingLift: .2, wingCurl: .3, fan: -.3 },
    thrust: { py: .14, pz: .3, bow: .1, spineX: -.14, chestX: -.16, spineY: .3, chestY: .42, headX: .06, headY: -.62, lArm: .35, lOut: 1.5, lElbow: -.12, lHand: .4,
      rArm: -1.6, rOut: .06, rElbow: -.04, wingOpen: -.5, wingLift: .55, wingCurl: .3, fan: 1.1 },
    recoil: { py: .1, pz: -.2, bow: -.14, spineX: -.12, chestY: .12, headX: .1, lArm: -.2, lOut: 1.05, lElbow: -.5, lHand: -.2, rArm: -1.3, rOut: .4, rElbow: -.7, wingOpen: -.15, wingLift: -.2, fan: .2 },
    coil: { py: -.36, bow: .42, turn: -.55, spineX: .36, chestX: .24, headX: .52, lArm: -1.2, lTwist: -1.05, lOut: -.2, lElbow: -2, lHand: -.4, rArm: -1.1, rTwist: -1, rOut: -.18, rElbow: -1.95, wingOpen: 1.05, wingLift: -.1, wingCurl: .4, fan: -1 },
    arrive: { py: .3, bow: -.2, turn: .25, spineX: -.3, chestX: -.22, headX: -.12, lArm: -.7, lOut: 1.6, lElbow: -.1, lHand: .5, rArm: -.9, rOut: 1.35, rElbow: -.08, wingOpen: -.42, wingLift: .5, wingCurl: .5, fan: 1.4 },
  },
  cherub: {
    idle: { spineX: .16, chestX: .06, headX: .2, headZ: .24, lArm: -.3, lOut: .72, lElbow: -1.0, lHand: .75, rArm: -.12, rOut: .62, rElbow: -.75, rHand: .3 },
    rush: { bow: .26, spineX: .2, headX: -.32, headZ: -.2, lArm: -1.35, lOut: .4, lElbow: -.35, lHand: .7, rArm: -1.2, rOut: .42, rElbow: -.4, wingOpen: -.3, fan: -.5 },
    fallback: { bow: -.22, spineX: -.1, headX: .28, headZ: .34, lArm: -1.15, lOut: .3, lElbow: -1.2, lHand: -.7, rArm: -.95, rOut: .3, rElbow: -1.25, wingOpen: .25, fan: .3 },
    draw: { py: .1, spineX: -.12, headX: -.1, headZ: -.3, lArm: -1.9, lOut: .5, lElbow: -.9, lHand: .4, rArm: -1.9, rOut: .5, rElbow: -.9, wingOpen: .2, wingLift: .2, fan: .7 },
    thrust: { pz: .2, spineX: .24, headX: .1, headZ: .2, lArm: -1.35, lOut: .15, lElbow: -.05, lHand: -.6, rArm: -1.5, rOut: .1, rElbow: 0, wingOpen: -.4, fan: 0 },
    recoil: { pz: -.2, spineX: -.12, headX: .1, lArm: -1, lOut: .8, lElbow: -.6, rArm: -.9, rOut: .7, rElbow: -.5 },
    channel: { py: .34, bow: -.16, spineX: -.24, chestX: -.2, headX: -.3, headZ: .06, lArm: -1.62, lOut: .72, lElbow: -.22, lHand: -.85, rArm: -1.55, rOut: .62, rElbow: -.16, wingOpen: -.25, wingLift: .1, fan: 1 },
    coil: { py: -.24, bow: .46, spineX: .5, chestX: .3, headX: .62, headZ: 0, lArm: -1.25, lTwist: -.95, lOut: -.25, lElbow: -2.15, lHand: .3, rArm: -1.15, rTwist: -.9, rOut: -.22, rElbow: -2.05, wingOpen: .7, wingCurl: .3, fan: -1 },
    arrive: { py: .42, bow: -.14, spineX: -.26, chestX: -.2, headX: -.34, headZ: 0, lArm: -.25, lOut: 1.95, lElbow: -.06, lHand: .5, rArm: -.25, rOut: 1.85, rElbow: -.05, wingOpen: -.6, wingLift: .4, fan: 1.6 },
  },
};

// What follows a release: [seconds since it, pose, spring speed-up]. The last entry hands back to the stance.
type Score = Array<[number, string, number]>;
const RELEASE: Record<DroneKind, Score> = {
  warden: [[0, "thrust", 5], [.1, "recoil", 2.6], [.46, "anchor", .8], [1.05, "", 1]],
  seraph: [[0, "thrust", 4.6], [.2, "recoil", 1.5], [.5, "orbit", .9], [.85, "", 1]],
  cherub: [[0, "thrust", 4], [.18, "recoil", 1.6], [.55, "", 1]],
};
const ARRIVE: Score = [[0, "arrive", 4.2], [.26, "arrive", 1], [.42, "", .85], [1, "", 1]];

export interface DroneInput {
  time: number;
  /** Ground velocity and its change in the body's own frame: x to its left, z forward. m/s and m/s². */
  vx: number; vz: number; ax: number; az: number;
  climb: number;
  turnRate: number;
  phase: string | null;
  aggroed: boolean;
  /** 0..1 through the cast telegraph, -1 when not casting. */
  windUp: number;
  barrage: boolean;
  /** Goes up by one with every shell of the barrage. */
  barrageBeat: number;
  channel: number;
  empCharge: number;
  phaseOut: number;
  /** Head turn and pitch that look at the target. */
  lookYaw: number; lookPitch: number;
  /** 0 healthy .. 1 nearly dead. */
  hurt: number;
}

export function createDronePerformance(kind: DroneKind) {
  const poses = POSES[kind];
  const size = CHANNELS.length;
  const at = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
  const x = new Float64Array(size), v = new Float64Array(size), goal = new Float64Array(size);
  const out = Object.fromEntries(CHANNELS.map(c => [c, 0])) as Pose;
  const arrays = Object.fromEntries(Object.entries(poses).map(([name, p]) =>
    [name, Float64Array.from(CHANNELS, c => p[c] ?? 0)])) as Record<string, Float64Array>;
  // Each drone runs a little fast or slow, so no two breathe together.
  let tempo = 1, offset = 0, score: Score | null = null, scoreTime = 0, beat = 0;
  let wasWinding = false, wasOut = false, wasEmp = false, wasBarrage = false, wasChannel = false, hammer = 0, stiff = 1;
  let glitch = 0, glitchIn = 2, spin = 0, spinSpeed = .12;

  function reset() {
    tempo = .9 + Math.random() * .2; offset = Math.random() * 60;
    score = null; scoreTime = 0; hammer = 0; stiff = 1; glitch = 0; glitchIn = 1 + Math.random() * 3; spin = 0; spinSpeed = .12;
    wasWinding = wasOut = wasEmp = wasBarrage = wasChannel = false;
    x.set(arrays.idle); v.fill(0);
  }
  reset();

  const mix = (name: string, weight: number) => {
    const p = arrays[name];
    if (!p || weight <= 0) return;
    for (let i = 0; i < size; i++) goal[i] += (p[i] - goal[i]) * weight;
  };
  const add = (c: Channel, amount: number) => { goal[at[c]] += amount; };
  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
  const ease = (n: number) => { const c = clamp(n, 0, 1); return c * c * (3 - 2 * c); };
  const play = (s: Score) => { score = s; scoreTime = 0; };

  /** A knock from outside. (hx, hz) is the way the bullet travels in the body's frame, `high` a hit on the head. */
  function strike(hx: number, hz: number, power: number, high: boolean) {
    const kick = (c: Channel, amount: number) => { v[at[c]] += amount * power; };
    kick("px", hx * 1.5); kick("pz", hz * 1.7); kick("bow", hz * 1.5); kick("bank", -hx * 1.6);
    kick("spineX", hz * 3); kick("chestY", hx * 3.6); kick("chestZ", -hx * 2.4);
    // The head is thrown with a head shot and left behind by a body shot.
    kick("headX", hz * (high ? 9 : -3.5)); kick("headZ", -hx * (high ? 7 : -3)); kick("headY", hx * (high ? 5 : -2));
    kick("lArm", -hz * 5); kick("lOut", 3.5); kick("lElbow", -4); kick("rArm", -hz * 4); kick("rOut", 2.6); kick("rElbow", -3);
    kick("wingOpen", -hz * 3.4); kick("wingLift", 3); kick("fan", 5);
  }

  function update(dt: number, input: DroneInput): Pose {
    const t = (input.time + offset) * tempo;
    goal.set(arrays.idle);
    let speedUp = 1;

    // ── Stance: what it is doing between abilities ───────────────────────────
    const forward = clamp(input.vz / 2.6, -1, 1), side = clamp(input.vx / 2.2, -1, 1);
    mix("rush", ease(forward) * (input.phase === "hunt" || input.phase === "close" || input.phase === "bait" ? 1 : .6));
    if (input.phase === "anchor") mix("anchor", .85);
    if (input.phase === "recover") mix("recover", .75);
    if (input.phase === "orbit" || input.phase === "slip") mix("orbit", .8);
    if (input.phase === "fallback") mix("fallback", .85);

    // ── Flight: it tips into the way it is pushed and flares to stop ─────────
    add("bow", clamp(input.az * .05 + input.vz * .035, -.4, .34));
    add("bank", -clamp(input.ax * .055 + input.vx * .085, -.5, .5) * (kind === "seraph" ? 1.35 : kind === "cherub" ? .7 : 1));
    add("chestY", clamp(input.turnRate * .1, -.3, .3) - side * .12);
    add("chestZ", side * .1);                                        // shoulders level out against the bank
    const brake = clamp(-input.az * Math.sign(input.vz || 1) / 6, 0, 1);
    add("wingOpen", brake * .5); add("wingLift", brake * .5 - clamp(input.climb * .22, -.4, .5)); add("wingCurl", brake * .3);
    add("lOut", brake * .35 + Math.abs(side) * .12); add("rOut", brake * .3 + Math.abs(side) * .12);
    add("lArm", -input.az * .03 - side * .1); add("rArm", -input.az * .03 + side * .1);

    // ── Breath: the wingbeat holds it up, so the body rises just after each downstroke ──
    const calm = input.barrage || input.channel || input.windUp >= 0 ? .35 : 1;
    const w = kind === "seraph" ? 2.3 : kind === "cherub" ? 1.25 : 1.6;
    const stroke = Math.sin(t * w), late = Math.sin(t * w - 1.1), later = Math.sin(t * w - 1.9), slow = Math.sin(t * .47), slower = Math.sin(t * .29 + 2);
    add("wingLift", stroke * .15 * calm); add("wingOpen", Math.cos(t * w) * .07 * calm);
    add("py", -late * (kind === "warden" ? .07 : .055) * calm);
    add("px", Math.sin(t * w * .5) * .045 * calm); add("pz", Math.sin(t * w - .4) * .02 * calm);
    add("bank", Math.sin(t * w * .5 - .7) * .035 * calm);
    add("chestX", -later * .035); add("spineX", late * .02); add("spineY", slow * .07 * calm);
    add("lOut", later * .06); add("rOut", Math.sin(t * w - 2.2) * .05); add("lElbow", -later * .09); add("rElbow", -Math.sin(t * w - 2.4) * .07);
    add("lHand", Math.sin(t * w - 2.7) * .14); add("lHandZ", slower * .22);

    // Air rushing past shakes whatever is loose.
    const gust = Math.hypot(input.vx, input.vz) * .02;
    add("wingLift", (Math.sin(t * 9.1) + Math.sin(t * 14.3)) * gust); add("lHand", Math.sin(t * 11.7) * gust * 2); add("fan", Math.sin(t * 12.9) * gust * 2);

    // ── Eyes: the head finds the target first, the chest follows ─────────────
    add("headY", input.lookYaw * .75); add("chestY", input.lookYaw * .25);
    add("headX", input.lookPitch);
    if (!input.aggroed) { add("headY", slow * .42 + slower * .2); add("headX", slower * .08); add("chestY", slow * .12); }

    if (kind === "cherub") {
      // Hung by strings that are pulled one at a time.
      const tug = (n: number) => Math.max(0, Math.sin(t * .83 + n) * Math.sin(t * 1.31 + n * 2.3)) ** 2;
      add("lOut", tug(0) * .7 * calm); add("lElbow", -tug(0) * .5 * calm); add("rOut", tug(2.1) * .6 * calm); add("rArm", -tug(2.1) * .5 * calm);
      add("headZ", (Math.sin(t * .37) > 0 ? .1 : -.62) * calm); add("px", (tug(0) - tug(2.1)) * .08 * calm);
    } else if (kind === "seraph" && input.aggroed) {
      // Small, exact corrections, like something listening.
      const n = Math.floor(t * .9), r = Math.sin(n * 91.7) * .5 + Math.sin(n * 37.3) * .5;
      add("headY", r * .16 * calm); add("headZ", Math.sin(n * 53.1) * .16 * calm);
    }

    // ── Abilities ────────────────────────────────────────────────────────────
    const winding = input.windUp >= 0;
    if (wasWinding && !winding && beat) play(RELEASE[kind]);         // `beat` = the telegraph ran its full time
    if (winding) {
      // Sinks and turns away first, then draws all the way back and holds, shaking, on the last quarter.
      const u = input.windUp;
      score = null;
      mix("draw", ease(u / .62));
      if (kind === "warden") add("py", -.14 * Math.sin(Math.PI * clamp(u / .3, 0, 1)));
      const strain = ease((u - .6) / .4) * .035;
      add("chestZ", Math.sin(t * 71) * strain); add("rElbow", Math.sin(t * 83) * strain * 1.6);
      speedUp = 2.1;
    }
    beat = winding && input.windUp > .72 ? 1 : 0;
    wasWinding = winding;

    if (kind === "warden") {
      if (input.barrage) {
        if (!wasBarrage) { beat = 0; score = null; hammer = 0; }
        mix("call", .95);
        if (input.barrageBeat) hammer = .3;                          // every shell is thrown, not just waited for
        if (hammer > 0) { mix("hammer", .8); speedUp = 3; } else speedUp = 1.5;
      } else if (wasBarrage) play([[0, "hammer", 3], [.3, "recover", .8], [1, "", 1]]);
      hammer = Math.max(0, hammer - dt);
      wasBarrage = input.barrage;
    } else if (kind === "seraph") {
      const gone = input.phaseOut > .5;
      if (gone) { score = null; mix("coil", 1); speedUp = 3.4; }
      else if (wasOut) play(ARRIVE);
      wasOut = gone;
    } else {
      const charging = input.empCharge > 0;
      if (charging) { score = null; mix("coil", ease(input.empCharge / .6)); add("chestZ", Math.sin(t * 66) * input.empCharge * .04); speedUp = 2.4; }
      else if (wasEmp) play(ARRIVE);
      wasEmp = charging;
      const on = input.channel > 0;
      if (on) {
        mix("channel", ease(input.channel * 3));
        // It is holding something that does not want to be held.
        const pull = Math.sin(t * 5.1) * .5 + Math.sin(t * 8.3) * .3;
        add("lArm", pull * .1); add("rArm", -pull * .09); add("lOut", Math.sin(t * 6.7) * .07); add("rOut", Math.sin(t * 7.3) * .07);
        add("bank", Math.sin(t * 2.6) * .06); add("headZ", Math.sin(t * 3.7) * .12); add("spineY", Math.sin(t * 2.1) * .09);
        speedUp = Math.max(speedUp, 1.5);
      } else if (wasChannel) play([[0, "recoil", 2], [.35, "idle", .7], [1, "", 1]]);
      wasChannel = on;
    }

    if (score) {
      scoreTime += dt;
      let now = score[0], next: Score[number] | undefined;
      for (const row of score) if (scoreTime >= row[0]) now = row; else { next = row; break; }
      if (!next && !now[1]) score = null;
      else { if (now[1]) mix(now[1], 1); speedUp = Math.max(speedUp === 1 ? 0 : speedUp, now[2]); }
    }

    // ── Damage: it sags to one side, and now and then something shorts out ───
    if (input.hurt > 0) {
      add("bank", .09 * input.hurt); add("headZ", -.16 * input.hurt); add("spineX", .1 * input.hurt); add("lArm", .16 * input.hurt); add("lElbow", .3 * input.hurt); add("wingLift", -.14 * input.hurt);
      glitchIn -= dt;
      if (glitchIn <= 0) { glitch = .12 + Math.random() * .16; glitchIn = .7 + Math.random() * 2.4 / Math.max(.2, input.hurt); strike(Math.random() - .5, Math.random() - .5, .7, Math.random() < .5); }
      if (glitch > 0) { glitch -= dt; const j = Math.sin(t * 97) * .16 * input.hurt; add("chestY", j); add("headX", -j); add("lElbow", j * 2); }
    }

    // ── Springs ──────────────────────────────────────────────────────────────
    stiff += (speedUp - stiff) * (1 - Math.exp(-(speedUp > stiff ? 60 : 9) * dt));
    for (let g = 0; g < GROUPS.length; g++) {
      // The exact solution of a damped spring, so any frame time is stable.
      const [hz, damping] = WEIGHT[GROUPS[g]];
      const omega = hz * Math.PI * 2 * stiff, z = Math.min(.95, damping * (stiff > 1.5 ? 1.12 : 1));
      const decay = Math.exp(-z * omega * dt), wd = omega * Math.sqrt(1 - z * z), c = Math.cos(wd * dt), s = Math.sin(wd * dt);
      for (let i = 0; i < size; i++) {
        if (GROUP[i] !== g) continue;
        const d = x[i] - goal[i], k = (v[i] + z * omega * d) / wd;
        x[i] = goal[i] + decay * (d * c + k * s);
        v[i] = decay * (v[i] * c - (z * omega * k + wd * d) * s);
      }
    }
    // The Cherub's ring turns by itself: slow when idle, a flywheel while it channels.
    const spinGoal = input.channel > 0 ? 4.4 : input.empCharge > 0 ? -7 : wasEmp ? 9 : .22 + Math.abs(input.vx) * .16;
    spinSpeed += (spinGoal - spinSpeed) * (1 - Math.exp(-2.2 * dt));
    spin = (spin + spinSpeed * dt) % (Math.PI * 2);
    for (let i = 0; i < size; i++) out[CHANNELS[i]] = x[i];
    return out;
  }

  // Elbows only bend one way, whatever the springs say.
  const elbow = (angle: number) => Math.min(.04, Math.max(-2.35, angle));
  return { update, strike, reset, elbow, get spin() { return spin; } };
}
