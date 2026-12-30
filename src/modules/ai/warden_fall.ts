// The moment a Warden falls: everyone it was leading shows it at once, each kind in its own way, so a player who shoots
// the leader first sees what that did. Nothing here changes health, damage or speed.
//
//   drones    cut      the line to the Warden goes dead: they drop what they were casting and hang there
//   crew      call     the nearest one shouts to the others, then runs too
//             flee     drops everything and runs for cover
//             wild     holds the trigger and hits nothing
//   zombies   lift     stop, and lift their heads
//             rush     then all of them come at once, with nobody telling them how

import type { Fighter, Point } from "./types";
import { flat } from "./types";

export type ShockAct = "cut" | "call" | "flee" | "wild" | "lift" | "rush";
/** In this order in the co-op snapshot. */
export const SHOCK_ACTS: ShockAct[] = ["cut", "call", "flee", "wild", "lift", "rush"];
export interface Shock { steps: Array<{ act: ShockAct; from: number; until: number }>; until: number }

export const FALL = {
  /** Others this near who have no Warden of their own feel it too, metres. */
  reach: 14,
  /** Nobody answers sooner than the first, nobody later than the second. */
  soonest: .1, latest: .5,
  cut: 3.4, call: 1.05, flee: 3.6, wild: 2.8, lift: 1.25, rush: 4,
};

/** Deals everyone a part. `near` is all who feel it. */
export function dealShock(near: Fighter[], at: Point, now: number, random: () => number): void {
  const crew: Fighter[] = [], far = (e: Fighter) => flat(e.mesh.position, at);
  const play = (e: Fighter, ...acts: Array<[ShockAct, number]>) => {
    let t = now + Math.min(FALL.latest, FALL.soonest + far(e) * .018 + random() * .12);
    const steps = acts.map(([act, seconds]) => ({ act, from: t, until: t += seconds }));
    e.mind!.shock = { steps, until: t };
  };
  for (const e of near) {
    const kind = e.mind!.kind;
    if (kind === "clone") crew.push(e);
    else if (kind === "zombie") play(e, ["lift", FALL.lift], ["rush", FALL.rush]);
    else if (kind !== "warden") play(e, ["cut", FALL.cut]);
  }
  crew.sort((a, b) => far(a) - far(b));
  crew.forEach((e, i) => {
    if (crew.length > 1 && i === 0) play(e, ["call", FALL.call], ["flee", FALL.flee]);
    else if (i === 3 || i === 6) play(e, ["wild", FALL.wild]);
    else play(e, ["flee", FALL.flee]);
  });
}

/** What it is in the middle of, or null. */
export function shockNow(shock: Shock | null | undefined, now: number): ShockAct | null {
  if (!shock || now >= shock.until) return null;
  for (const s of shock.steps) if (now >= s.from && now < s.until) return s.act;
  return null;
}
/** It has a part to play now or in a moment: no new orders until that is over. */
export const shocked = (shock: Shock | null | undefined, now: number) => !!shock && now < shock.until;
