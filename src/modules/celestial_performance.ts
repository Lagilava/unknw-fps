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

import type { HitRegion } from "./combat_impact";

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
    wide: { py: .3, pz: -.1, bow: -.16, spineX: -.24, chestX: -.2, headX: -.34, lArm: -.55, lOut: 1.45, lElbow: -1.55, lHand: -.5, rArm: -.55, rOut: 1.35, rElbow: -1.45, wingOpen: -.3, wingLift: .6, wingCurl: .3, fan: 1.3 },
    clash: { py: -.06, pz: .18, bow: .2, spineX: .22, chestX: .12, headX: -.22, lArm: -1.25, lTwist: -.75, lOut: .02, lElbow: -1.3, lHand: .5, rArm: -1.2, rTwist: -.7, rOut: 0, rElbow: -1.25, wingOpen: .5, wingLift: -.2, fan: -.4 },
    inspect: { spineX: .06, chestY: -.16, headX: .42, headY: -.5, headZ: -.12, lArm: -1.15, lTwist: -.95, lOut: -.05, lElbow: -1.45, lHand: .35, rArm: -1.05, rTwist: -.35, rOut: .1, rElbow: -1.35, rHand: .25, wingOpen: -.25, wingLift: -.1 },
    rack: { py: .05, spineX: -.05, chestY: .2, headX: .3, headY: -.4, lArm: -.55, lTwist: -.5, lOut: .35, lElbow: -1.9, lHand: -.6, rArm: -1.35, rTwist: -.2, rOut: .16, rElbow: -.7, rHand: -.35, wingLift: .18, fan: .5 },
    surveyL: { spineY: .28, chestY: .38, headY: .75, headX: .06, lArm: .05, lOut: .4, lElbow: -.8, lHand: -.5, rArm: -.5, rOut: .2, rElbow: -1.2, wingOpen: -.2, wingLift: .1 },
    surveyR: { spineY: -.28, chestY: -.38, headY: -.75, headX: .06, lArm: -.45, lOut: .25, lElbow: -1.1, lHand: .2, rArm: -1.15, rOut: .28, rElbow: -.4, wingOpen: -.2, wingLift: .1 },
    guard: { pz: -.14, bow: .16, spineX: .12, chestY: -.5, headX: .3, headY: .3, lArm: -1.6, lTwist: -.75, lOut: .12, lElbow: -1.55, lHand: .35, rArm: .45, rOut: .3, rElbow: -1.6, wingOpen: 1.05, wingLift: .06, wingCurl: .35, fan: -.6 },
    reel: { py: .1, pz: -.5, bow: -.42, turn: .3, spineX: -.26, chestY: .5, headX: .42, headZ: -.3, lArm: .3, lOut: 1.25, lElbow: -.35, lHand: .7, rArm: -.7, rOut: 1.1, rElbow: -.55, rHand: -.4, wingOpen: -.6, wingLift: -.45, wingCurl: -.2, fan: -.9 },
    lob: { py: .24, pz: -.16, bow: -.2, spineX: -.24, chestY: -.2, headX: -.05, headY: .2, lArm: -1.15, lOut: .85, lElbow: -.5, lHand: -.4, rArm: -2.75, rOut: .3, rElbow: -1.15, rHand: -.3, wingOpen: .2, wingLift: .55, wingCurl: .3, fan: 1.3 },
    drop: { py: -.1, pz: .3, bow: .36, spineX: .32, chestY: .14, headX: -.25, lArm: .85, lOut: .75, lElbow: -.6, lHand: .4, rArm: -1.25, rOut: .02, rElbow: -.06, wingOpen: -.6, wingLift: -.3, fan: .4 },
    land: { py: -.24, bow: .3, spineX: .3, chestX: .14, headX: -.2, lArm: -.95, lOut: .7, lElbow: -.6, lHand: .5, rArm: -.7, rOut: .75, rElbow: -.7, wingOpen: -.2, wingLift: .7, wingCurl: .4, fan: 1.2 },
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
    salute: { py: .12, bow: -.05, spineX: -.12, chestX: -.12, chestY: -.25, headX: .02, headY: .2, lArm: .35, lOut: .4, lElbow: -.35, lHand: .3, rArm: -1.45, rTwist: -1.05, rOut: -.08, rElbow: -1.95, rHand: -.2, wingOpen: -.2, wingLift: .55, wingCurl: .2, fan: .6 },
    flourish: { py: .3, bow: -.16, spineX: -.22, chestX: -.2, chestY: .3, headX: -.05, lArm: -.35, lOut: 1.35, lElbow: -.18, lHand: -.5, rArm: -.5, rOut: 1.6, rElbow: -.08, wingOpen: -.4, wingLift: .8, wingCurl: .5, fan: 1.5 },
    preen: { spineX: .06, chestY: .42, headX: .3, headY: .8, headZ: .34, lArm: -.6, lTwist: -.3, lOut: 1.0, lElbow: -1.75, lHand: .7, rArm: -.2, rTwist: -.4, rOut: .1, rElbow: -1.5, wingOpen: .75, wingLift: .3, wingCurl: .1, fan: .3 },
    gaze: { py: .2, spineX: -.2, chestX: -.16, headX: -.42, headZ: .12, lArm: -.2, lOut: .75, lElbow: -.6, lHand: -.7, rArm: -.15, rOut: .7, rElbow: -.55, wingOpen: -.55, wingLift: .5, wingCurl: .2, fan: .8 },
    guard: { py: -.06, pz: -.12, bow: .14, spineX: .12, headX: .34, lArm: -1.35, lTwist: -.95, lOut: -.1, lElbow: -1.8, lHand: -.3, rArm: -1.3, rTwist: -.9, rOut: -.08, rElbow: -1.85, wingOpen: 1.3, wingLift: .1, wingCurl: .5, fan: -.8 },
    reel: { py: .16, pz: -.45, bow: -.44, turn: -.35, spineX: -.3, chestY: -.42, headX: .4, headZ: .34, lArm: -.5, lOut: 1.5, lElbow: -.25, lHand: .6, rArm: .2, rOut: 1.3, rElbow: -.3, wingOpen: -.75, wingLift: -.5, wingCurl: -.3, fan: -.6 },
    lob: { py: -.05, bow: .08, spineX: .06, spineY: .3, chestY: .5, headX: .04, headY: -.6, lArm: .4, lOut: .7, lElbow: -.5, lHand: .3, rArm: -1.2, rTwist: -1.2, rOut: -.35, rElbow: -1.6, wingOpen: .5, wingLift: .35, wingCurl: .3, fan: -.4 },
    drop: { py: .16, pz: .24, bow: -.04, spineX: -.12, spineY: -.34, chestY: -.55, headX: .04, headY: .7, lArm: -.9, lTwist: -.6, lOut: 0, lElbow: -1.6, rArm: -1.4, rOut: .95, rElbow: -.05, rHand: .2, wingOpen: -.6, wingLift: .6, wingCurl: .35, fan: 1.2 },
    land: { py: -.2, bow: .14, spineX: .14, headX: .2, lArm: -.5, lOut: 1.2, lElbow: -.4, lHand: .4, rArm: -.5, rOut: 1.1, rElbow: -.35, wingOpen: .2, wingLift: .9, wingCurl: .5, fan: 1.2 },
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
    limp: { py: -.3, bow: .24, spineX: .46, chestX: .3, headX: .8, headZ: .3, lArm: -.5, lOut: .06, lElbow: -.12, lHand: .5, rArm: -.45, rOut: .05, rElbow: -.1, rHand: .3, wingOpen: -.1, wingLift: -.4, fan: -.8 },
    snap: { py: .34, bow: -.1, spineX: -.24, chestX: -.14, headX: -.34, headZ: -.5, lArm: -.3, lOut: 1.75, lElbow: -1.6, lHand: 1, rArm: -.3, rOut: 1.65, rElbow: -1.5, rHand: .5, wingOpen: -.35, wingLift: .35, fan: 1.2 },
    hide: { spineX: .16, headX: .26, headZ: .12, lArm: -1.75, lTwist: -.95, lOut: 0, lElbow: -1.75, lHand: -.35, rArm: -1.7, rTwist: -.9, rOut: .02, rElbow: -1.75, wingOpen: .35, fan: -.5 },
    peek: { pz: .22, bow: .12, spineX: .08, headX: -.1, headZ: -.55, lArm: -1.1, lOut: 1.35, lElbow: -1.35, lHand: -.9, rArm: -1.05, rOut: 1.25, rElbow: -1.3, rHand: -.4, wingOpen: -.3, wingLift: .3, fan: 1.1 },
    waveA: { headZ: .5, headX: .05, chestZ: .12, lArm: -.35, lOut: 1.7, lElbow: -1.65, lHand: .9, rArm: 0, rOut: .3, rElbow: -.4 },
    waveB: { headZ: .5, headX: .05, chestZ: .12, lArm: -.35, lOut: 2.0, lElbow: -1.05, lHand: -.9, rArm: 0, rOut: .3, rElbow: -.4 },
    guard: { pz: -.2, bow: -.06, spineX: .26, headX: .5, headZ: .3, lArm: -1.5, lTwist: -.7, lOut: .2, lElbow: -1.5, lHand: -.9, rArm: -1.45, rTwist: -.65, rOut: .2, rElbow: -1.5, rHand: -.5, wingOpen: .75, wingCurl: .3, fan: -.6 },
    reel: { py: .06, pz: -.4, bow: -.36, spineX: -.32, headX: .5, headZ: .6, lArm: -.4, lOut: 1.9, lElbow: -.5, lHand: 1, rArm: -.3, rOut: 1.8, rElbow: -.45, wingOpen: -.5, wingLift: -.3, fan: -.7 },
    lob: { py: .2, bow: -.12, spineX: -.2, chestY: -.3, headX: -.2, headZ: .5, lArm: -2.75, lOut: .3, lElbow: -.5, lHand: .9, rArm: -.2, rOut: 1.0, rElbow: -1.3, wingOpen: .2, wingLift: .3, fan: 1 },
    drop: { py: -.05, pz: .2, bow: .24, spineX: .3, chestY: .3, headX: 0, headZ: -.4, lArm: -1.1, lOut: .1, lElbow: 0, lHand: -.7, rArm: .5, rOut: .9, rElbow: -.4, wingOpen: -.45, fan: .3 },
    land: { py: -.1, bow: .1, spineX: .3, headX: .6, headZ: .3, lArm: -.3, lOut: 1.3, lElbow: -.7, lHand: .9, rArm: -.3, rOut: 1.25, rElbow: -.6, wingOpen: -.2, wingLift: .3, fan: .8 },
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
// The other way each of them attacks: the Warden lobs it over, the Seraph cuts across, the Cherub throws one-handed.
const RELEASE_B: Record<DroneKind, Score> = {
  warden: [[0, "drop", 4.4], [.16, "drop", 1.4], [.5, "recover", .8], [1.1, "", 1]],
  seraph: [[0, "drop", 4.8], [.22, "drop", 1.3], [.55, "orbit", .9], [.9, "", 1]],
  cherub: [[0, "drop", 4], [.24, "recoil", 1.4], [.6, "", 1]],
};
/** The moment it notices you. */
const NOTICE: Record<DroneKind, Score> = {
  warden: [[0, "wide", 2.2], [.42, "clash", 4.6], [.62, "wide", 2.6], [.9, "clash", 4.8], [1.12, "anchor", 1], [1.6, "", 1]],
  seraph: [[0, "salute", 2.2], [.6, "flourish", 3], [1.05, "orbit", 1.1], [1.5, "", 1]],
  cherub: [[0, "limp", 2.4], [.42, "snap", 5], [.95, "peek", 2.2], [1.5, "", 1]],
};
/** What each does when nothing is happening. The second list is short enough for the middle of a fight. */
const HABITS: Record<DroneKind, [Score[], Score[]]> = {
  warden: [[
    [[0, "inspect", .8], [1.5, "rack", 2.6], [1.75, "inspect", 1.8], [2.1, "rack", 2.6], [2.5, "", .8], [3.4, "", 1]],
    [[0, "surveyL", .55], [1.7, "surveyR", .5], [3.6, "", .7], [4.6, "", 1]],
  ], [[[0, "rack", 2.2], [.4, "", 1], [.9, "", 1]], [[0, "wide", 1.7], [.5, "", 1], [1, "", 1]]]],
  seraph: [[
    [[0, "preen", .8], [2, "flourish", 1.6], [2.5, "", .8], [3.4, "", 1]],
    [[0, "gaze", .55], [2.4, "", .7], [3.4, "", 1]],
  ], [[[0, "salute", 2], [.45, "", 1], [.9, "", 1]], [[0, "flourish", 2], [.4, "", 1], [.9, "", 1]]]],
  cherub: [[
    [[0, "limp", 1.3], [1.5, "snap", 5], [1.9, "", .8], [2.8, "", 1]],
    [[0, "hide", 1], [1.5, "peek", 4.4], [2.3, "", .8], [3.2, "", 1]],
    [[0, "waveA", 1.2], [.6, "waveB", 1.8], [.9, "waveA", 1.8], [1.2, "waveB", 1.8], [1.5, "waveA", 1.8], [1.9, "", .8], [2.8, "", 1]],
  ], [[[0, "limp", 3], [.35, "snap", 4.4], [.75, "", 1], [1.2, "", 1]], [[0, "peek", 2], [.5, "", 1], [1, "", 1]]]],
};
const REEL: Score = [[0, "reel", 3], [.36, "guard", .55], [.85, "", .8], [1.4, "", 1]];
const REEL_LEFT: Score = [[0, "reelLeft", 3], [.36, "guard", .55], [.85, "", .8], [1.4, "", 1]];
/** The fastest a joint may be thrown, in radians (or metres) a second: a burst adds up, but never folds the body over. */
const MOST_KICK = 15;
/** The same pose seen in a mirror: left and right change places. */
function mirrored(pose: Part): Part {
  const out: Part = {};
  for (const [name, value] of Object.entries(pose) as Array<[Channel, number]>) {
    const swapped = name === "lHandZ" ? name : name.replace(/^([lr])(?=[A-Z])/, side => side === "l" ? "r" : "l") as Channel;
    out[swapped] = /^(px|turn|bank|spine[YZ]|chest[YZ]|head[YZ])$/.test(name) ? -value : value;
  }
  return out;
}
/** Comes down out of the air folded up, and opens as it stops. */
const ENTER: Record<DroneKind, Score> = {
  warden: [[0, "clash", 3], [.62, "land", 2.4], [1.05, "wide", 1.5], [1.6, "", .8], [2.4, "", 1]],
  seraph: [[0, "coil", 3], [.62, "land", 2.4], [1.05, "arrive", 1.6], [1.6, "", .8], [2.4, "", 1]],
  cherub: [[0, "coil", 3], [.62, "land", 2.4], [1.05, "arrive", 1.6], [1.6, "", .8], [2.4, "", 1]],
};
/** Where a short circuit shows when it is badly hurt. */
const FAULTS: HitRegion[] = ["head", "armL", "armR", "shoulderL", "chest"];
const ENTER_HEIGHT = 2.6, ENTER_SECONDS = .72, SLIP_SECONDS = .62;
const ARRIVE: Score = [[0, "arrive", 4.2], [.26, "arrive", 1], [.42, "", .85], [1, "", 1]];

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
  const poses: Record<string, Part> = { ...POSES[kind], reelLeft: mirrored(POSES[kind].reel) };
  const size = CHANNELS.length;
  const at = Object.fromEntries(CHANNELS.map((c, i) => [c, i])) as Record<Channel, number>;
  const x = new Float64Array(size), v = new Float64Array(size), goal = new Float64Array(size), stance = new Float64Array(size);
  const out = Object.fromEntries(CHANNELS.map(c => [c, 0])) as Pose;
  const arrays = Object.fromEntries(Object.entries(poses).map(([name, p]) =>
    [name, Float64Array.from(CHANNELS, c => p[c] ?? 0)])) as Record<string, Float64Array>;
  // Each drone runs a little fast or slow, so no two breathe together.
  let tempo = 1, offset = 0, score: Score | null = null, scoreTime = 0, beat = 0;
  let wasWinding = false, wasOut = false, wasEmp = false, wasBarrage = false, wasChannel = false, hammer = 0, stiff = 1;
  let wasAggroed = false, habitIn = 3, pressure = 0, other = false, entering = 0, dodgeIn = 0, shock = 0, rocked = 0, rockedLeft = false;
  let slipTime = 0, slipWay = 1;
  // Whole turns (the Cherub knocked like a top) go round once and come back to nothing, outside the springs.
  let turnAxis: Channel | null = null, turnTime = 0, turnLength = 1, turnWay = 1;
  /** Moves worth hearing: the game empties this list and plays them (`playBodyCue`). */
  const cues: string[] = [];
  const cue = (name: string) => { if (cues.length < 8) cues.push(name); };
  let guarding = false;
  let glitch = 0, glitchIn = 2, spin = 0, spinSpeed = .12;

  function reset() {
    tempo = .9 + Math.random() * .2; offset = Math.random() * 60;
    score = null; scoreTime = 0; hammer = 0; stiff = 1; glitch = 0; glitchIn = 1 + Math.random() * 3; spin = 0; spinSpeed = .12;
    wasWinding = wasOut = wasEmp = wasBarrage = wasChannel = false;
    wasAggroed = other = false; habitIn = 2 + Math.random() * 4; rocked = pressure = entering = dodgeIn = slipTime = shock = 0; turnAxis = null;
    x.set(arrays.idle); v.fill(0);
  }
  reset();

  /** Its entrance, once, when it joins a wave. */
  function enter() { cue("enter"); entering = ENTER_SECONDS; x.set(arrays[ENTER[kind][0][1]]); v.fill(0); play(ENTER[kind]); habitIn = 4 + Math.random() * 3; }
  function wholeTurn(axis: Channel, way: number, seconds: number) { if (turnAxis) return; turnAxis = axis; turnTime = 0; turnLength = seconds; turnWay = way < 0 ? -1 : 1; }

  const mix = (name: string, weight: number) => {
    const p = arrays[name];
    if (!p || weight <= 0) return;
    for (let i = 0; i < size; i++) goal[i] += (p[i] - goal[i]) * weight;
  };
  /** Swaps the stance for a pose and leaves breath, flight and gaze running on top, so a held pose stays alive. */
  const over = (name: string) => { const p = arrays[name]; for (let i = 0; i < size; i++) goal[i] += p[i] - stance[i]; };
  const add = (c: Channel, amount: number) => { goal[at[c]] += amount; };
  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
  const ease = (n: number) => { const c = clamp(n, 0, 1); return c * c * (3 - 2 * c); };
  const play = (s: Score) => { score = s; scoreTime = 0; };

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
    if (rock > rocked) { rocked = rock; rockedLeft = region === "shoulderL" || region === "armL" || (region !== "shoulderR" && region !== "armR" && hx < 0); }
    if (broke) {
      // It loses its footing: thrown away from the side the round came in on, and whatever it was doing is over.
      const left = region === "shoulderL" || region === "armL" || (region !== "shoulderR" && region !== "armR" && hx < 0);
      play(left ? REEL_LEFT : REEL); cue("reel"); shock = 1; beat = 0; wasWinding = false;
      kick("pz", hz * 2.2); kick("px", hx * 2.2);
      if (kind === "cherub") wholeTurn("turn", hx, .8);
      return;
    }
    if (wasWinding || wasOut || wasEmp || wasBarrage || wasChannel || entering > 0 || score === REEL || score === REEL_LEFT) return;
    // The Seraph slips aside from some of what does not stop it. It leans and rights itself; it never goes right round.
    if (kind === "seraph" && pressure > 1.2 && dodgeIn <= 0 && Math.random() < .3) { slipTime = SLIP_SECONDS; slipWay = hx < 0 ? -1 : 1; cue("dodge"); dodgeIn = 1.4; }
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

    stance.set(goal);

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

    // ── Under fire it covers up, and when left alone it has habits ──────────
    pressure = Math.max(0, pressure - dt * .85); dodgeIn = Math.max(0, dodgeIn - dt); shock = Math.max(0, shock - dt * 1.9);
    const acting = input.windUp >= 0 || input.barrage || input.channel > 0 || input.empCharge > 0 || input.phaseOut > .5;
    if (!acting && !score) mix("guard", ease((pressure - 1.1) / 1.4) * .9);
    if (rocked > 0) { mix(rockedLeft ? "reelLeft" : "reel", ease(rocked / .4) * Math.min(1, rocked * 1.2) * (acting ? .4 : 1)); rocked = Math.max(0, rocked - dt * 1.15); }
    if (pressure > 1.7 && !guarding) { guarding = true; if (score !== REEL && score !== REEL_LEFT) cue("guard"); } else if (pressure < .5) guarding = false;
    if (input.aggroed && !wasAggroed && !acting && entering <= 0 && !input.staged) { play(NOTICE[kind]); cue("notice"); habitIn = 5 + Math.random() * 4; }
    wasAggroed = input.aggroed;
    habitIn -= dt;
    if (habitIn <= 0 && !input.staged) {
      const list = HABITS[kind][input.aggroed ? 1 : 0];
      if (!score && !acting && pressure < .4) {
        play(list[Math.floor(Math.random() * list.length)]);
        cue("habit");
      }
      habitIn = input.aggroed ? 5 + Math.random() * 6 : 4.5 + Math.random() * 5;
    }

    // ── Abilities ────────────────────────────────────────────────────────────
    const winding = input.windUp >= 0;
    if (wasWinding && !winding && beat) play((other ? RELEASE_B : RELEASE)[kind]);         // `beat` = the telegraph ran its full time
    if (winding) {
      // Sinks and turns away first, then draws all the way back and holds, shaking, on the last quarter.
      const u = input.windUp;
      score = null;
      if (!wasWinding) other = Math.random() < .45;
      mix(other ? "lob" : "draw", ease(u / .62));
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
      else { if (now[1]) over(now[1]); speedUp = Math.max(speedUp === 1 ? 0 : speedUp, now[2]); }
    }

    // ── Damage: it sags to one side, and now and then something shorts out ───
    if (input.hurt > 0) {
      add("bank", .09 * input.hurt); add("headZ", -.16 * input.hurt); add("spineX", .1 * input.hurt); add("lArm", .16 * input.hurt); add("lElbow", .3 * input.hurt); add("wingLift", -.14 * input.hurt);
      glitchIn -= dt;
      if (glitchIn <= 0) { glitch = .12 + Math.random() * .16; glitchIn = .7 + Math.random() * 2.4 / Math.max(.2, input.hurt); strike(Math.random() - .5, Math.random() - .5, .5, FAULTS[Math.floor(Math.random() * FAULTS.length)]); }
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
    if (entering > 0) { entering = Math.max(0, entering - dt); const u = entering / ENTER_SECONDS; out.py += ENTER_HEIGHT * u * u; if (kind !== "seraph") out.turn += u * u * 2.4; }
    if (slipTime > 0) { slipTime = Math.max(0, slipTime - dt); const u = Math.sin(Math.PI * slipTime / SLIP_SECONDS) ** 2; out.px += slipWay * .42 * u; out.bank -= slipWay * .5 * u; }
    if (turnAxis) { turnTime += dt; if (turnTime >= turnLength) turnAxis = null; else out[turnAxis] += turnWay * Math.PI * 2 * ease(turnTime / turnLength); }
    return out;
  }

  // Elbows only bend one way, whatever the springs say.
  const elbow = (angle: number) => Math.min(.04, Math.max(-2.35, angle));
  return { cues, update, strike, reset, enter, elbow, get spin() { return spin; },
    /** 0..1: how badly the last blow upset its power. */
    get shock() { return shock; } };
}
