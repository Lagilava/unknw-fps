// How the three drones act: which of their Blender moves plays (drone_motion.ts), and what the fight adds on top.
//
// Two layers. The MOVES are animated by hand in Blender (choreography/drone_moves.py) and carry the acting: flight,
// casts, reels, habits. On top sit CHANNELS, real springs with their own weight, which carry what no animator can know in
// advance: where the target is, which way a round pushed, how hard it is braking. Change how a move looks in Blender,
// never by adding poses here.
//
// Signs: the front of the rig is +z and its left is +x. x turns: + bows forward, - leans back or raises an arm in
// front. `out` lifts an arm away from the body on either side. Wings: open - folds them behind, + brings them round
// the front; lift + raises the tips. hem swings the skirt plates.

import type { HitRegion } from "./combat_impact";
import { MotionPose, mixMove, movesFor } from "./drone_motion.js";
import type { Moves } from "./drone_motion.js";

export type DroneKind = "warden" | "seraph" | "cherub";

const CHANNELS = [
  "px", "py", "pz", "bow", "turn", "bank",                       // whole body (pelvis)
  "spineX", "spineY", "spineZ", "chestX", "chestY", "chestZ",
  "headX", "headY", "headZ",
  "lArm", "lTwist", "lOut", "lElbow", "lHand", "lHandZ",         // claw arm (its left)
  "rArm", "rTwist", "rOut", "rElbow", "rHand",                   // cannon arm (its right)
  "wingOpen", "wingLift", "wingCurl", "fan", "hemX", "hemZ",
] as const;
type Channel = typeof CHANNELS[number];
export type Pose = Record<Channel, number>;

// Springs, [cycles per second, damping]. Below 1 a joint swings past and comes back.
const WEIGHT: Record<string, [number, number]> = {
  body: [1.7, .78], spine: [2.5, .7], head: [3.1, .74], arm: [2.5, .66], elbow: [2.15, .54], hand: [1.95, .42], wing: [1.65, .46], fan: [1.9, .4], hem: [1.5, .3],
};
const groupOf = (c: Channel) => c.startsWith("wing") ? "wing" : c === "fan" ? "fan" : c.startsWith("hem") ? "hem" : c.startsWith("head") ? "head"
  : /Hand/.test(c) ? "hand" : /Elbow/.test(c) ? "elbow" : /^[lr][A-Z]/.test(c) ? "arm" : /^(spine|chest)/.test(c) ? "spine" : "body";
const GROUPS = Object.keys(WEIGHT);
const GROUP = CHANNELS.map(c => GROUPS.indexOf(groupOf(c)));

/** Ground speed at which each is in full flight, m/s. */
const FULL_SPEED: Record<DroneKind, number> = { warden: 2.2, seraph: 1.7, cherub: 1.8 };
/** The fastest a joint may be thrown, in radians (or metres) a second: a burst adds up, but never folds the body over. */
const MOST_KICK = 15;
/** Where a short circuit shows when it is badly hurt. */
const FAULTS: HitRegion[] = ["head", "armL", "armR", "shoulderL", "chest"];
const ENTER_HEIGHT = 2.6, ENTER_SECONDS = .72;

export interface DroneInput {
  /** An actor in a cutscene: no reactions or habits of its own. */
  staged?: boolean;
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
  /** The Warden's drop: 0 none, 1 to 3 folding up and up in the air, 4 coming down, 5 in its crater. */
  drop?: number;
  /** Goes up by one with every shell of the barrage. */
  barrageBeat: number;
  channel: number;
  empCharge: number;
  phaseOut: number;
  /** Head turn and pitch that look at the target. */
  lookYaw: number; lookPitch: number;
  /** 0 healthy .. 1 nearly dead. */
  hurt: number;
  /** Its Warden just fell and nobody has the link: it hangs there until this goes false. */
  cut?: boolean;
  /** Getting out of the crosshair: 1 to its own left, -1 to its right. Its slip plays once as this begins. */
  slip?: number;
  /** Arms up on purpose, not because it is being hit. */
  guard?: boolean;
}

export function createDronePerformance(kind: DroneKind) {
  const size = CHANNELS.length;
  const at = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
  const x = new Float64Array(size), v = new Float64Array(size), goal = new Float64Array(size);
  const out = Object.fromEntries(CHANNELS.map(c => [c, 0])) as Pose;
  const motion = new MotionPose();
  let moves: Moves = movesFor(kind);
  // What is playing over the flight, oldest first. A new move fades in on top and the ones under it are dropped once
  // it covers them, so any move can cut into any other without a jump.
  interface Layer { name: string; time: number; weight: number; fade: number; held: boolean; leaving: number }
  let layers: Layer[] = [];
  // Each drone runs a little fast or slow, so no two breathe together.
  let tempo = 1, offset = 0, clock = 0, ready = false, reeling = false, busy = false, last = "";
  let rocking: { move: string; time: number; most: number } | null = null;
  let wasWinding = false, wasOut = false, wasEmp = false, wasBarrage = false, wasChannel = false, wasDrop = 0, stiff = 1;
  let wasAggroed = false, habitIn = 3, pressure = 0, cover = 0, other = false, entering = 0, dodgeIn = 0, shock = 0;
  /** Moves worth hearing: the game empties this list and plays them (`playBodyCue`). */
  const cues: string[] = [];
  const cue = (name: string) => { if (cues.length < 8) cues.push(name); };
  let guarding = false, slipped = 0;
  let isCut = false, cutFor = 0;
  let glitch = 0, glitchIn = 2, spin = 0, spinSpeed = .12;

  function reset() {
    tempo = .92 + Math.random() * .16; offset = Math.random() * 60; clock = offset;
    layers = []; rocking = null; ready = reeling = busy = false; stiff = 1; glitch = 0; glitchIn = 1 + Math.random() * 3; spin = 0; spinSpeed = .12;
    wasWinding = wasOut = wasEmp = wasBarrage = wasChannel = false; wasDrop = 0;
    wasAggroed = other = isCut = false; cutFor = 0; habitIn = 2 + Math.random() * 4; cover = pressure = entering = dodgeIn = shock = 0;
    x.fill(0); v.fill(0);
  }
  reset();

  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
  const ease = (n: number) => { const c = clamp(n, 0, 1); return c * c * (3 - 2 * c); };
  const add = (c: Channel, amount: number) => { goal[at[c]] += amount; };
  /** Starts a move over everything else. `held` ones stay on their last frame (or loop) until `drop`. */
  function play(name: string, fade = .15, held = false): Layer {
    const layer = { name, time: 0, weight: fade > 0 ? 0 : 1, fade, held, leaving: 0 };
    layers.push(layer); reeling = false;
    return layer;
  }
  const top = () => layers[layers.length - 1] as Layer | undefined;
  const playing = (name: string) => layers.find(l => l.name === name && !l.leaving);
  const drop = (name: string, seconds = .3) => { const l = playing(name); if (l) l.leaving = seconds; };
  /** A held move that follows a number instead of the clock. */
  function scrub(name: string, u: number, fade: number) {
    const l = playing(name) ?? play(name, fade, true);
    l.time = clamp(u, 0, 1) * (moves[name]?.seconds ?? 1);
  }
  const fromLeft = (region: HitRegion, hx: number) => region === "shoulderL" || region === "armL" || (region !== "shoulderR" && region !== "armR" && hx < 0);
  /** One of a few, never the same twice running. */
  function pick(names: string[]) { const list = names.filter(n => n !== last); return last = list[Math.floor(Math.random() * list.length)] ?? names[0]; }

  /** Its entrance, once, when it joins a wave. */
  function enter() { cue("enter"); entering = ENTER_SECONDS; layers = []; play("enter", 0); habitIn = 4 + Math.random() * 3; }

  /**
   * A knock from outside. (hx, hz) is the way the round travels in the body's frame. Only the part it lands on is
   * thrown; the rest follows through the springs. `power` .3 is one light round, 1.4 a shotgun at arm's length.
   */
  function strike(hx: number, hz: number, power: number, region: HitRegion = "chest", broke = false) {
    const kick = (c: Channel, amount: number) => { const i = at[c]; v[i] = clamp(v[i] + amount * power, -MOST_KICK, MOST_KICK); };
    // The whole body gives a little, whatever was hit.
    kick("px", hx * 1.7); kick("pz", hz * 2.1); kick("bank", -hx * 1.8); kick("fan", 5);
    if (region === "head") {
      kick("headX", hz * 15); kick("headY", hx * 9); kick("headZ", -hx * 11); kick("chestX", hz * 3); kick("spineX", hz * 2.2);
      kick("lOut", 2.4); kick("rOut", 2.4);
    } else if (region === "shoulderL" || region === "shoulderR") {
      // Off centre: that shoulder goes back and the other comes round, with the head left behind.
      const s = region === "shoulderL" ? 1 : -1, arm = s > 0 ? "l" : "r";
      kick("chestY", -s * hz * 9 + hx * 2); kick("spineY", -s * hz * 4); kick("chestZ", -s * 4); kick("headY", s * hz * 6);
      kick(`${arm}Arm` as Channel, -hz * 12); kick(`${arm}Out` as Channel, 6); kick(`${arm}Elbow` as Channel, -7); kick("wingOpen", -hz * 4); kick("turn", -s * hz * 1.6);
    } else if (region === "armL" || region === "armR") {
      const s = region === "armL" ? 1 : -1, arm = s > 0 ? "l" : "r";
      kick(`${arm}Arm` as Channel, -hz * 22); kick(`${arm}Out` as Channel, 5 + s * hx * 8); kick(`${arm}Twist` as Channel, 5); kick(`${arm}Elbow` as Channel, -11); kick("chestY", -s * hz * 3.4);
      if (s > 0) kick("lHand", 9); else kick("rHand", 9);
    } else if (region === "core") {
      // Folds round the blow, arms and head thrown forward by it, and the lights stutter.
      kick("pz", hz * 1.6); kick("spineX", -hz * 7); kick("chestX", -hz * 5); kick("headX", -hz * 7); kick("lArm", hz * 7); kick("rArm", hz * 6); kick("lOut", 5); kick("rOut", 5);
      kick("wingOpen", hz * 5); kick("fan", -11); kick("py", -1.4); shock = Math.max(shock, Math.min(1, .35 + power * .5));
    } else if (region === "lower") {
      kick("bow", -hz * 5); kick("bank", -hx * 4); kick("spineX", hz * 5); kick("headX", hz * 3); kick("py", .8); kick("lOut", 4); kick("rOut", 4);
    } else {
      // Square in the chest: driven back and pressed down, the head late.
      kick("bow", hz * 2); kick("spineX", hz * 5.5); kick("chestX", hz * 3); kick("chestY", hx * 4.4); kick("chestZ", -hx * 3); kick("headX", -hz * 5); kick("headZ", hx * 3); kick("py", -1);
      kick("lArm", -hz * 6.5); kick("lOut", 4); kick("lElbow", -4.6); kick("rArm", -hz * 5.4); kick("rOut", 3.2); kick("rElbow", -3.8); kick("wingOpen", -hz * 4.4); kick("wingLift", 3.4);
    }
    pressure = Math.min(4, pressure + power * .85);
    // A heavy round that does not break it still rocks it: part of the way into the reel, then it rights itself.
    const rock = clamp((power - .7) * .75, 0, .62);
    if (rock > .06 && !broke && !reeling && (!rocking || rock > rocking.most)) rocking = { move: fromLeft(region, hx) ? "reelL" : "reelR", time: 0, most: rock * (busy ? .45 : 1) };
    if (broke) {
      // It loses its footing: thrown away from the side the round came in on, and whatever it was doing is over.
      play(fromLeft(region, hx) ? "reelL" : "reelR", .05); reeling = true; cue("reel"); shock = 1; ready = false; wasWinding = false;
      kick("pz", hz * 1.6); kick("px", hx * 2.2);
      return;
    }
    if (busy || entering > 0 || reeling) return;
    // The Seraph slips aside from some of what does not stop it. It leans and rights itself; it never goes right round.
    if (kind === "seraph" && pressure > 1.2 && dodgeIn <= 0 && Math.random() < .3) { play(hx < 0 ? "slipR" : "slipL", .08); cue("dodge"); dodgeIn = 1.4; }
  }

  function update(dt: number, input: DroneInput): Pose {
    if (!moves.idle) moves = movesFor(kind);
    const t = (input.time + offset) * tempo;
    clock += dt * tempo;
    goal.fill(0);
    let speedUp = 1;
    const acting = input.windUp >= 0 || input.barrage || input.channel > 0 || input.empCharge > 0 || input.phaseOut > .5 || (input.drop || 0) > 0;
    busy = acting;
    const cut = !!input.cut && !input.staged;

    // ── What the flight does to it, beyond the flying itself ─────────────────
    const side = clamp(input.vx / 2.2, -1, 1);
    add("bow", clamp(input.az * .035, -.24, .24)); add("spineX", clamp(input.az * .02, -.14, .14));
    add("bank", -clamp(input.ax * .035, -.22, .22) * (kind === "seraph" ? 1.35 : kind === "cherub" ? .7 : 1));
    add("chestY", clamp(input.turnRate * .1, -.3, .3)); add("bank", clamp(-input.turnRate * .04, -.12, .12));
    const brake = clamp(-input.az * Math.sign(input.vz || 1) / 6, 0, 1);
    add("wingOpen", brake * .4); add("wingLift", brake * .4 - clamp(input.climb * .22, -.4, .5)); add("wingCurl", brake * .3);
    add("lOut", brake * .25); add("rOut", brake * .2);
    add("lArm", -input.az * .03); add("rArm", -input.az * .03);
    // The skirt trails the way it came.
    add("hemX", clamp(input.vz * .1 + input.az * .05, -.7, .1)); add("hemZ", clamp(-input.vx * .08 - input.ax * .04, -.35, .35));
    // Air rushing past shakes whatever is loose.
    const gust = Math.hypot(input.vx, input.vz) * .02;
    add("wingLift", (Math.sin(t * 9.1) + Math.sin(t * 14.3)) * gust); add("lHand", Math.sin(t * 11.7) * gust * 2); add("fan", Math.sin(t * 12.9) * gust * 2); add("hemX", Math.sin(t * 10.3) * gust * 1.4);

    // ── Eyes: the head finds the target first, the chest follows ─────────────
    const eyes = cut ? .12 : 1;                                      // cut off, it looks at nothing
    add("headY", input.lookYaw * .75 * eyes); add("chestY", input.lookYaw * .25 * eyes); add("headX", (input.lookPitch - (x[at.bow] + x[at.spineX]) * .75) * eyes);   // the body may pitch about, the eyes stay level
    if (kind === "seraph" && input.aggroed && !cut) {
      // Small, exact corrections, like something listening.
      const n = Math.floor(t * .9), r = Math.sin(n * 91.7) * .5 + Math.sin(n * 37.3) * .5, calm = acting ? .3 : 1;
      add("headY", r * .14 * calm); add("headZ", Math.sin(n * 53.1) * .12 * calm);
    }

    // ── Under fire it covers up, and when left alone it has habits ──────────
    pressure = Math.max(0, pressure - dt * .85); dodgeIn = Math.max(0, dodgeIn - dt); shock = Math.max(0, shock - dt * 1.9);
    const slip = cut ? 0 : input.slip || 0;
    if (slip && !slipped && !reeling) { play(slip > 0 ? "slipL" : "slipR", .08); cue("dodge"); dodgeIn = 1.4; }
    slipped = slip;
    if (input.guard && !acting) { pressure = Math.max(pressure, 2.6); for (const l of layers) if (/^(habit|quick)/.test(l.name) && !l.leaving) l.leaving = .15; }
    const covering = !acting && !cut && !layers.some(l => !l.leaving || !input.guard) ? ease((pressure - 1.1) / 1.4) * .92 : 0;
    cover += (covering - cover) * (1 - Math.exp(-(covering > cover ? 11 : 4) * dt));
    if (pressure > 1.7 && !guarding) { guarding = true; if (!reeling) cue("guard"); } else if (pressure < .5) guarding = false;
    if (input.aggroed && !wasAggroed && !acting && entering <= 0 && !input.staged && !cut) { play("notice", .12); cue("notice"); habitIn = 5 + Math.random() * 4; }
    wasAggroed = input.aggroed;
    habitIn -= dt;
    if (habitIn <= 0 && !input.staged) {
      if (!layers.length && !acting && !cut && pressure < .4) { play(pick(input.aggroed ? ["quick1", "quick2"] : ["habit1", "habit2"]), .25); cue("habit"); }
      habitIn = input.aggroed ? 5 + Math.random() * 6 : 5 + Math.random() * 5;
    }

    // ── The link to its Warden ────────────────────────────────────────────────
    if (cut) {
      if (!isCut) { layers = layers.slice(-1); if (moves.cut) play("cut", .05, true); cue("cut"); shock = 1; cutFor = 0; ready = false; wasWinding = false; }
      cutFor += dt;
      // Whatever else happens to it meanwhile, it goes back to hanging there. Its lights stay low and unsteady.
      if (moves.adrift && !playing("adrift") && !reeling && (!playing("cut") || cutFor > moves.cut!.seconds)) play("adrift", .3, true);
      shock = Math.max(shock, .5 + .3 * Math.sin(clock * 7.3) * Math.sin(clock * 2.9));
    } else if (isCut) { drop("cut", .2); drop("adrift", .2); if (moves.regain && !reeling) { play("regain", .08); cue("regain"); } shock = 0; }
    isCut = cut;

    // ── Abilities ────────────────────────────────────────────────────────────
    const winding = input.windUp >= 0, wind = () => other ? "windB" : "windA";
    if (winding) {
      if (!wasWinding) { drop(wind(), .1); other = Math.random() < .45; }
      scrub(wind(), input.windUp, .14);
      // It strains to hold it on the last quarter.
      const strain = ease((input.windUp - .6) / .4) * .03;
      add("chestZ", Math.sin(t * 71) * strain); add("rElbow", Math.sin(t * 83) * strain * 1.6);
      speedUp = 2;
      ready = input.windUp > .72;
    } else if (wasWinding) {
      if (ready) play(other ? "releaseB" : "releaseA", .03); else drop(wind(), .35);
      ready = false;
    }
    wasWinding = winding;

    if (kind === "warden") {
      if (input.barrage) {
        if (!wasBarrage) play("barrage", .28, true);
        if (input.barrageBeat) play("hammer", .04);                  // every shell is thrown, not just waited for
      } else if (wasBarrage) play("barrageEnd", .07);
      wasBarrage = input.barrage;
      const air = input.drop || 0;
      if (air !== wasDrop) {
        if (!air) { drop("soar", .2); drop("plunge", .2); }
        else if (air === 4) play("plunge", .1, true);
        else if (air === 5) play("crash", .03);
        else if (!wasDrop) play("soar", .1, true);
      }
      wasDrop = air;
    } else if (kind === "seraph") {
      const gone = input.phaseOut > .5;
      if (gone && !wasOut) play("vanish", .05, true);
      else if (!gone && wasOut) { play("arrive", 0); layers = layers.slice(-1); }
      wasOut = gone;
    } else {
      const charging = input.empCharge > 0, on = input.channel > 0;
      if (charging) { scrub("charge", input.empCharge, .1); add("chestZ", Math.sin(t * 66) * input.empCharge * .04); speedUp = 2; }
      else if (wasEmp) play("burst", .05);
      wasEmp = charging;
      if (on && !wasChannel) play("channel", .35, true);
      else if (!on && wasChannel) play("channelEnd", .06);
      wasChannel = on;
    }

    // ── Damage: it sags to one side, and now and then something shorts out ───
    if (input.hurt > 0) {
      add("bank", .09 * input.hurt); add("headZ", -.16 * input.hurt); add("spineX", .1 * input.hurt); add("lArm", .16 * input.hurt); add("lElbow", .3 * input.hurt); add("wingLift", -.14 * input.hurt);
      glitchIn -= dt;
      if (glitchIn <= 0) { glitch = .12 + Math.random() * .16; glitchIn = .7 + Math.random() * 2.4 / Math.max(.2, input.hurt); strike(Math.random() - .5, Math.random() - .5, .5, FAULTS[Math.floor(Math.random() * FAULTS.length)]); }
      if (glitch > 0) { glitch -= dt; const j = Math.sin(t * 97) * .16 * input.hurt; add("chestY", j); add("headX", -j); add("lElbow", j * 2); }
    }

    // ── The moves: flight, cover, then whatever it is doing ──────────────────
    motion.rest();
    mixMove(motion, moves.idle, clock, 1);
    const ahead = input.vz / FULL_SPEED[kind], across = input.vx / FULL_SPEED[kind], going = Math.hypot(ahead, across);
    if (going > .03) {
      const share = Math.abs(across) / (Math.abs(ahead) + Math.abs(across)), much = ease(going);
      mixMove(motion, moves[ahead > 0 ? "fwd" : "back"], clock, much * (1 - share) / Math.max(1e-6, 1 - much * share));
      mixMove(motion, moves[across > 0 ? "left" : "right"], clock, much * share);
    }
    mixMove(motion, moves.guard, clock, cover);
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i], move = moves[l.name], length = move?.seconds ?? .5;
      if (!/^(wind|charge)/.test(l.name)) l.time += dt;
      if (l.leaving) l.weight -= dt / l.leaving;
      else {
        l.weight = Math.min(1, l.weight + (l.fade > 0 ? dt / l.fade : 1));
        if (!l.held && l.time > length - .22) l.leaving = .3;
      }
      if (l.weight >= 1 && i > 0 && !(l.name === "hammer")) { layers.splice(0, i); i = 0; }
      mixMove(motion, move, l.time, ease(l.weight));
    }
    layers = layers.filter(l => l.weight > 0);
    if (reeling && !layers.some(l => l.name.startsWith("reel"))) reeling = false;
    if (rocking) {
      const move = moves[rocking.move]; rocking.time += dt;
      const left = 1 - rocking.time / .95;
      if (left <= 0) rocking = null; else mixMove(motion, move, rocking.time, rocking.most * Math.min(1, rocking.time / .05) * ease(left * 1.6));
    }
    add("fan", motion.fan);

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
    if (entering > 0) { entering = Math.max(0, entering - dt); const u = entering / ENTER_SECONDS; out.py += ENTER_HEIGHT * u * u; }
    return out;
  }

  return { cues, motion, update, strike, reset, enter, perform: (name: string) => { layers = []; play(name, .1); }, get moves() { return Object.keys(moves); }, get spin() { return spin; },
    /** What it is doing right now, for tests and the lab. */
    /** Still in the middle of an attack or a hit, so there are no arms to put up. */
    get occupied() { return busy || layers.some(l => !/^(habit|quick)/.test(l.name)); },
    get doing() { return top()?.name ?? (cover > .4 ? "guard" : "flight"); },
    /** 0..1: how badly the last blow upset its power. */
    get shock() { return shock; } };
}
