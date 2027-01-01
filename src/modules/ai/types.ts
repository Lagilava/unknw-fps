// What the squad AI passes around. The modules in this folder decide; three_fps_game.ts moves, shoots and draws.
// They know nothing of three.js: an enemy is anything with a position, a heading and a name, so all of it runs in Node.

import type { Shock } from "./warden_fall";
import type { Part } from "./squad_calls";

export interface Point { x: number; z: number }
export interface Target extends Point {
  id: string; vx: number; vz: number;
  /** Where the player's eye is and which way it looks, flat, as a unit vector. */
  look?: { x: number; z: number; dirX: number; dirZ: number } | null;
  reloading?: boolean;
}

/** patrol: no idea. investigate: heard something. confirmed: told by a mate. engage: sees it. lost: it just went. */
export type Awareness = "patrol" | "suspicious" | "investigate" | "confirmed" | "engage" | "lost" | "search";
export type Role = "leader" | "assault" | "flanker" | "suppressor" | "defender" | "disruptor" | "hunter" | "reserve";
export type AttackType = "heavy" | "drop" | "teleport" | "emp" | "area" | "melee" | "burst";
export type Kind = "warden" | "seraph" | "cherub" | "clone" | "zombie";

/** Where a target was, as far as this enemy knows. `sure` is 1 when seen, less when heard or told. */
export interface Memory extends Point { vx: number; vz: number; at: number; sure: number }

/** What the squad wants of one enemy. Without a point it fights the way its kind does. */
export interface Order {
  role: Role; since: number; until: number;
  point: Point | null; arrived: boolean;
  /** At the point: stay down and hold fire, or up and shooting. */
  hide: boolean; low: boolean; covered?: boolean; peek?: Point | null; turnAt?: number; seenAt?: number;
  why: string;
}

export interface Mind {
  kind: Kind; state: Awareness; awareness: number; sees: boolean;
  memory: Memory | null; senseIn: number; thinkIn: number;
  /** Where it goes and looks. The true place only while it sees the target. */
  beliefX: number; beliefZ: number;
  search: Point | null; searched: number; searchUntil: number;
  order: Order; squad: number; slot: number;
  /** 0..1, how hard it is being shot at. Fades. */
  pinned: number; target: Target | null;
  /** A person's own pace: how eager, and when the next change of rhythm is. */
  nerve: number; rhythm: number; rhythmIn: number; lane: number;
  stuck: Recovery;
  /** Until when it goes to look for itself instead of holding a place. */
  pushUntil: number;
  /** Its part in the moment a Warden falls (warden_fall.ts). */
  shock: Shock | null;
  /** What it is in the middle of, for everybody to see (squad_calls.ts). */
  acts: Part[] | null;
  /** Seconds the crosshair has been on it. */
  aimed: number;
  /** It is being told the way (relay rush, blackout): nothing shakes it. */
  driven: boolean;
}
export type { Shock };
export interface Recovery { x: number; z: number; time: number; step: number; stuckFor: number; until: number; dirX: number; dirZ: number }

export interface Fighter {
  alive?: any; typeName?: string; hp?: number; maxHp?: number; focusId?: string | null;
  mesh: { position: { x: number; y: number; z: number }; rotation: { y: number } };
  smoothVelX?: number; smoothVelZ?: number; relayRushTimer?: number;
  mind?: Mind; [key: string]: any;
}

export interface World {
  /** Can someone standing at a see someone standing at b? Walls and tall cover count. */
  clear(ax: number, az: number, bx: number, bz: number): boolean;
  /** Room for a body to stand. */
  open(x: number, z: number): boolean;
  nearestOpen(x: number, z: number): Point | null;
  /** Height of what is solid here: 0 nothing, about 1 a crate, 3 or more a wall. */
  height(x: number, z: number): number;
  random(): number;
}
/** All that finding a way out needs. */
export type Room = Pick<World, "open" | "nearestOpen" | "random">;

export const kindOf = (typeName?: string): Kind =>
  typeName === "Siege Drone" ? "warden" : typeName === "Blink Seraph" ? "seraph" : typeName === "Null Cherub" ? "cherub" : typeName === "Zombie" ? "zombie" : "clone";
export const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
