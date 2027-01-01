// The Warden's drop, and how its bolt and its barrage take aim. Measured before this: of its aimed attacks, next to none
// reached anybody who was walking, and it backed away from whoever came close. A siege engine that can be strolled past.
//
//   gather   it folds up where it stands: break its stance now and there is no drop
//   rise     straight up, over the walls
//   hang     above you, fists raised. The mark on the floor comes after you: a jog does not lose it, a sprint does
//   lock     the mark stops. That is when to go
//   crash    it lands on the mark, and a wave runs out over the floor: jump it, roll, or have a wall between
//   spent    it kneels in its own crater. That is the player's turn
//
// Knock it out of its stance while it is up there and it falls without the blow.
// Pure and host only; three_fps_game.ts shows it, guests read it off `dropPhase`.

import type { Point, Target } from "./types";

export const DROP = {
  gather: .5, rise: .5, hang: 1, lock: .65, spent: 1.5,
  /** Seconds of the lock it really falls in. */
  fall: .25,
  /** Metres its feet, if it had any, are off the floor up there. */
  height: 4,
  /** It hangs this far short of the mark, on the side it came from, so you can see it up there; and how deep it sinks where it lands. */
  back: 7, /** Its body comes down this far short, fists on the mark: never on top of somebody. */ short: 1.5, sink: .7,
  /** Metres a second the mark comes after you: a jog is 3.5, a sprint 7.6. */
  follow: 5.6,
  reach: 2.9, wave: 9, waveSpeed: 12.5,
  /** How high you have to be for the wave to pass under you. */
  hop: .3,
  near: 4, far: 18, rest: [9, 13] as [number, number], first: 2,
};
export type DropStage = "gather" | "rise" | "hang" | "lock" | "spent";
/** `dropPhase`, as everybody is told: 0 is none. */
export const DROP_STAGES: DropStage[] = ["gather", "rise", "hang", "lock", "spent"];
export interface Drop { stage: DropStage; left: number; x: number; z: number; from: Point; back: number; short: number; wave: number; passed: boolean }
export interface DropGround { open(x: number, z: number): boolean; /** Nothing overhead there, whatever stands on the ground. */ sky?(x: number, z: number): boolean }

export const startDrop = (at: Point, target: Point): Drop =>
  ({ stage: "gather", left: DROP.gather, x: target.x, z: target.z, from: { x: at.x, z: at.z }, back: DROP.back, short: 0, wave: 0, passed: false });

const ease = (t: number) => t * t * (3 - 2 * t);
/** Metres off the floor. */
export function heightOf(d: Drop) {
  if (d.stage === "gather") return 0;
  if (d.stage === "spent") return -DROP.sink * ease(Math.min(1, d.left / (DROP.spent * .6)));
  if (d.stage === "rise") { const t = 1 - d.left / DROP.rise; return DROP.height * (1 - (1 - t) ** 3); }
  if (d.stage === "hang" || d.left >= DROP.fall) return DROP.height;
  const t = 1 - Math.max(0, d.left) / DROP.fall; return DROP.height * (1 - t * t);
}
/** Where the body is over the floor. */
export function bodyAt(d: Drop): Point {
  const t = d.stage === "gather" ? 0 : d.stage === "rise" ? ease(1 - d.left / DROP.rise) : 1;
  const dx = d.x - d.from.x, dz = d.z - d.from.z, far = Math.hypot(dx, dz) || 1, k = d.stage === "spent" ? 0 : d.stage === "lock" ? Math.min(1, d.left / DROP.fall) : 1, back = Math.min(far, d.short + (d.back - d.short) * k);
  return { x: d.from.x + (dx - dx / far * back) * t, z: d.from.z + (dz - dz / far * back) * t };
}
/** The mark goes after them, round whatever it cannot land on. */
function chase(d: Drop, t: Point, g: DropGround, dt: number) {
  const dx = t.x - d.x, dz = t.z - d.z, far = Math.hypot(dx, dz); if (far < .01) return;
  const step = Math.min(far, DROP.follow * dt), x = d.x + dx / far * step, z = d.z + dz / far * step;
  if (g.open(x, z)) { d.x = x; d.z = z; } else if (g.open(x, d.z)) d.x = x; else if (g.open(d.x, z)) d.z = z;
}
export function stepDrop(d: Drop, target: Target, g: DropGround, dt: number): DropStage | "crash" | "over" | null {
  d.left -= dt;
  if (d.stage === "rise" || d.stage === "hang") {
    chase(d, target, g, dt);
    const dx = d.x - d.from.x, dz = d.z - d.from.z, far = Math.hypot(dx, dz) || 1, u = Math.min(DROP.back, far) / far;
    const sky = g.sky ?? g.open, want = sky(d.x - dx * u, d.z - dz * u) && sky(d.x - dx * u / 2, d.z - dz * u / 2) ? DROP.back : 0;
    d.back += Math.max(-14 * dt, Math.min(14 * dt, want - d.back));
  }
  if (d.stage === "spent") d.wave = Math.min(DROP.wave, d.wave + DROP.waveSpeed * dt);
  if (d.left > 0) return null;
  if (d.stage === "spent") return "over";
  if (d.stage === "lock") { d.stage = "spent"; d.left = DROP.spent; d.wave = DROP.reach; return "crash"; }
  d.stage = DROP_STAGES[DROP_STAGES.indexOf(d.stage) + 1]; d.left = DROP[d.stage];
  if (d.stage === "lock") { const dx = d.x - d.from.x, dz = d.z - d.from.z, u = Math.min(1, DROP.short / (Math.hypot(dx, dz) || 1)); d.short = g.open(d.x - dx * u, d.z - dz * u) ? DROP.short : 0; }
  return d.stage;
}
/** The wave goes over each player once; true in the moment it reaches this one. */
export function waveReaches(d: Drop, distance: number) {
  if (d.stage !== "spent" || d.passed || distance > d.wave || d.wave >= DROP.wave) return false;
  return d.passed = true;
}

/** The bolt's mark goes after you too, ahead of where you run, and stops this long before it strikes. The first two weeks give more, and no lead. */
export const LANCE = { lock: [.62, .5] as [number, number], reckon: .85, swing: 14, leads: 3 };
export const lanceLock = (wave: number) => LANCE.lock[wave < 3 ? 0 : 1];
/** Where the mark should be now. It swings there at a limited pace, so a sudden change of mind throws it off. */
export function lanceAim(at: Point, t: Target, left: number, dt: number, wave = 9): Point {
  const ahead = wave < LANCE.leads ? 0 : Math.min(left, .5) * LANCE.reckon, gx = t.x + (t.vx || 0) * ahead, gz = t.z + (t.vz || 0) * ahead;
  const dx = gx - at.x, dz = gz - at.z, far = Math.hypot(dx, dz), step = Math.min(far, LANCE.swing * dt);
  return far < .001 ? { x: gx, z: gz } : { x: at.x + dx / far * step, z: at.z + dz / far * step };
}

/** The barrage: a line walks up to you, then it hunts: one shell where you are, the next where you are going. */
export const BARRAGE = { shells: [5, 7] as [number, number], gap: .34, fuse: .75, radius: 2.2, mercy: .8 };
export const barrageShells = (wave: number) => BARRAGE.shells[wave < 3 ? 0 : 1];
export function shellAt(i: number, from: Point, t: Target, random: () => number): Point {
  const loose = () => (random() - .5) * 1.2;
  if (i < 2) { const u = .45 + i * .3; return { x: from.x + (t.x - from.x) * u + loose(), z: from.z + (t.z - from.z) * u + loose() }; }
  const ahead = i % 2 ? BARRAGE.fuse : 0;
  return { x: t.x + (t.vx || 0) * ahead + loose(), z: t.z + (t.vz || 0) * ahead + loose() };
}
