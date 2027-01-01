// The Seraph's teleport, as a hunt. It used to hop to your side and do nothing there: in 54 simulated jumps not one hurt
// anybody, so nobody had to care. Now it goes, and for a moment there is nothing at all; it stands somewhere you can see it,
// looking at you; it goes again; and the next place is behind you, with its blade drawn.
//
//   vanish   comes apart where it stands: break its stance now and the hunt is off
//   gone     nothing to see or hit. Sparks run over the floor towards the next place
//   stare    there, in front of you, still
//   strike   behind you, blade back. The marked ring fills, then it cuts: step out of it, roll, or shoot first
//   spent    it has to gather itself and stands still. That is the player's turn
//
// Pure and host only; three_fps_game.ts shows it, and guests read it off `phaseOut` (see GONE, LAST).

import type { Point, Target } from "./types";
import { wrap } from "./types";

export const HUNT = {
  vanish: .36, again: .22, gone: .5, last: .8, stare: .55, strike: .48, spent: .9,
  /** Metres its blade reaches round it, and how far behind the player it comes out. */
  reach: 3.3, near: 2.4, far: 2.9,
  /** Metres it comes down from its usual height, where it stares and where it strikes: eye to eye, not a skirt over your head. */
  low: 1.1, down: 2.1,
  /** Where it lets itself be seen: metres away, and radians off the middle of the view. */
  show: [6.5, 10.5] as [number, number], aside: [.2, .55] as [number, number],
  /** Seconds of the player's running it reckons with. */
  lead: .35,
  rest: 4.5, farthest: 26, spark: .13,
};
/** What `phaseOut` says: 1 coming apart, GONE not there, LAST not there and about to come out behind somebody. */
export const GONE = 2, LAST = 3;
export type HuntStage = "vanish" | "gone" | "stare" | "strike" | "spent";
export interface Hunt { stage: HuntStage; left: number; shows: number; from: Point; to: Point; last: boolean; sparkIn: number }
export interface Ground { open(x: number, z: number): boolean; sees(x: number, z: number, tx: number, tz: number): boolean; random(): number }

/** How often it shows itself first: one look early on, now and then none at all, up to two in later weeks. */
export function shows(wave: number, random: () => number) {
  const r = random();
  return r < .2 ? 0 : wave >= 8 && r > .6 ? 2 : 1;
}
export const startHunt = (at: Point, times: number): Hunt =>
  ({ stage: "vanish", left: HUNT.vanish, shows: times, from: { x: at.x, z: at.z }, to: { x: at.x, z: at.z }, last: false, sparkIn: 0 });

/** The way the target looks, or the way from the drone to it when nobody knows. */
const facing = (t: Target, from: Point) => t.look ? Math.atan2(t.look.dirZ, t.look.dirX) : Math.atan2(from.z - t.z, from.x - t.x);

export function placeToShow(t: Target, from: Point, g: Ground): Point | null {
  const way = facing(t, from), [near, far] = HUNT.show, [a, b] = HUNT.aside;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1, off = (a + g.random() * (b - a)) * (i < 8 ? 1 : 1.6), r = (near + g.random() * (far - near)) * (i < 8 ? 1 : .75);
    const x = t.x + Math.cos(way + side * off) * r, z = t.z + Math.sin(way + side * off) * r;
    if (Math.hypot(x - from.x, z - from.z) > 3 && g.open(x, z) && g.sees(x, z, t.x, t.z)) return { x, z };
  }
  return null;
}
/** Right behind them; only if there is no room there, further round to the side. */
export function placeToStrike(t: Target, from: Point, g: Ground): Point | null {
  const way = facing(t, from) + Math.PI, px = t.x + (t.vx || 0) * HUNT.lead, pz = t.z + (t.vz || 0) * HUNT.lead;
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1, off = (i >> 1) * .17 + g.random() * .15, r = HUNT.near + g.random() * (HUNT.far - HUNT.near);
    const x = px + Math.cos(way + side * off) * r, z = pz + Math.sin(way + side * off) * r;
    if (Math.hypot(x - t.x, z - t.z) > 1.3 && g.open(x, z) && g.sees(x, z, t.x, t.z)) return { x, z };
  }
  return null;
}

/** What just began: the game moves it, hides or shows it, and makes the noise. "cut" is the moment the blade comes round. */
export type HuntEvent = "gone" | "stare" | "vanish" | "strike" | "cut" | "over" | null;
export function stepHunt(h: Hunt, t: Target, g: Ground, dt: number): HuntEvent {
  h.left -= dt;
  if (h.left > 0) return null;
  const enter = (stage: HuntStage, seconds: number) => { h.stage = stage; h.left = seconds; };
  switch (h.stage) {
    case "vanish": {
      h.from = h.to;
      const show = h.shows > 0 ? placeToShow(t, h.from, g) : null;
      const place = show ?? placeToStrike(t, h.from, g);
      h.shows = show ? h.shows - 1 : 0; h.last = !show; h.sparkIn = 0;
      if (!place) { enter("spent", .3); return "over"; }        // no room anywhere: it thinks better of it
      h.to = place; enter("gone", h.last ? HUNT.last : HUNT.gone);
      return "gone";
    }
    case "gone":
      if (h.last) { enter("strike", HUNT.strike); return "strike"; }
      enter("stare", HUNT.stare); return "stare";
    case "stare": enter("vanish", HUNT.again); return "vanish";
    case "strike": enter("spent", HUNT.spent); return "cut";
    default: return "over";
  }
}
/** 0..1 from the old place to the new one while it is gone. */
export const travelled = (h: Hunt) => h.stage === "gone" ? 1 - Math.max(0, h.left) / (h.last ? HUNT.last : HUNT.gone) : 1;
/** Radians between the way the target looks and where the drone comes out; over 1.57 is behind. */
export const behind = (t: Target, at: Point) => Math.abs(wrap(Math.atan2(at.z - t.z, at.x - t.x) - facing(t, at)));
