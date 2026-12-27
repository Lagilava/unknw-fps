// What your own face does in the game's cutscenes: waking on the deck in the intro, and the moment the lights go in each blackout.
// Only the shots that show the face are written here. The expressions are recordings of actors (face_clips.ts); this says which one
// plays when, and adds the lids, the eyes and the turn of the head. Nobody is told what to feel by it: no smiles, no mugging.
// The cutscenes play as recorded films, so a change here is only seen once the film has been recorded again (CLAUDE.md).
import { clamp, ease } from "./body_rig";
import type { FaceTake } from "./face";

export interface Moment {
  /** How far shut the lids are, 0 to 1. */
  lids: number;
  /** Where the eyes look: radians to their own left, and down. */
  eyesLeft: number; eyesDown: number;
  /** How the head turns from where the body holds it, in radians: chin up, to its left, ear to its left shoulder. */
  up: number; left: number; tip: number;
}
type Key = [at: number, change: Partial<Moment>];
/** Plays a recording from `from` to `to`; `skip` seconds into it, `power` strong. */
interface Take { kind: FaceTake["kind"]; from: number; to: number; skip?: number; power?: number }
interface Act { from: number; to: number; takes: Take[]; keys: Key[] }

const STILL: Moment = { lids: 0, eyesLeft: 0, eyesDown: 0, up: 0, left: 0, tip: 0 };

/** By the wave the cutscene opens; 1 is the intro. Seconds are the cutscene's own. */
const ACTS: Record<number, Act> = {
  // Comes to on hands and knees, finds the head, sees where this is. The next shot is what you saw.
  1: { from: 17.4, to: 19.7, takes: [{ kind: "dread", from: 18.25, to: 19.7, skip: .25 }], keys: [
    [17.4, { lids: 1 }], [18.1, { lids: 1 }], [18.32, { lids: .45, eyesDown: .2 }], [18.42, { lids: .8 }], [18.62, { lids: 0, eyesDown: .1 }],
    [18.0, { up: 0, left: 0 }], [18.85, { up: .95, left: .16, tip: .10 }], [18.9, { eyesLeft: 0, eyesDown: 0 }], [18.96, { eyesLeft: -.26 }], [19.3, { eyesLeft: -.26 }], [19.35, { eyesLeft: .06, eyesDown: -.05 }], [19.6, { up: 1.05, left: .05, tip: .04 }]] },
  // Down the sights when the power stutters: looks up at the lamps, is afraid, then sets the jaw.
  10: { from: 4.3, to: 8, takes: [{ kind: "alarm", from: 5.02, to: 7.0 }, { kind: "resolve", from: 6.8, to: 8, power: 1 }], keys: [
    [4.3, {}], [5.02, {}], [5.12, { eyesDown: -.2, eyesLeft: -.2 }], [5.4, { up: .20, left: -.14 }], [5.62, { eyesLeft: .24 }], [5.68, { lids: 0 }], [5.76, { lids: 1 }], [5.86, { lids: 0 }], [6.0, { left: .16, eyesLeft: .24 }],
    [6.3, { up: .06, eyesDown: 0, eyesLeft: .1 }], [6.72, { lids: 0 }], [6.8, { lids: 1 }], [6.92, { lids: 0 }], [7.1, { up: -.04, left: 0, eyesLeft: 0 }]] },
  // The show did this on purpose. Watches the last lamp go, then understands.
  20: { from: 10.4, to: 13.4, takes: [{ kind: "alarm", from: 10.4, to: 11.9, skip: .3, power: .7 }, { kind: "resolve", from: 11.7, to: 13.4 }], keys: [
    [10.4, { eyesDown: -.2, up: .22, eyesLeft: .12 }], [11.2, { up: .16, eyesLeft: -.16 }], [11.5, { lids: 0 }], [11.58, { lids: 1 }], [11.7, { lids: 0, eyesDown: .05 }], [12.1, { up: 0, eyesLeft: 0 }]] },
  // Rain and flashes, and something moving in them.
  30: { from: 7.5, to: 10.1, takes: [{ kind: "dread", from: 7.5, to: 9.4, skip: .5 }, { kind: "alarm", from: 9.2, to: 10.1, skip: .3 }], keys: [
    [7.5, { eyesLeft: -.15 }], [8.0, { up: .10, left: -.10 }], [8.3, { eyesLeft: .25 }], [8.42, { lids: 1 }], [8.55, { lids: 0 }], [8.8, { left: .20 }], [9.3, { eyesLeft: -.05 }], [9.7, { left: .05, up: .04 }]] },
  // They have come right up to the edge of the light.
  40: { from: 10.3, to: 12.3, takes: [{ kind: "alarm", from: 10.3, to: 11.5, skip: .2 }, { kind: "resolve", from: 11.2, to: 12.3 }], keys: [
    [10.3, { eyesLeft: -.25, left: -.12 }], [10.8, { eyesLeft: -.25 }], [10.85, { eyesLeft: .25 }], [11.15, { left: .14 }], [11.2, { lids: 0 }], [11.27, { lids: 1 }], [11.38, { lids: 0, eyesLeft: 0 }], [11.7, { left: 0 }]] },
};

const names = Object.keys(STILL) as (keyof Moment)[];
/** What the face is doing `t` seconds into the cutscene before `wave`, or null in a shot that does not show it. */
export function actingAt(wave: number, t: number): (Moment & { takes: FaceTake[] }) | null {
  const act = ACTS[wave];
  if (!act || t < act.from || t > act.to) return null;
  const now: any = { ...STILL };
  for (const name of names) {
    // Each part has its own keys, so the eyes can go somewhere while the head is still on its way.
    let before: number | null = null, value = 0, after: number | null = null, next = 0;
    for (const [at, change] of act.keys) {
      const v = change[name]; if (v === undefined) continue;
      if (at <= t && (before === null || at >= before)) { before = at; value = v; }
      if (at > t && (after === null || at < after)) { after = at; next = v; }
    }
    now[name] = after === null ? value : before === null ? (after - act.from > .01 ? next * ease((t - act.from) / (after - act.from)) : next) : value + (next - value) * ease((t - before) / (after - before));
  }
  now.takes = act.takes.filter(take => t >= take.from && t <= take.to).map(({ kind, from, to, skip = 0, power = 1 }) =>
    ({ kind, seconds: t - from + skip, share: power * (from <= act.from ? 1 : ease((t - from) / .24)) * (to >= act.to ? 1 : clamp((to - t) / .2, 0, 1)) }));
  return now;
}
/** The cutscenes that have a face in them, for the tests. */
export const ACTED = Object.keys(ACTS).map(Number);
export const actSpan = (wave: number) => [ACTS[wave].from, ACTS[wave].to] as const;
