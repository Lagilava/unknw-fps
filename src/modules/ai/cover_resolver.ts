// Places to stand: worked out once per patch of ground, then only looked up. Every spot knows on which sides something
// solid stands next to it, so "does this cover me from there" is one bit and not a ray.

import type { Point, World } from "./types";
import { flat } from "./types";

const TILE = 8, SIDES = 16, REACH = 1.35;
export interface Spot extends Point {
  /** Bit per side with something at least waist high, and with something you cannot see over. */
  low: number; high: number;
  /** Walls on two opposite sides a few metres off: a way through that one body can hold. */
  narrow: boolean;
}
export interface Wish {
  /** Nothing nearer than this will do: someone who runs has to be seen running. */
  least?: number;
  /** And they never run at, or past, what they run from. */
  away?: boolean;
  from: Point; threat: Point;
  /** Best distance from the threat, and how far it may be wrong. */
  range: number; slack: number;
  /** Farthest it will walk. */
  walk: number;
  cover: number; sight: number; narrow?: number;
  /** Preferred bearing from the threat, and how much it matters. */
  bearing?: number; turn?: number;
  /** Keep clear of the line between friends and the threat. */
  friends?: Point[];
}
export interface Pick extends Point { low: boolean; covered: boolean; score: number; peek: Point | null }

const sideOf = (from: Point, to: Point) => Math.round(Math.atan2(to.z - from.z, to.x - from.x) / (Math.PI * 2) * SIDES + SIDES) % SIDES;

export function createCoverResolver(world: World) {
  const tiles = new Map<string, Spot[]>(), asked: Array<{ tx: number; tz: number; row: number; spots: Spot[] }> = [], taken = new Map<object, Point & { until: number }>();
  let surveyed = 0, looks = 0;

  /** Looks at one row of a patch. */
  function look(tx: number, tz: number, row: number, spots: Spot[]) {
    for (let ix = 0; ix < TILE; ix++) {
      const x = tx * TILE + ix + .5, z = tz * TILE + row + .5;
      if (!world.open(x, z)) continue;
      let low = 0, high = 0, walls = 0;
      for (let s = 0; s < SIDES; s++) {
        const a = s / SIDES * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), h = Math.max(world.height(x + c * REACH, z + n * REACH), world.height(x + c, z + n));
        if (h >= .85) low |= 1 << s;
        if (h >= 1.6) high |= 1 << s;
        if (s % 2 === 0 && world.height(x + c * 3, z + n * 3) > 1.6) walls |= 1 << (s / 2);
      }
      const narrow = (walls & (walls >> 4) & 15) !== 0;
      // Open ground is thinned out: one spot in four is enough to stand on.
      if (low || narrow || (ix % 2 === 0 && row % 2 === 0)) spots.push({ x, z, low, high, narrow });
    }
  }
  /** Works through the patches somebody asked for, a row per call, so no frame pays for a whole one. */
  function work(rows = 1) {
    while (rows-- > 0 && asked.length) {
      const job = asked[0];
      look(job.tx, job.tz, job.row++, job.spots);
      if (job.row === TILE) { asked.shift(); tiles.set(job.tx + "," + job.tz, job.spots); surveyed++; }
    }
  }
  function survey(tx: number, tz: number): Spot[] {
    const known = tiles.get(tx + "," + tz);
    if (known) return known;
    if (!asked.some(j => j.tx === tx && j.tz === tz)) asked.push({ tx, tz, row: 0, spots: [] });
    return [];
  }

  /** The best free spot for `who`, or null. At most `rays` lines of sight are drawn, for the leading few. */
  function find(who: object, wish: Wish, now: number, rays = 4): Pick | null {
    const { from, threat } = wish, best: Array<{ spot: Spot; score: number; covered: boolean; low: boolean }> = [];
    const r = Math.min(wish.walk, 22), x0 = Math.floor((from.x - r) / TILE), x1 = Math.floor((from.x + r) / TILE), z0 = Math.floor((from.z - r) / TILE), z1 = Math.floor((from.z + r) / TILE);
    // Walking there must not lead past the threat.
    const tx = threat.x - from.x, tz = threat.z - from.z, away = Math.hypot(tx, tz) || 1;
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) for (const spot of survey(gx, gz)) {
      const walk = flat(spot, from);
      if (walk > r || walk < (wish.least || 0)) continue;
      const range = flat(spot, threat), wrong = Math.abs(range - wish.range);
      if (range < 2.5 || wrong > wish.slack * 1.5) continue;
      const side = 1 << sideOf(spot, threat), covered = (spot.low & side) !== 0;
      const along = ((spot.x - from.x) * tx + (spot.z - from.z) * tz) / away, past = along > away * .8 && walk > 4;
      if (wish.away && along > 1.5) continue;
      let score = -wrong / wish.slack - walk * .055 + (covered ? wish.cover : 0) + (spot.narrow ? wish.narrow || 0 : 0) - (past ? 1.6 : 0);
      if (wish.turn) score += wish.turn * Math.cos(Math.atan2(spot.z - threat.z, spot.x - threat.x) - (wish.bearing || 0));
      if (wish.friends) for (const f of wish.friends) {
        const d = flat(f, spot); if (d < 3.2) score -= (3.2 - d) * .7;
        // In a friend's line of fire.
        const fx = threat.x - f.x, fz = threat.z - f.z, len = Math.hypot(fx, fz) || 1, t = ((spot.x - f.x) * fx + (spot.z - f.z) * fz) / len;
        if (t > 1 && t < len && Math.abs((spot.x - f.x) * fz - (spot.z - f.z) * fx) / len < 1) score -= .5;
      }
      for (const [other, at] of taken) if (other !== who && at.until > now && flat(at, spot) < 1.9) score -= 3;
      if (best.length < rays || score > best[best.length - 1].score) {
        best.push({ spot, score, covered, low: covered && (spot.high & side) === 0 });
        best.sort((a, b) => b.score - a.score); if (best.length > rays) best.pop();
      }
    }
    let pick: Pick | null = null;
    for (const { spot, score, covered, low } of best) {
      let sees = false, peek: Point | null = null, total = score;
      if (wish.sight) {
        looks++; sees = world.clear(spot.x, spot.z, threat.x, threat.z);
        if (!sees && covered) {
          // Behind something tall: a step to one side to shoot from.
          const a = Math.atan2(threat.z - spot.z, threat.x - spot.x) + Math.PI / 2;
          for (const s of [1.2, -1.2, 2, -2]) {
            const at = { x: spot.x + Math.cos(a) * s, z: spot.z + Math.sin(a) * s };
            if (!world.open(at.x, at.z)) continue;
            looks++; if (world.clear(at.x, at.z, threat.x, threat.z)) { peek = at; break; }
          }
        }
        total += sees || peek ? wish.sight : 0;
      }
      if (!pick || total > pick.score) pick = { x: spot.x, z: spot.z, low, covered, score: total, peek };
    }
    return pick;
  }

  return {
    find,
    reserve(who: object, at: Point, until: number) { taken.set(who, { x: at.x, z: at.z, until }); },
    release(who: object) { taken.delete(who); },
    /** Is there something solid beside this place, on the side of the threat? */
    covers(at: Point, threat: Point): boolean {
      const a = Math.atan2(threat.z - at.z, threat.x - at.x);
      return world.height(at.x + Math.cos(a) * REACH, at.z + Math.sin(a) * REACH) >= .85;
    },
    reset() { taken.clear(); },
    work,
    /** Solid things moved: forget the ground too. */
    forget() { tiles.clear(); asked.length = 0; taken.clear(); },
    taken, stats: () => ({ tiles: surveyed, looks }),
  };
}
