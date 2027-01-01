// The electrocution as a film, for somebody playing alone (asked for: "like a zack snyder ... enemies dying in slow motion then revamp to
// normal, and some nice camera angles"). Everybody's times come from here: when what is struck, how fast the arena runs (`rate`), and which
// shot it is. There are two clocks: the film's (seconds as you watch them; camera, sound) and the arena's (`world`; bodies, sparks, bolts).
// The rule of every slow shot: it happens at full speed, time catches on it, the body hangs, and time lets go before it lands.
// No three.js. The sounds (storm_* in build-things.py) are cut to HIT and LAST. In co-op nothing of this runs: see STORM in grid_storm.ts.
import { linkBodies, type Link } from "./grid_storm";

/** One death, from the cut: struck, time caught, held until, back to speed by, next cut. */
export const HIT = { strike: .36, caught: .46, hold: 1.5, back: 1.72, seconds: 2.25 };
/** The last blow, from the cut: a breath, struck, caught, held until, back to speed by, next cut. */
export const LAST = { strike: .5, caught: .62, hold: 2.5, back: 2.8, seconds: 3.7 };
export const SLOW = { hit: .15, last: .12, strike: .2 };
/** How fast a thrown body leaves the ground, metres a second. Gravity does the rest, so that it is highest while time is held. */
export const THROW = { up: 4.3, along: 3.1, gravity: 9.8 };
const OPEN = { run: .3, strike: 1.95, caught: 2.06, hold: 2.85, back: 3.05, web: 3.3, linked: 4.25, seconds: 4.55 };

export type ShotKind = "run" | "strike" | "wide" | "hit" | "last" | "home";
export interface Shot { kind: ShotKind; at: number; /** Which death, and which way of filming it. */ index: number }
export interface StormPlan { run: number; strike: number; web: number; linked: number; hush: number; end: number; ended: number; home: number; seconds: number }
export interface StormFilm extends StormPlan { shots: Shot[]; rate(t: number): number; world(t: number): number; shot(t: number): Shot; links(bodies: Array<{ x: number; z: number }>, crane: { x: number; z: number }, heroes: number[]): Link[] }

/** `heroes`: how many die in a shot of their own. */
export function createStormFilm(heroes: number): StormFilm {
  const shots: Shot[] = [{ kind: "run", at: OPEN.run, index: 0 }, { kind: "strike", at: OPEN.strike - .12, index: 0 }, { kind: "wide", at: OPEN.hold + .25, index: 0 }];
  const keys: Array<[number, number]> = [[0, 1], [OPEN.strike + .03, 1], [OPEN.caught, SLOW.strike], [OPEN.hold, SLOW.strike], [OPEN.back, 1]];
  let at = OPEN.seconds;
  const struck: number[] = [];
  for (let i = 0; i < heroes; i++, at += HIT.seconds) {
    shots.push({ kind: "hit", at, index: i }); struck.push(at + HIT.strike);
    keys.push([at, 1], [at + HIT.strike + .03, 1], [at + HIT.caught, SLOW.hit], [at + HIT.hold, SLOW.hit], [at + HIT.back, 1.25], [at + HIT.seconds, 1]);
  }
  shots.push({ kind: "last", at, index: 0 });
  const end = at + LAST.strike, cut = at + LAST.seconds;
  keys.push([at, 1], [end + .04, 1], [at + LAST.caught, SLOW.last], [at + LAST.hold, SLOW.last], [at + LAST.back, 1.2], [cut, 1]);
  const rate = (t: number) => {
    for (let i = keys.length - 1; i >= 0; i--) if (t >= keys[i][0]) {
      const [t0, a] = keys[i], [t1, b] = keys[i + 1] ?? [t0 + 1, a], k = t1 > t0 ? Math.min(1, (t - t0) / (t1 - t0)) : 1;
      return a + (b - a) * k * k * (3 - 2 * k);
    }
    return 1;
  };
  const STEP = 1 / 240, sums = [0], seconds = cut + .35;
  for (let t = 0; t < seconds + 1; t += STEP) sums.push(sums[sums.length - 1] + rate(t + STEP / 2) * STEP);
  return {
    run: OPEN.run, strike: OPEN.strike, web: OPEN.web, linked: OPEN.linked, hush: at, end, ended: end + .07, home: cut, seconds, shots, rate,
    /** Seconds the arena has lived through by `t`. */
    world(t) { const i = Math.min(sums.length - 2, Math.max(0, t / STEP)), n = Math.floor(i); return sums[n] + (sums[n + 1] - sums[n]) * (i - n); },
    shot(t) { let now = shots[0]; for (const s of shots) if (t >= s.at) now = s; return now; },
    links(bodies, crane, heroes) {
      const out = linkBodies(bodies, crane, this);
      heroes.forEach((who, i) => { out[who].end = struck[i]; });
      return out;
    },
  };
}
