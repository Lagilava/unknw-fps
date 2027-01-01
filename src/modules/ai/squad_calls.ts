// Decisions a player can see and hear. One of the crew is sent round the side: somebody shouts and points that way,
// somebody else opens fire so that he gets there, and he runs with his gun down. Or somebody notices that they are being
// aimed at and gets out of the way. Every one is a tell, one big act, and an opening for the player.
//
//   flank    shouts, arm out the way the other one goes     cover    fires so that he gets there
//   go       runs there, gun down, not shooting              empty    "they're reloading": sends one forward
//   where    lost sight of the player                        off      the one who was going round is down
//   rattled  the foreman is down: ducks, holds fire          step, dive   out of the crosshair
//   slip     the Seraph's way of doing that                  guard    the Warden's: arms up, casting nothing
//
// Pure and host only; the game carries it out (`beginAct`) and sends it to guests by its place in ACTS.

import type { Fighter, Mind, Point, World } from "./types";
import { flat, wrap } from "./types";
import { characterOf } from "./crew_characters";

export type Act = "flank" | "empty" | "where" | "off" | "cover" | "go" | "rattled" | "step" | "dive" | "slip" | "guard";
export const ACTS: Act[] = ["flank", "empty", "where", "off", "cover", "go", "rattled", "step", "dive", "slip", "guard"];
/** Shouted, with an arm out. */
export const isCall = (act: Act | null | undefined) => act === "flank" || act === "empty" || act === "where" || act === "off";
export const isDodge = (act: Act | null | undefined) => act === "step" || act === "dive" || act === "slip";
/** `way`: a bearing in the world, for an arm or for a jump. */
export interface Part { act: Act; from: number; until: number; way: number }

export const CALLS = {
  /** Seconds the runner lets the shout go ahead of him: the player's chance to look round. */
  tell: .35, call: 1.35, cover: 2.2, go: 5.5,
  /** Rests between two of a kind in one squad. */
  flankRest: 7.5, emptyRest: 16, whereRest: 14, dodgeRest: [4, 6] as [number, number],
  /** Nobody is sent on a walk shorter than this, or to a place hardly off to the side. */
  farEnough: 5.5, sideways: .5,
  step: .55, dive: .95, slip: .55, guard: 1.1,
  /** A dodge is over, but the gun or the spell is not ready yet. */
  after: .5,
  /** Metres a jump needs clear. */
  room: { step: 2.3, dive: 4.6, slip: 2.4 } as Record<string, number>,
  near: 4, far: 32,
};

export interface CallBook { flankAt: number; emptyAt: number; whereAt: number; dodgeAt: number; saw: number; runner: Fighter | null }
export const newCallBook = (now: number): CallBook => ({ flankAt: now + 2, emptyAt: 0, whereAt: 0, dodgeAt: 0, saw: -99, runner: null });

/** What someone is in the middle of, or null. A run is over when he is there. */
export function actNow(mind: Mind | undefined, now: number): Part | null {
  const parts = mind?.acts; if (!parts) return null;
  for (const p of parts) if (now >= p.from && now < p.until) {
    if (p.act !== "go" || mind!.order.point && !mind!.order.arrived) return p;
    mind!.acts = null; return null;
  }
  if (now >= parts[parts.length - 1].until) mind!.acts = null;
  return null;
}
/** Has a part to play now or in a moment. */
export const busy = (mind: Mind, now: number) => !!mind.acts && (!!actNow(mind, now) || !!mind.acts && mind.acts.some(p => p.from > now));
export const free = (e: Fighter, now: number) => !!e.alive && !!e.mind && !e.mind.driven && !e.mind.shock && !busy(e.mind, now) && !(e.relayRushTimer! > 0) && !(e.stability?.staggered > 0);

const part = (act: Act, from: number, seconds: number, way = 0): Part => ({ act, from, until: from + seconds, way });
const bearing = (from: Point, to: Point) => Math.atan2(to.z - from.z, to.x - from.x);
const crew = (members: Fighter[], now: number, but?: Fighter) => members.filter(m => m !== but && m.mind?.kind === "clone" && free(m, now));

/** He has just been given a place round the side: is it worth a shout, and who does what? */
export function callFlank(book: CallBook, members: Fighter[], runner: Fighter, target: Point, now: number): boolean {
  const o = runner.mind!.order;
  if (now < book.flankAt || !o.point || o.arrived || !free(runner, now)) return false;
  if (flat(runner.mesh.position, o.point) < CALLS.farEnough || Math.abs(wrap(bearing(target, runner.mesh.position) - bearing(target, o.point))) < CALLS.sideways) return false;
  const mates = crew(members, now, runner), eyes = mates.filter(m => m.mind!.sees);
  if (!eyes.length) return false;
  const close = (a: Fighter, b: Fighter) => flat(a.mesh.position, runner.mesh.position) - flat(b.mesh.position, runner.mesh.position);
  const caller = mates.find(m => m.trade === "foreman") || mates.find(m => m.mind!.order.role === "leader") || [...mates].sort(close)[0];
  const others = eyes.filter(m => m !== caller), gun = others.find(m => m.trade === "welder") || others.sort(close)[0];
  const way = bearing(caller.mesh.position, o.point);
  caller.mind!.acts = [part("flank", now, CALLS.call, way)];
  if (gun) gun.mind!.acts = [part("cover", now + CALLS.tell, CALLS.cover)];
  else if (caller.mind!.sees) caller.mind!.acts.push(part("cover", now + CALLS.call, CALLS.cover - .7));
  runner.mind!.acts = [part("go", now + CALLS.tell, CALLS.go)];
  o.until = now + CALLS.tell + CALLS.go + 2; book.runner = runner; book.flankAt = now + CALLS.flankRest;
  return true;
}

/** The player is changing magazines and somebody sees it: one shouts, one comes. */
export function callEmpty(book: CallBook, members: Fighter[], target: Point, now: number, world: World): boolean {
  if (now < book.emptyAt) return false;
  const all = crew(members, now), eyes = all.filter(m => m.mind!.sees && flat(m.mesh.position, target) < 28);
  if (!eyes.length || all.length < 2) return false;
  const first = ["groundworker", "rigger", "sprayer"], rank = (m: Fighter) => { const i = first.indexOf(m.trade); return i < 0 ? 5 : i; };
  for (const runner of [...all].sort((a, b) => rank(a) - rank(b) || flat(a.mesh.position, target) - flat(b.mesh.position, target))) {
    if (runner.trade === "foreman" || runner.trade === "welder") continue;
    const caller = eyes.find(m => m !== runner && m.trade === "foreman") || eyes.find(m => m !== runner), d = flat(runner.mesh.position, target); if (!caller || d < 10) continue;
    const from = bearing(target, runner.mesh.position);
    for (const turn of [0, .45, -.45, .9, -.9]) {
      const x = target.x + Math.cos(from + turn) * 7, z = target.z + Math.sin(from + turn) * 7;
      if (!world.open(x, z) || !world.clear(x, z, target.x, target.z)) continue;
      const o = runner.mind!.order; o.role = "assault"; o.point = { x, z }; o.arrived = o.hide = o.covered = false; o.peek = null; o.since = now; o.until = now + 5; o.why = "empty";
      caller.mind!.acts = [part("empty", now, CALLS.call, bearing(caller.mesh.position, target))];
      runner.mind!.acts = [part("go", now + CALLS.tell, 3.6)];
      book.emptyAt = now + CALLS.emptyRest; book.flankAt = Math.max(book.flankAt, now + 4);
      return true;
    }
  }
  return false;
}

/** Nobody sees the player any more. */
export function callWhere(book: CallBook, members: Fighter[], last: Point, now: number): boolean {
  if (now < book.whereAt) return false;
  const all = crew(members, now); if (all.length < 2) return false;
  const caller = all.sort((a, b) => flat(a.mesh.position, last) - flat(b.mesh.position, last))[0];
  caller.mind!.acts = [part("where", now, CALLS.call, bearing(caller.mesh.position, last))];
  book.whereAt = now + CALLS.whereRest;
  return true;
}

/** One of them died. If he was on his way round, that is called off aloud; if he was the foreman, they all duck. */
export function callLoss(book: CallBook, members: Fighter[], dead: Fighter, now: number, random: () => number): Act | null {
  if (dead.mind?.kind !== "clone") return null;
  const left = members.filter(m => m !== dead && m.mind?.kind === "clone" && m.alive && !m.mind.driven && !m.mind.shock), at = dead.mesh.position;
  if (dead.trade === "foreman") {
    for (const m of left) { m.mind!.acts = [part("rattled", now + .12 + random() * .35, 1.6 + random() * .7)]; m.mind!.order.arrived = m.mind!.order.hide = false; m.mind!.order.point = null; }
    book.flankAt = Math.max(book.flankAt, now + 8); book.runner = null;
    return left.length ? "rattled" : null;
  } else if (book.runner === dead) {
    book.runner = null; book.flankAt = now + CALLS.flankRest;
    if (actNow(dead.mind, now)?.act !== "go" || !left.length) return null;
    const caller = left.sort((a, b) => flat(a.mesh.position, at) - flat(b.mesh.position, at))[0];
    caller.mind!.acts = [part("off", now + .3, CALLS.call, bearing(caller.mesh.position, at))];
    return "off";
  }
  return null;
}

/** Which way there is room to jump, or null. `prefer`: the side the crosshair already leaves open. */
function roomFor(e: Fighter, target: Point, metres: number, prefer: number, world: World): number | null {
  const p = e.mesh.position, across = bearing(p, target) + Math.PI / 2;
  for (const side of [prefer, -prefer]) {
    const way = across + (side < 0 ? Math.PI : 0); let ok = true;
    for (let d = .8; ok && d <= metres + .01; d += .75) ok = world.open(p.x + Math.cos(way) * d, p.z + Math.sin(way) * d);
    if (ok) return wrap(way);
  }
  return null;
}

/** The crosshair has been on it too long. Returns whether it did something about that. */
export function dodge(book: CallBook, e: Fighter, target: Point, off: number, now: number, world: World): boolean {
  if (now < book.dodgeAt || !free(e, now)) return false;
  const mind = e.mind!, r = CALLS.dodgeRest;
  let p: Part | null = null;
  if (mind.kind === "warden") {
    // Only between two spells, once its arms are its own again: the next spell then waits for the arms to come down.
    if (e.handsFull || e.drop || e.lightningWindUp > 0 || e.barrageActive || e.megaBlastTimer > 0 || (e.lightningStreamTimer ?? 9) < .3 || (e.barrageCooldown ?? 9) < .3) return false;
    p = part("guard", now, CALLS.guard);
  } else {
    if (mind.order.hide || e.lightningWindUp > 0 || e.blinkHold > 0 || e.hunt) return false;
    const act = mind.kind === "seraph" ? "slip" : characterOf(e).dodges; if (!act) return false;
    const prefer = off || (world.random() < .5 ? 1 : -1), jump = (a: "slip" | "step" | "dive") => { const way = roomFor(e, target, CALLS.room[a], prefer, world); return way === null ? null : part(a, now, CALLS[a], way); };
    p = jump(act) || (act === "dive" ? jump("step") : null);
  }
  if (!p) return false;
  mind.acts = [p]; mind.aimed = 0; book.dodgeAt = now + r[0] + world.random() * (r[1] - r[0]);
  return true;
}

/** Metres a second along `way`, `t` seconds into it. Nothing at first: that is the tell. */
export function dodgeSpeed(act: Act, t: number): number {
  if (act === "step") return t < .12 ? 0 : 5 * Math.min(1, (CALLS.step - t) / .12);
  if (act === "slip") return t < .08 ? 0 : 5 * Math.sin(Math.PI * Math.min(1, (t - .08) / (CALLS.slip - .08)));
  return 0;
}
export const noticeAfter = (e: Fighter) => e.mind!.kind === "clone" ? characterOf(e).notices : e.mind!.kind === "warden" || e.mind!.kind === "seraph" ? .62 : Infinity;
