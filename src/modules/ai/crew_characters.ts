// The six workers fight like six people. Health, damage and top speed are the same for all of them, and so are the
// rounds they fire a second: only what they choose to do differs, so a player learns to know them by it.
//
//   foreman        stays back and gives the orders. Shot, the others lose their heads for a moment
//   rigger         the one who is sent round the side, and dives when aimed at
//   groundworker   walks straight at you and does not care who is aiming at him
//   welder         plants himself and keeps your head down with long bursts
//   sprayer        nervous: short panicky bursts, first to dive
//   carpenter      careful: one shot at a time from behind something, steps aside when aimed at

import type { Fighter } from "./types";

export interface Character {
  /** Who is sent round the side first; -1 never goes. */
  flanks: number;
  /** What he does when the crosshair stays on him, and after how many seconds. */
  dodges: "step" | "dive" | null; notices: number;
  /** Rounds in one press of the trigger, seconds between presses, and how far they scatter. */
  burst: [number, number]; pause: number; scatter: number;
}
const PLAIN: Character = { flanks: 1, dodges: "step", notices: .62, burst: [1, 2], pause: .9, scatter: 1 };
export const CHARACTERS: Record<string, Character> = {
  foreman:      { flanks: -1, dodges: "step", notices: .62, burst: [1, 2], pause: .9, scatter: 1 },
  rigger:       { flanks: 0, dodges: "dive", notices: .62, burst: [2, 2], pause: 1.2, scatter: 1 },
  groundworker: { flanks: -1, dodges: null, notices: 9, burst: [2, 3], pause: 1.5, scatter: 1.05 },
  welder:       { flanks: -1, dodges: null, notices: 9, burst: [5, 6], pause: 3, scatter: 1.1 },
  sprayer:      { flanks: 1, dodges: "dive", notices: .5, burst: [3, 4], pause: 2, scatter: 1.2 },
  carpenter:    { flanks: 2, dodges: "step", notices: .62, burst: [1, 1], pause: .72, scatter: .9 },
};
export const characterOf = (e: Fighter): Character => CHARACTERS[e.trade as string] || PLAIN;
