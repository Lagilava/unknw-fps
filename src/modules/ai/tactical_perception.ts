// What each enemy knows about the player: seeing takes a moment and a line of sight, hearing gives a rough place,
// a mate can pass the word, and all of it goes stale. Nobody follows a player through a wall.

import type { Fighter, Kind, Mind, Point, Target, World } from "./types";
import { flat, wrap } from "./types";

/** Half angle of view, range, how fast it recognises what it sees (1 = a clone), and how near counts as touching. */
const SENSES: Record<Kind, { half: number; range: number; quick: number; near: number }> = {
  warden: { half: 1.9, range: 70, quick: .95, near: 6 },
  seraph: { half: 2.1, range: 60, quick: 1.5, near: 6 },
  cherub: { half: 1.9, range: 60, quick: 1, near: 5 },
  clone: { half: 1.35, range: 62, quick: 1.25, near: 4.5 },
  zombie: { half: 1.5, range: 45, quick: 1, near: 6 },
};
export const SENSE_EVERY = .1;
/** Seconds after losing sight in which it still runs where the player was heading. */
const FRESH = 1.1;
/** Seconds of looking round a place before giving it up. */
const SEARCH_FOR = 9;

/** Which way a body looks. The drones are built facing +z, everyone else -z. */
export function facing(e: Fighter, kind: Kind): number {
  return e.mesh.rotation.y + (kind === "clone" || kind === "zombie" ? Math.PI : 0);
}

/** Looks once. `hot` is a squad that is already fighting: nobody has to be told twice. */
export function sense(e: Fighter, mind: Mind, target: Target, now: number, step: number, hot: boolean, shaken: boolean, world: World): void {
  const p = e.mesh.position, d = flat(p, target), s = SENSES[mind.kind];
  let clear = false;
  if (d < s.range) {
    const off = Math.abs(wrap(Math.atan2(target.x - p.x, target.z - p.z) - facing(e, mind.kind)));
    // Someone who has just seen the player keeps their eyes on the spot.
    const wide = d < s.near || (mind.memory && now - mind.memory.at < 2 && mind.memory.sure > .6);
    if (wide || off < s.half) clear = world.clear(p.x, p.z, target.x, target.z);
  }
  if (clear) {
    const fast = Math.hypot(target.vx, target.vz) > 4.5 ? 1.3 : 1;
    const needs = (.1 + d * .011) / (s.quick * fast * (hot ? 1.8 : 1)) * (shaken ? 1.7 : 1);
    mind.awareness = Math.min(1, mind.awareness + step / Math.max(step, needs));
  } else mind.awareness = Math.max(0, mind.awareness - step * (mind.sees ? 4 : .8));
  const had = mind.sees;
  mind.sees = clear && mind.awareness >= 1;
  if (mind.sees) {
    mind.memory = { x: target.x, z: target.z, vx: target.vx, vz: target.vz, at: now, sure: 1 };
    mind.search = null; mind.searched = 0; mind.state = "engage";
  } else if (had) mind.state = "lost";
  else if (clear && mind.awareness > .3 && mind.state === "patrol") mind.state = "suspicious";
}

/** Can someone make use of a noise this far off? Whoever sees the player does not need it. */
export function hears(e: Fighter, mind: Mind, at: Point, radius: number, now: number): boolean {
  return !mind.sees && flat(e.mesh.position, at) <= radius && !(mind.memory && now - mind.memory.at < .8 && mind.memory.sure > .5);
}

/** Take someone's word for where the target is. */
export function learn(mind: Mind, at: Point & { vx?: number; vz?: number }, now: number, sure: number, state: Mind["state"]): void {
  mind.memory = { x: at.x, z: at.z, vx: at.vx || 0, vz: at.vz || 0, at: now, sure };
  mind.search = null; mind.searched = 0; mind.state = state;
}

/**
 * Turns what it knows into a place to go. While it sees the target that is the target; then where it was heading;
 * then a look round, each of the squad taking a different side.
 */
export function believe(e: Fighter, mind: Mind, target: Target, now: number, squadSize: number, world: World): void {
  if (mind.sees) { mind.beliefX = target.x; mind.beliefZ = target.z; return; }
  const m = mind.memory;
  if (!m) return;
  const p = e.mesh.position, age = now - m.at;
  if (age < FRESH && m.sure > .6) {
    // Round the corner it went: half a second of its own speed further on.
    const lead = Math.min(age, .7);
    mind.beliefX = m.x + m.vx * lead; mind.beliefZ = m.z + m.vz * lead;
    return;
  }
  if (!mind.search) {
    const x = m.x + m.vx * .7, z = m.z + m.vz * .7;
    mind.beliefX = x; mind.beliefZ = z;
    if (Math.hypot(p.x - x, p.z - z) > 3 && !(Math.hypot(p.x - x, p.z - z) < 9 && world.clear(p.x, p.z, x, z))) return;
    mind.searchUntil = now + SEARCH_FOR;
  } else if (flat(p, mind.search) > 1.4 && now < mind.searched) return;
  if (now > mind.searchUntil && mind.search) { mind.state = "patrol"; mind.memory = null; mind.search = null; return; }
  // Next place to look: first the way it was going, then round about, a slice for each of the squad.
  mind.state = "search";
  const heading = Math.hypot(m.vx, m.vz) > .8 ? Math.atan2(m.vz, m.vx) : Math.atan2(m.z - p.z, m.x - p.x);
  const turn = (mind.slot % 2 ? -1 : 1) * (.35 + Math.floor(mind.slot / 2) * 6.283 / Math.max(3, squadSize)) + (world.random() - .5) * .9;
  for (let i = 0; i < 6; i++) {
    const a = heading + turn + i * 1.1, r = 4 + world.random() * 6, spot = world.nearestOpen(m.x + Math.cos(a) * r, m.z + Math.sin(a) * r);
    if (!spot || flat(spot, p) < 2) continue;
    mind.search = spot; mind.searched = now + 4.5; mind.beliefX = spot.x; mind.beliefZ = spot.z;
    return;
  }
  mind.search = { x: m.x, z: m.z }; mind.searched = now + 1; mind.beliefX = m.x; mind.beliefZ = m.z;
}
