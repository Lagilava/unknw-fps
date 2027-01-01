// The tactical side of the enemies: who is with whom, what they know, what each is for, and who may attack.
// three_fps_game.ts asks it once per frame (update) and once per enemy (think), and tells it what happened: a shot, a
// hit, a death. Nothing runs every frame: senses at 10 Hz, squads at 4, places at about 2, habits at 4. Host only in co-op.

import type { AttackType, Fighter, Mind, Point, Target, World } from "./types";
import { flat, kindOf } from "./types";
import { believe, hears, learn, sense, SENSE_EVERY } from "./tactical_perception";
import { createPlayerHabits } from "./player_habits";
import { createAttackCoordinator } from "./attack_coordinator";
import { createCoverResolver } from "./cover_resolver";
import { broken, newMorale, takeLoss, wary, type Morale } from "./enemy_morale";
import { dealRoles, newOrder, sendOut, type Situation } from "./tactical_roles";
import { dealShock, FALL, shocked, shockNow } from "./warden_fall";
import { ACTS, actNow, busy, callEmpty, callFlank, callLoss, callWhere, CALLS, dodge, newCallBook, noticeAfter, type CallBook } from "./squad_calls";
import { newRecovery } from "./navigation_recovery";

interface Squad { id: number; members: Fighter[]; leader: Fighter | null; morale: Morale; next: number; heard: number; again: boolean; contact: number; situation: Situation | null; calls: CallBook }

const SQUAD_SIZE = 5, SQUAD_EVERY = .25, REACH = 34;
/** Seconds between seeing the target and the others acting on the call. */
const WORD = .55;

export function createSquadDirector(world: World) {
  const squads: Squad[] = [], attacks = createAttackCoordinator(), covers = createCoverResolver(world), habits = new Map<string, ReturnType<typeof createPlayerHabits>>();
  let quiet = false, ids = 0, now = 0, turn = 0, alive = 0, lastSeen = 0, watchIn = 0;
  const packs = new Map<string, number>(), targets = new Map<string, Target>();

  /** Tells a whole squad one place, so they set out together and share one way there. */
  function tell(s: Squad, at: Point, miss: number, sure: number, who: (e: Fighter) => boolean) {
    const a = world.random() * 6.283, r = Math.sqrt(world.random()) * miss, spot = miss > .5 ? world.nearestOpen(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r) || at : at;
    for (const e of s.members) if (who(e)) learn(e.mind!, spot, now, sure, "investigate");
  }
  function noise(at: Point, radius: number) {
    for (const s of squads) {
      if (now - s.heard < 1) continue;
      let near = Infinity; for (const e of s.members) if (hears(e, e.mind!, at, radius, now)) near = Math.min(near, flat(e.mesh.position, at));
      if (near === Infinity) continue;
      s.heard = now; tell(s, at, Math.min(6, near * .12), .5, e => hears(e, e.mind!, at, radius, now));
    }
  }

  function newMind(e: Fighter): Mind {
    const r = world.random;
    return {
      kind: kindOf(e.typeName), state: "patrol", awareness: 0, sees: false, memory: null, senseIn: r() * SENSE_EVERY, thinkIn: .3 + r() * .7,
      beliefX: e.mesh.position.x, beliefZ: e.mesh.position.z, search: null, searched: 0, searchUntil: 0,
      order: newOrder(), squad: 0, slot: 0, pinned: 0, target: null, nerve: r(), rhythm: r(), rhythmIn: r() * 2, lane: r() * 2 - 1, stuck: newRecovery(), pushUntil: 0, shock: null, acts: null, aimed: 0, driven: false,
    };
  }
  /** Zombies keep to their own kind; everyone else mixes. */
  function enlist(e: Fighter): Squad {
    const mind = e.mind!, dead = mind.kind === "zombie";
    let best: Squad | null = null, near = REACH;
    for (const s of squads) {
      if (s.members.length >= SQUAD_SIZE + (dead ? 3 : 0) || (s.members[0]?.mind!.kind === "zombie") !== dead) continue;
      const d = flat(s.members[0].mesh.position, e.mesh.position); if (d < near) { near = d; best = s; }
    }
    if (!best) { best = { id: ++ids, members: [], leader: null, morale: newMorale(), next: now + world.random() * SQUAD_EVERY, heard: -99, again: true, contact: -99, situation: null, calls: newCallBook(now) }; squads.push(best); }
    best.members.push(e); best.again = true; mind.squad = best.id;
    return best;
  }
  const squadOf = (e: Fighter) => squads.find(s => s.id === e.mind?.squad);
  function leave(e: Fighter) {
    for (let i = squads.length - 1; i >= 0; i--) {
      const s = squads[i], at = s.members.indexOf(e);
      if (at >= 0) { s.members.splice(at, 1); if (s.leader === e) s.leader = null; if (!s.members.length) squads.splice(i, 1); }
    }
    covers.release(e); attacks.release(e);
  }

  function lead(s: Squad): Fighter | null {
    if (s.leader?.alive) return s.leader;
    let best: Fighter | null = null, rank = 0;
    for (const e of s.members) {
      const kind = e.mind!.kind, r = kind === "warden" ? 3 : kind === "clone" ? 1 : 0, score = r && r + e.hp / Math.max(1, e.maxHp);
      if (score > rank) { rank = score; best = e; }
    }
    return s.leader = best;
  }

  function runSquad(s: Squad, dt: number) {
    s.members.forEach((e, i) => { e.mind!.slot = i; });
    // The freshest word anyone has.
    let word: Fighter | null = null, seeing = 0;
    for (const e of s.members) { if (e.mind!.sees) seeing++; const m = e.mind!.memory; if (m && m.sure > .4 && (!word || m.at > word.mind!.memory!.at)) word = e; }
    if (seeing) { if (s.contact < 0) s.contact = now; } else if (!word || now - word.mind!.memory!.at > 4) s.contact = -99;
    const down = broken(s.morale, now), delay = down ? WORD * 2.5 : WORD;
    if (word && s.contact > 0 && now - s.contact > delay && now - word.mind!.memory!.at < 1) for (const e of s.members) {
      const mind = e.mind!;
      if (mind.sees || mind.kind === "zombie" && flat(e.mesh.position, word.mesh.position) > 16) continue;
      if (!mind.memory || mind.memory.at < word.mind!.memory!.at - .4) learn(mind, word.mind!.memory!, word.mind!.memory!.at, .75, "confirmed");
    }
    if (seeing) s.calls.saw = now;
    else if (!quiet && word && now - s.calls.saw > 1.7 && now - s.calls.saw < 4.5 && callWhere(s.calls, s.members, word.mind!.memory!, now)) tally.where++;
    // Nobody has anything to go on any more: the word goes round, roughly, and better the longer it lasts.
    const any = s.members[0]?.mind!.target;
    if (any && s.members.every(e => !e.mind!.memory)) tell(s, any, Math.max(1, 9 - (now - lastSeen) * .12), .4, () => true);
    const target = word?.mind!.target, memory = word?.mind!.memory;
    if (!target || !memory) { s.situation = null; for (const e of s.members) { const o = e.mind!.order; o.point = null; o.hide = o.arrived = false; } return; }
    let mx = 0, mz = 0; for (const e of s.members) { mx += e.mesh.position.x; mz += e.mesh.position.z; }
    mx /= s.members.length; mz /= s.members.length;
    s.situation = {
      now, target: memory, velocity: { x: memory.vx, z: memory.vz }, habits: habitsOf(target.id).now, hot: seeing > 0 || now - memory.at < 3.5,
      broken: down, wary: wary(s.morale, now), lastOne: alive === 1, leader: down ? null : lead(s), members: s.members, front: Math.atan2(mz - memory.z, mx - memory.x),
    };
    dealRoles(s.situation, s.again, world); s.again = false;
  }
  const habitsOf = (id: string) => { let h = habits.get(id); if (!h) habits.set(id, h = createPlayerHabits()); return h; };

  /** A Warden fell: its own squad feels it, and so does everybody close by who has no other Warden to listen to. */
  function shake(own: Squad, at: Point) {
    const near: Fighter[] = [];
    for (const s of squads) if (s === own || !s.members.some(e => e.mind!.kind === "warden")) for (const e of s.members)
      if (!e.mind!.driven && (s === own || flat(e.mesh.position, at) < FALL.reach)) near.push(e);
    dealShock(near, at, now, world.random);
    for (const e of near) {
      const mind = e.mind!, o = mind.order; if (!mind.shock) continue;
      mind.acts = null;
      attacks.release(e); covers.release(e); o.point = null; o.arrived = o.hide = false; o.until = mind.shock.until; mind.pushUntil = 0;
      o.role = mind.kind === "zombie" ? "assault" : "defender"; mind.thinkIn = -1;   // where to is looked up first of all
      if (mind.kind === "zombie") mind.rhythm = 1;
    }
  }

  /** Where somebody runs who has had enough: behind something, well back; if there is nothing to hide behind, just away. */
  function bolt(e: Fighter, s: Squad) {
    const threat = s.situation!.target, from = e.mesh.position, o = e.mind!.order, d = flat(from, threat), friends = s.members.flatMap(m => m !== e && m.mind!.order.point ? [m.mind!.order.point] : []);
    const spot = covers.find(e, { from, threat, friends, range: d + 8, slack: 6, walk: 20, least: 6, away: true, cover: 2.4, sight: -1 }, now);
    o.arrived = o.hide = false; o.since = now; o.why = "bolt"; o.peek = null; o.low = o.covered = false;
    if (spot && spot.score > -1.6) { o.point = { x: spot.x, z: spot.z }; o.low = spot.low; o.peek = spot.peek; o.covered = spot.covered; covers.reserve(e, spot, now + 6); return; }
    const back = Math.atan2(from.z - threat.z, from.x - threat.x);
    for (const turn of [0, .5, -.5, 1, -1]) for (const far of [10, 7]) {
      const x = from.x + Math.cos(back + turn) * far, z = from.z + Math.sin(back + turn) * far;
      if (world.open(x, z) && world.clear(from.x, from.z, x, z)) { o.point = { x, z }; return; }
    }
  }

  /** A few times a second per player: what they are seen to be doing, and whether their running can be heard. */
  function watch(target: Target, dt: number) {
    let seen = false, range = 60, x = 0, z = 0, n = 0;
    for (const s of squads) for (const e of s.members) if (e.mind!.target?.id === target.id) {
      seen ||= e.mind!.sees; range = Math.min(range, flat(e.mesh.position, target)); x += e.mesh.position.x; z += e.mesh.position.z; n++;
    }
    habitsOf(target.id).update(target, seen, range, n ? { x: x / n, z: z / n } : null, dt);
    const speed = Math.hypot(target.vx, target.vz);
    if (target.reloading && !quiet && !emptied.has(target.id)) {
      emptied.add(target.id);
      for (const s of squads) if (s.members.some(e => e.mind!.target?.id === target.id && e.mind!.sees) && callEmpty(s.calls, s.members, target, now, world)) { tally.empty++; break; }
    } else if (!target.reloading) emptied.delete(target.id);
    if (speed > 4.6) noise(target, 13); else if (speed > 2) noise(target, 6);
  }

  /** Whose body the crosshair is on, and for how long. Only the nearest on the line, and only one that sees the player. */
  function aim(target: Target, dt: number) {
    const look = target.look; let on: Fighter | null = null, near = CALLS.far, off = 0;
    for (const s of squads) for (const e of s.members) {
      const mind = e.mind!; if (mind.target?.id !== target.id) continue;
      const dx = look ? e.mesh.position.x - look.x : 0, dz = look ? e.mesh.position.z - look.z : 0, along = look ? dx * look.dirX + dz * look.dirZ : 0, across = look ? dx * -look.dirZ + dz * look.dirX : 9;
      if (along > CALLS.near && along < near && Math.abs(across) < (mind.kind === "clone" || mind.kind === "zombie" ? .5 : .95)) { on = e; near = along; off = across; }
      mind.aimed = Math.max(0, mind.aimed - dt * 3);
    }
    if (quiet || !on || !on.mind!.sees) return;
    const mind = on.mind!; mind.aimed += dt * 4;
    // (dirX, dirZ) turned a quarter is the player's right; seen from the enemy that is the other way round.
    if (mind.aimed >= noticeAfter(on) && dodge(squadOf(on)!.calls, on, target, off ? -Math.sign(off) : 0, now, world)) { tally[mind.acts![0].act]++; attacks.release(on); }
  }
  const emptied = new Set<string>(), tally = Object.fromEntries(ACTS.map(a => [a, 0])) as Record<string, number>;

  return {
    attacks, covers, squads, tally,
    get now() { return now; },
    habits: (id: string) => habitsOf(id).now,

    /** Blackouts have rules of their own: nobody shouts orders or gets out of the way. */
    set quiet(on: boolean) { quiet = on; },
    /** Once a frame, before the enemies move. */
    update(enemies: Iterable<Fighter>, dt: number) {
      now += dt; alive = 0; packs.clear(); targets.clear();
      for (const e of enemies) if (e.alive && !e.isProxy) { alive++; const at = e.mind?.target; if (at) { packs.set(at.id, (packs.get(at.id) || 0) + 1); targets.set(at.id, at); } }
      if ((watchIn -= dt) <= 0) { const step = .25 - watchIn; watchIn = .25; for (const t of targets.values()) watch(t, step); }
      for (const t of targets.values()) aim(t, dt);
      // One squad a frame at most, so they never all think at once.
      for (let i = 0; i < squads.length; i++) {
        const s = squads[(turn + i) % squads.length];
        if (s.next > now) continue;
        s.next = now + SQUAD_EVERY; turn = (turn + i + 1) % squads.length;
        runSquad(s, SQUAD_EVERY); break;
      }
      covers.work();
      // One place a frame at most, for whoever has waited longest.
      let next: Fighter | null = null, wait = 0;
      for (const s of squads) if (s.situation) for (const e of s.members) { const m = e.mind!; m.thinkIn -= dt; if (m.thinkIn < wait) { wait = m.thinkIn; next = e; } }
      if (next) {
        const s = squadOf(next)!; next.mind!.thinkIn = .45 + world.random() * .3;
        if (shocked(next.mind!.shock, now)) { if (next.mind!.kind === "clone" && !next.mind!.order.point) bolt(next, s); }
        else if (!(next.relayRushTimer! > 0) && !busy(next.mind!, now)) {
          sendOut(next, next.mind!, { ...s.situation!, now }, covers);
          if (!quiet && next.mind!.kind === "clone" && next.mind!.order.role === "flanker" && !s.situation!.broken && callFlank(s.calls, s.members, next, s.situation!.target, now)) tally.flank++;
        }
      }
    },

    /** Once per enemy per frame. `informed` knows the way without looking (relay rush, blackout). */
    think(e: Fighter, target: Target, dt: number, informed = false): Mind {
      let mind = e.mind;
      if (!mind) { mind = e.mind = newMind(e); enlist(e); learn(mind, { x: target.x, z: target.z }, now, .6, "investigate"); lastSeen = now; }
      if (mind.target && mind.target.id !== target.id) { mind.sees = false; mind.awareness = 0; mind.memory = null; }
      mind.target = target; mind.driven = informed;
      mind.pinned = Math.max(0, mind.pinned - dt * .4);
      if ((mind.rhythmIn -= dt) <= 0) { mind.rhythm = world.random(); mind.rhythmIn = .8 + world.random() * 2.2; }
      mind.senseIn -= dt;
      if (mind.senseIn <= 0) {
        const step = SENSE_EVERY - mind.senseIn; mind.senseIn = SENSE_EVERY * (.9 + world.random() * .2);
        const s = squadOf(e) || enlist(e), had = mind.sees;
        sense(e, mind, target, now, step, now - s.contact < 60 && s.contact > 0, broken(s.morale, now), world);
        if (mind.sees && !had && s.contact < 0) s.again = true;
        if (mind.sees) lastSeen = now;
      }
      if (informed && !mind.sees) learn(mind, target, now, .75, "confirmed");
      believe(e, mind, target, now, squadOf(e)?.members.length || 1, world);
      return mind;
    },

    /** Something could be heard here. */
    noise,

    /** It was shot at from there: it knows the direction at once, and keeps its head down. */
    struck(e: Fighter, from: Point | null, force: number) {
      const mind = e.mind; if (!mind) return;
      mind.pinned = Math.min(1, mind.pinned + .12 + force * .22);
      if (from && !mind.sees) { mind.awareness = Math.max(mind.awareness, .6); learn(mind, from, now, .8, "confirmed"); }
      const o = mind.order; if (o.arrived && o.covered && mind.kind === "clone" && e.trade !== "welder" && mind.pinned > .5) { o.hide = true; o.turnAt = now + .7 + world.random() * .8; }
    },

    fell(e: Fighter) {
      const s = squadOf(e); if (!s) return;
      const leader = s.leader === e, kind = e.mind!.kind, driven = e.mind!.driven, at = { x: e.mesh.position.x, z: e.mesh.position.z };
      const answer = !quiet && callLoss(s.calls, s.members, e, now, world.random); if (answer) tally[answer]++;
      leave(e); e.mind = undefined;
      if (s.members.length) s.again = takeLoss(s.morale, { kind, at, leader }, s.members, now);
      if (leader && kind === "warden" && !driven) shake(s, at);
      // What is left of a squad joins the next one.
      if (s.members.length === 1 && s.members[0].mind!.kind !== "warden") { const last = s.members[0], morale = s.morale; leave(last); const joined = enlist(last); if (joined.members.length === 1) joined.morale = morale; }
    },

    /** What the fall of its Warden has it doing right now, or null. */
    shock: (e: Fighter) => shockNow(e.mind?.shock, now),
    /** What it is doing for everybody to see, or null. */
    act: (e: Fighter) => actNow(e.mind, now),
    /** May this one attack now? A no means: ask again in a moment. */
    may(e: Fighter, type: AttackType): boolean {
      const mind = e.mind; if (!mind) return true;
      const id = mind.target?.id || "", s = squadOf(e);
      return attacks.request(e, id, type, now, packs.get(id) || 1, alive === 1 ? 2 : s && broken(s.morale, now) && type !== "melee" ? .5 : 1);
    },
    release: (e: Fighter, type?: AttackType) => attacks.release(e, type),
    /** Its blow falls `seconds` from now: nothing else big may start on that player until it has. */
    lands: (e: Fighter, seconds: number, type: AttackType = "teleport") => attacks.lands(e.mind?.target?.id || "", type, now + seconds),

    /**
     * What someone does at its place: up and shooting, down and waiting, in turns that nobody else keeps time with.
     * Returns where it should be standing now, or null when it has no place to be.
     */
    station(e: Fighter): { x: number; z: number; still: boolean; hide: boolean } | null {
      const mind = e.mind, o = mind?.order; if (!mind || !o?.point) return null;
      const p = e.mesh.position, off = flat(p, o.point);
      if (!o.arrived) { if (off > .7) return { x: o.point.x, z: o.point.z, still: false, hide: false }; o.arrived = true; o.seenAt = now; o.hide = !!o.covered && mind.kind === "clone" && e.trade !== "welder"; o.turnAt = now + .3 + world.random() * .5; }
      if (!mind.sees && !o.hide && o.role !== "defender" && now - (o.seenAt ||= now) > 1.8) { o.point = null; mind.pushUntil = now + 3 + world.random() * 2; covers.release(e); return null; }
      if (mind.sees || o.hide) o.seenAt = now;
      if (mind.kind !== "clone" || !o.covered) return off > 1.6 ? { x: o.point.x, z: o.point.z, still: false, hide: false } : { x: p.x, z: p.z, still: true, hide: false };
      if (now >= (o.turnAt || 0)) {
        o.hide = !o.hide && e.trade !== "welder";                       // the welder stands his ground
        const down = o.role === "defender" ? 2.6 : .7 + mind.pinned * 1.3, up = e.trade === "carpenter" ? 1.3 : o.role === "suppressor" ? 2.4 : 1.7;
        o.turnAt = now + (o.hide ? down : up) * (.75 + world.random() * .5);
      }
      const at = !o.hide && o.peek ? o.peek : o.point, gap = flat(p, at);
      return { x: at.x, z: at.z, still: gap < .35, hide: o.hide };
    },

    /** A squad whose leader just fell: attacks are not timed together and nobody holds the plan. */
    broken: (e: Fighter) => { const s = squadOf(e); return !!s && broken(s.morale, now); },
    leave,
    reset() { squads.length = 0; attacks.reset(); covers.reset(); for (const h of habits.values()) h.reset(); lastSeen = now; },
  };
}
export type SquadDirector = ReturnType<typeof createSquadDirector>;
