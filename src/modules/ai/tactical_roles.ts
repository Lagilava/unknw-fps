// Who does what in a squad, and where that sends them. A role is held for a few seconds, so nobody dithers, and dealt
// again at once when something happens.

import type { Fighter, Mind, Order, Point, Role, Target, World } from "./types";
import type { Habits } from "./player_habits";
import type { createCoverResolver, Wish } from "./cover_resolver";
import { flat } from "./types";
import { shocked } from "./warden_fall";
import { busy } from "./squad_calls";
import { characterOf } from "./crew_characters";

export interface Situation {
  now: number; target: Point; velocity: Point; habits: Habits;
  /** Someone sees the target or did a moment ago. */
  hot: boolean; broken: boolean; wary: boolean; lastOne: boolean;
  leader: Fighter | null; members: Fighter[];
  /** Bearing from the target to the middle of the squad: the side the attack comes from. */
  front: number;
}

/** Seconds a role is kept, at least and at most. */
const HOLD: Record<Role, [number, number]> = {
  leader: [9, 14], assault: [3.5, 6], flanker: [6, 9], suppressor: [4.5, 7.5], defender: [4.5, 7], disruptor: [7, 11], hunter: [4, 7], reserve: [3, 5],
};
export const newOrder = (role: Role = "assault"): Order => ({ role, since: 0, until: 0, point: null, arrived: false, hide: false, low: false, why: "" });

/** More than this many bodies pushing at one player only get in each other's way. */
const FRONT_LINE = 6;

function pickRole(e: Fighter, mind: Mind, s: Situation, taken: Record<Role, number>): Role {
  const chase = s.habits.leaving > .5 || !s.hot;
  if (s.lastOne) return "hunter";
  switch (mind.kind) {
    case "warden": return e === s.leader ? "leader" : "defender";
    case "cherub": return "disruptor";
    case "seraph": return chase ? "hunter" : "flanker";
    case "zombie": return taken.assault < FRONT_LINE ? taken.flanker < 1 + s.members.length / 3 && Math.abs(mind.lane) > .45 ? "flanker" : "assault" : "reserve";
  }
  // The crew. How hurt someone is never changes their role: nobody falls back because of it.
  if (e === s.leader) return "leader";
  if (e.trade === "groundworker") return "assault";                 // straight at you, whatever the others do
  if (e.trade === "welder") return "suppressor";
  if (chase && taken.hunter < 2) return "hunter";
  const flankers = s.habits.still > .55 || s.habits.hidden > .55 ? 2 : 1, off = Math.sin(Math.atan2(e.mesh.position.z - s.target.z, e.mesh.position.x - s.target.x) - s.front);
  if (!taken.suppressor && mind.sees) return "suppressor";
  if (e.trade === "foreman") return "suppressor";
  if (taken.flanker < flankers && firstToFlank(e, s) && !s.wary && (Math.abs(off) > .3 || taken.suppressor)) return "flanker";
  if (taken.suppressor < 2 && (s.habits.close > .5 || s.wary)) return "suppressor";
  return taken.assault <= taken.suppressor ? "assault" : "suppressor";
}

/** Is there nobody better at it who could go? */
function firstToFlank(e: Fighter, s: Situation): boolean {
  const own = characterOf(e).flanks;
  return own >= 0 && !s.members.some(m => m !== e && m.mind!.kind === "clone" && m !== s.leader && m.mind!.order.role !== "flanker" && characterOf(m).flanks >= 0 && characterOf(m).flanks < own);
}

/** Deals roles to those whose time is up, or to all of them when `again`. */
export function dealRoles(s: Situation, again: boolean, world: World): void {
  const taken = { leader: 0, assault: 0, flanker: 0, suppressor: 0, defender: 0, disruptor: 0, hunter: 0, reserve: 0 } as Record<Role, number>, due: Fighter[] = [];
  for (const e of s.members) {
    const o = e.mind!.order;
    if (shocked(e.mind!.shock, s.now)) { taken[o.role]++; continue; }                         // still taking in what happened
    if (busy(e.mind!, s.now)) { taken[o.role]++; continue; }                                // in the middle of something
    if (again && o.role !== "defender" || s.now >= o.until || (e === s.leader) !== (o.role === "leader")) due.push(e); else taken[o.role]++;
  }
  for (const e of due) {
    const mind = e.mind!, role = pickRole(e, mind, s, taken), o = mind.order, [least, most] = HOLD[role];
    taken[role]++;
    if (role !== o.role) { o.point = null; o.arrived = false; o.hide = false; o.since = s.now; mind.thinkIn = Math.min(mind.thinkIn, world.random() * .3); }
    o.role = role; o.until = s.now + least + world.random() * (most - least);
  }
}

/** Where a role sends someone right now, or null to fight as its kind does by itself. */
export function wishFor(e: Fighter, mind: Mind, s: Situation): Wish | null {
  const { role } = mind.order, from = e.mesh.position, d = flat(from, s.target), friends: Point[] = [];
  for (const m of s.members) if (m !== e) friends.push(m.mind!.order.point || m.mesh.position);
  // A target that is running: aim for where it will be.
  const ahead = Math.min(1.3, d / 9) * (s.habits.sprint > .3 ? 1 : .4), threat = { x: s.target.x + s.velocity.x * ahead, z: s.target.z + s.velocity.z * ahead };
  const base = { from, threat, friends }, side = mind.slot % 2 ? 1 : -1;
  if (mind.kind === "zombie" || !s.hot && role !== "defender" || d > 34) return null;
  // Alone, or cut off, a drone simply comes. And nobody holds a place from which there is nothing to see.
  if ((s.broken || s.lastOne) && mind.kind !== "clone" || s.now < mind.pushUntil && role !== "defender") return null;
  if (mind.kind === "warden") {
    if (role === "leader") {
      // Its own ground: a way through it can hold, between the target and whoever is worst off.
      let bearing = s.front, worst = .6;
      for (const m of s.members) { const left = m.hp / Math.max(1, m.maxHp); if (m !== e && left < worst) { worst = left; bearing = Math.atan2(m.mesh.position.z - s.target.z, m.mesh.position.x - s.target.x); } }
      return { ...base, range: s.habits.close > .5 ? 11 : 10, slack: 3.2, walk: 14, cover: 0, sight: 1.6, narrow: .9, bearing, turn: worst < .6 ? 1.2 : .5 };
    }
    return { ...base, range: 11, slack: 3.2, walk: 14, cover: 0, sight: 1.4, narrow: .5, bearing: s.front + side * 1, turn: .8 };
  }
  if (mind.kind === "cherub") {
    // Behind its Warden, out of reach, with a view.
    const w = s.leader && s.leader !== e ? s.leader.mesh.position : null;
    return { ...base, range: s.habits.close > .4 ? 13 : 12, slack: 2, walk: 16, cover: .8, sight: 1.8, bearing: w ? Math.atan2(w.z - s.target.z, w.x - s.target.x) : s.front, turn: w ? .9 : .3 };
  }
  if (mind.kind === "seraph") return role === "hunter" ? null : { ...base, range: 8.5, slack: 3, walk: 18, cover: .2, sight: 1.3, bearing: s.front + side * 1.9, turn: 1.4 };
  const cautious = (s.wary ? .5 : 0) + s.habits.far * .5 + (e.trade === "carpenter" ? 1 : 0);
  if (e.trade === "groundworker" && role !== "hunter" && role !== "leader") return { ...base, range: 7, slack: 2.6, walk: 16, cover: 0, sight: 2 };
  if (e.trade === "foreman" && role !== "hunter") return { ...base, range: 16, slack: 4, walk: 14, cover: 1.6, sight: 1.7, bearing: s.front, turn: .4 };
  switch (role) {
    case "defender": return { ...base, range: 19, slack: 7, walk: 18, cover: 2.4, sight: -1.2 };
    case "suppressor": return { ...base, range: s.habits.close > .5 ? 15 : 13, slack: 5, walk: 13, cover: 1.6 + cautious, sight: 1.7 };
    case "flanker": return { ...base, range: 10.5, slack: 4, walk: 22, cover: .9, sight: 1, bearing: s.front + side * (1.5 + s.habits.still * .5), turn: 1.9 };
    case "leader": return { ...base, range: 13, slack: 4.5, walk: 13, cover: 1.5 + cautious, sight: 1.5, bearing: s.front, turn: .4 };
    case "assault": return { ...base, range: 8.5, slack: 3, walk: 13, cover: 1.1 + cautious, sight: 1.4 };
    default: return null;
  }
}

/** Gives someone their next place. Keeps the old one while it still does its job. */
export function sendOut(e: Fighter, mind: Mind, s: Situation, covers: ReturnType<typeof createCoverResolver>): void {
  const o = mind.order, wish = wishFor(e, mind, s);
  if (!wish) { o.point = null; o.arrived = o.hide = false; covers.release(e); return; }
  if (o.point) {
    const range = flat(o.point, wish.threat), stale = s.now - o.since > (o.role === "assault" ? 4 : 7);
    const good = Math.abs(range - wish.range) < wish.slack * 1.4 && (wish.cover < 1 || covers.covers(o.point, wish.threat));
    if (good && !stale) return;
  }
  const spot = covers.find(e, wish, s.now);
  if (!spot || spot.score < -.9) { o.point = null; o.arrived = o.hide = false; covers.release(e); return; }
  if (!o.point || flat(o.point, spot) > .9) { o.point = { x: spot.x, z: spot.z }; o.arrived = false; o.hide = false; }
  o.low = spot.low; o.peek = spot.peek; o.covered = spot.covered; o.since = s.now;
  o.why = spot.covered ? "cover" : wish.narrow ? "ground" : wish.turn && wish.turn > 1 ? "angle" : "range";
  covers.reserve(e, spot, s.now + 9);
}
export type { Target };
