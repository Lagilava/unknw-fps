// What hits, breaks, faults and deaths of the drones throw into the air. Everything goes through particle_fx: no draws
// of its own and no lights. A hit stays small, so it never covers the crosshair; a plate coming off is the big one.

import type { ParticleFX, Preset } from "./particle_fx";

type Vec3 = { x: number; y: number; z: number };
type Def = Partial<Preset> & Pick<Preset, "layer">;

const smoke = (light: number, dark: number, o: Partial<Preset> = {}): Def => ({
  layer: "alpha", shape: 14, clip: [.15, .9], count: 3, speed: [.3, 1.1], spread: .5, life: [.7, 1.5], size: [.16, .85], sizePow: .6,
  color: [light, dark], alpha: .5, gravity: -.7, drag: 2.2, attack: .1, jitter: .05, rise: .4, occlusion: 1, ...o,
});
const PARTICLES: Record<string, Def> = {
  // Steel struck by a round: white-hot streaks that leave along the ricochet and die within a hand's width of it.
  plateSpark: { layer: "add", shape: 1, count: 9, speed: [5, 17], spread: .3, life: [.1, .34], size: [.15, .05], stretch: 4, color: [0xfffae0, 0xff5a10], colorMid: 0xffc060,
    alpha: 1, gravity: 13, drag: 2.6, bounce: .35, attack: 0, jitter: .01, rise: .05 },
  plateDust: smoke(0x8d8a86, 0x55524f, { count: 2, speed: [.8, 2.4], life: [.25, .5], size: [.1, .42], alpha: .38, gravity: .4, drag: 6, attack: 0 }),
  // A plate going: a hard fan of sparks, black chips and a cough of smoke.
  breakSpark: { layer: "add", shape: 1, count: 34, speed: [4, 19], spread: .62, life: [.18, .7], size: [.19, .06], stretch: 3.8, color: [0xfffbe6, 0xff4a08], colorMid: 0xffb54a,
    alpha: 1, gravity: 13, drag: 2, bounce: .4, attack: 0, jitter: .05, rise: .2 },
  breakFlash: { layer: "add", count: 1, speed: [0, 0], life: [.06, .09], size: [1.1, .3], color: [0xfff2d0, 0xff9a3c], alpha: .9, gravity: 0, hard: 2.4, jitter: 0, rise: 0 },
  breakChip: { layer: "alpha", shape: 7, count: 12, speed: [2.5, 8], spread: .7, life: [.6, 1.2], size: [.07, .05], color: [0x3a3d42, 0x17181a], alpha: 1, gravity: 17, drag: .7,
    bounce: .32, attack: 0, jitter: .05, rise: .4, occlusion: 1 },
  breakSmoke: smoke(0x5a5552, 0x252322, { count: 5, speed: [.8, 2.6], life: [.7, 1.4], size: [.25, 1.2], alpha: .55 }),
  // Open wiring: a crooked arc over the hole, a few droplets, and a thread of smoke that rises from it.
  faultArc: { layer: "add", shape: 3, count: 2, speed: [0, .3], spread: 1, life: [.05, .13], size: [.34, .5], color: [0xeaffff, 0x4aa8ff], alpha: 1, gravity: 0, jitter: .07, rise: 0, attack: 0 },
  faultSpark: { layer: "add", shape: 1, count: 7, speed: [1.4, 5], spread: .9, life: [.2, .6], size: [.09, .04], stretch: 2.4, color: [0xf2ffff, 0x3a8cff], colorMid: 0x9ad8ff,
    alpha: 1, gravity: 12, drag: 1, bounce: .4, attack: 0, jitter: .04, rise: .2 },
  faultSmoke: smoke(0x4c4a4a, 0x1e1d1d, { count: 1, life: [.9, 1.7], size: [.12, .75], alpha: .42 }),
  // The core letting go, and the wreck hitting the slab.
  coreFlash: { layer: "add", count: 2, speed: [0, .2], life: [.09, .16], size: [2.3, .5], color: [0xffffff, 0x66c8ff], alpha: .85, gravity: 0, hard: 2, jitter: .05, rise: 0 },
  coreStreak: { layer: "add", shape: 1, count: 30, speed: [5, 16], spread: 1, life: [.2, .6], size: [.17, .05], stretch: 4.4, color: [0xffffff, 0x3a9cff], colorMid: 0xa8e4ff, alpha: 1,
    gravity: 6, drag: 3, bounce: .3, attack: 0, jitter: .1, rise: 0 },
  coreSmoke: smoke(0x565251, 0x1b1a1a, { count: 8, speed: [.8, 3.2], spread: 1, life: [1, 2.2], size: [.4, 2], alpha: .55, jitter: .15 }),
  wreckDust: smoke(0xa39c92, 0x77716a, { count: 9, speed: [1.2, 3.4], spread: 1, life: [.7, 1.5], size: [.3, 1.5], alpha: .42, gravity: .2, drag: 3.2, rise: 0, jitter: .2 }),
};
const EFFECTS: Record<string, Array<[string, number]>> = {
  "plate:hit": [["plateSpark", 1], ["plateDust", 1]],
  "plate:break": [["breakFlash", 1], ["breakSpark", 1], ["breakChip", 1], ["breakSmoke", 1], ["faultArc", 1]],
  "plate:fault": [["faultArc", 1], ["faultSpark", 1], ["faultSmoke", 1]],
  "core:burst": [["coreFlash", 1], ["coreSmoke", 1], ["breakSpark", .7], ["breakChip", 1.2]],
  "core:energy": [["coreStreak", 1], ["faultArc", 2.5]],
  "wreck:land": [["wreckDust", 1], ["breakChip", .6], ["breakSpark", .25]],
};
export function defineArmourFX(fx: ParticleFX): void {
  for (const [name, preset] of Object.entries(PARTICLES)) fx.definePreset(name, preset);
  for (const [name, parts] of Object.entries(EFFECTS)) fx.defineEffect(name, parts);
}

const out = { x: 0, y: 0, z: 0 };
/** Sparks of one round on armour, thrown the way it glances off: a square hit sprays back, a grazing one runs on. */
export function emitPlateHit(fx: ParticleFX, at: Vec3, normal: Vec3, along: Vec3, sparks: number, light = 1): void {
  const into = along.x * normal.x + along.y * normal.y + along.z * normal.z;
  for (const k of ["x", "y", "z"] as const) out[k] = along[k] - 1.6 * into * normal[k] + .35 * normal[k];
  const n = Math.hypot(out.x, out.y, out.z) || 1; out.x /= n; out.y /= n; out.z /= n;
  fx.emit("plate:hit", at, out, { intensity: sparks, scale: .75 + .25 * sparks, light });
}
