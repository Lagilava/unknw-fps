// What losing someone does to a squad. Not grief: a network losing a node, and people with a job losing their foreman.

import type { Fighter, Kind, Point } from "./types";
import { flat } from "./types";

export interface Morale {
  /** Until when the squad has no plan: everyone for themselves, slower to notice, no attacks timed together. */
  brokenUntil: number;
  /** Until when those left take fewer risks. */
  waryUntil: number;
  losses: number;
}
export const newMorale = (): Morale => ({ brokenUntil: 0, waryUntil: 0, losses: 0 });

export interface Loss { kind: Kind; at: Point; leader: boolean }

/** Applies one death. Returns true when the roles have to be dealt again at once. */
export function takeLoss(morale: Morale, loss: Loss, left: Fighter[], now: number): boolean {
  morale.losses++;
  if (loss.leader) {
    // The Warden runs the link; without it the others go quiet for a while. A foreman's crew finds its feet sooner.
    morale.brokenUntil = now + (loss.kind === "warden" ? 5.5 : 3);
    morale.waryUntil = morale.brokenUntil + 2;
  } else if (loss.kind !== "zombie") morale.waryUntil = Math.max(morale.waryUntil, now + 2.5);
  for (const e of left) {
    const mind = e.mind!, near = flat(e.mesh.position, loss.at);
    // The dead come at a fresh body's noise; people duck; the drones only recount.
    if (mind.kind === "zombie" && near < 12) { mind.rhythm = 1; mind.rhythmIn = 1.6; }
    if (mind.kind === "clone" && near < 7) mind.pinned = Math.min(1, mind.pinned + .55);
  }
  return true;
}

export const broken = (m: Morale, now: number) => now < m.brokenUntil;
export const wary = (m: Morale, now: number) => now < m.waryUntil;
