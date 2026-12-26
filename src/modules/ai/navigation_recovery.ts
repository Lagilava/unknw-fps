// Someone who wants to walk and does not get anywhere. The steps get bolder the longer it lasts: think again, step
// aside, back off, ask the others for room, aim somewhere else, head for open ground. Nobody is ever moved by hand
// while a player could see it.

import type { Fighter, Mind, Point, Room } from "./types";

export type RecoveryStep = "none" | "replan" | "sidestep" | "backup" | "room" | "detour" | "open" | "relocate";
export const STEPS: RecoveryStep[] = ["none", "replan", "sidestep", "backup", "room", "detour", "open", "relocate"];
const LOOK = .5, SLOW = .3;
/** Seconds stuck at which each step begins. */
const AFTER = [0, .5, 1, 1.7, 2.6, 3.4, 5, 14];

export const newRecovery = () => ({ x: 0, z: 0, time: 0, step: 0, stuckFor: 0, until: 0, dirX: 0, dirZ: 0 });

/**
 * Call every frame. `wants` is the speed it means to walk at. Returns the step to take this moment, or "none".
 * Progress is measured over half a second, so sliding along a wall and back does not count as walking.
 */
export function watchProgress(e: Fighter, mind: Mind, wants: number, dt: number): RecoveryStep {
  const r = mind.stuck, p = e.mesh.position;
  if (wants < .4) { r.time = 0; r.x = p.x; r.z = p.z; r.stuckFor = Math.max(0, r.stuckFor - dt); if (!r.stuckFor) r.step = 0; return "none"; }
  if (!r.time) { r.x = p.x; r.z = p.z; }
  r.time += dt;
  if (r.time < LOOK) return "none";
  const moved = Math.hypot(p.x - r.x, p.z - r.z), span = r.time;
  r.x = p.x; r.z = p.z; r.time = 0;
  if (moved > wants * span * SLOW) { r.stuckFor = Math.max(0, r.stuckFor - span * 4); if (!r.stuckFor) r.step = 0; return "none"; }
  r.stuckFor += span;
  let step = r.step; while (step + 1 < AFTER.length && r.stuckFor >= AFTER[step + 1]) step++;
  // The last steps repeat until one of them works.
  if (step === r.step && step < 5) return "none";
  r.step = step;
  return STEPS[step];
}

/** The way out for a step that means walking somewhere: a direction with room, held for a moment. */
export function wayOut(e: Fighter, step: RecoveryStep, towards: Point, world: Room): Point | null {
  const p = e.mesh.position, ahead = Math.atan2(towards.z - p.z, towards.x - p.x), hand = world.random() < .5 ? 1 : -1;
  const turns = step === "sidestep" ? [1.4, -1.4, 1, -1] : step === "backup" ? [Math.PI, 2.5, -2.5, 1.9, -1.9] : [.8, -.8, 1.6, -1.6, 2.4, -2.4, Math.PI];
  const far = step === "sidestep" ? 1.3 : step === "backup" ? 1.8 : 3.5;
  for (const t of turns) {
    const a = ahead + t * hand, x = p.x + Math.cos(a) * far, z = p.z + Math.sin(a) * far;
    if (world.open(x, z)) return { x, z };
  }
  return world.nearestOpen(p.x, p.z);
}
