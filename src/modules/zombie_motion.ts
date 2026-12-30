// The zombie's moves, animated in Blender from recordings of real people (choreography/zombies.py), and who does what.
// This module only reads the file and deals the parts; zombie_character.ts plays them.

import { readHold, type HoldTrack, type Room } from "./zombie_hold";

export interface ZombieMove {
  clip: any; seconds: number; loop: boolean;
  /** Metres a second the feet of a gait cover at the model's own size. */
  speed: number;
  /** Seconds into a blow at which it lands. */
  hits: number[];
  /** In a hold: where it stands to whoever it has, and what it hangs on to. */
  hold?: HoldTrack;
  /** In any other blow: how near it may stand at each frame, in metres, before somebody's face and to their back. */
  room?: Room;
}
export type ZombieMoves = Record<string, ZombieMove>;

/** One way of being a zombie: every one in a crowd runs, waits, attacks and gets up in its own. */
export interface Strain {
  name: string;
  chase: string; prowl: string; idle: string;
  /** Speed on the hunt against the type's own. The average over all strains is 1. */
  pace: number;
  blows: string[];
  /** Seconds between leaps from a distance; 0 never leaps. */
  leaps: number;
  /** What it does on seeing you, if anything: some just come. */
  notice: string[];
  rises: string[];
  /** Goes on all fours: the body keeps out of the standing corrections. */
  low?: boolean;
}

export const STRAINS: Strain[] = [
  // Flat out behind its own face, arms dead behind it.
  { name: "sprinter", chase: "sprint", prowl: "shamble", idle: "sway", pace: 1.12, blows: ["rake", "latch", "backhandLeft", "frenzy"], leaps: 7, notice: ["", "", "scream"], rises: ["riseFront", "riseSide"] },
  // One claw out in front the whole way.
  { name: "reacher", chase: "reach", prowl: "drag", idle: "idle", pace: 1, blows: ["latch", "chop", "rakeLeft", "frenzy"], leaps: 10, notice: ["scream", ""], rises: ["riseBack", "riseSide"] },
  // Bent double and quick.
  { name: "stooper", chase: "stoop", prowl: "stalk", idle: "lurk", pace: 1.07, blows: ["rakeTwo", "backhand", "chopLeft", "latch"], leaps: 5, notice: ["", "roar"], rises: ["riseFront", "riseBack"] },
  // On all fours, and it fights down there: claws at your legs, or takes hold of them and climbs.
  { name: "scuttler", chase: "scuttle", prowl: "stalk", idle: "lurk", pace: .89, blows: ["lowClaw", "climb", "lowClawLeft"], leaps: 4.5, notice: ["roar", ""], rises: ["riseFront"], low: true },
  // Upright and heavy.
  { name: "brute", chase: "run", prowl: "walk", idle: "idle", pace: .92, blows: ["hammer", "chop", "thrash", "hammerLeft", "backhandLeft"], leaps: 0, notice: ["roar", "scream"], rises: ["riseBack", "riseSide"] },
];

let deck: number[] = [];
/** Dealt like cards, so the same one never comes twice before all have been. */
export function dealStrain(): number {
  if (!deck.length) { deck = STRAINS.map((_, i) => i); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } }
  return deck.pop()!;
}

/** Blows by number, for the network. */
const THROWN = [...new Set([...STRAINS.flatMap(s => s.blows), "pounce"])];
export const BLOWS = [...THROWN, ...THROWN.map(n => n + "Miss")];                 // a guest is told the blow by its place in this list

export function readZombieMotion(THREE: any, data: any): ZombieMoves {
  if (data?.version !== 1 || !data.moves) throw new Error("Unknown zombie motion file");
  const moves: ZombieMoves = {};
  // Each number is the step from the one before it.
  const unpack = (columns: number[][], scale: number) => {
    const n = columns[0].length, out = new Float32Array(n * columns.length);
    columns.forEach((steps, c) => { let sum = 0; for (let i = 0; i < n; i++) { sum += steps[i]; out[i * columns.length + c] = sum / scale; } });
    return out;
  };
  for (const [name, m] of Object.entries<any>(data.moves)) {
    const times = Float32Array.from({ length: m.frames }, (_, i) => i / data.fps), still = new Float32Array(1), tracks: any[] = [];
    for (const [joint, columns] of Object.entries<any>(m.turn)) {
      const q = unpack(columns, 6000);
      for (let i = 0; i < q.length; i += 4) { const k = 1 / (Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1); for (let c = 0; c < 4; c++) q[i + c] *= k; }
      tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${joint}.quaternion`, q.length > 4 ? times : still, q));
    }
    tracks.push(new THREE.VectorKeyframeTrack("mixamorigHips.position", times, unpack(m.hips, 2000)));
    const seconds = (m.frames - 1) / data.fps;
    moves[name] = { clip: new THREE.AnimationClip(name, seconds, tracks), seconds, loop: m.loop, speed: m.speed, hits: m.hits, hold: m.hold && readHold(m.hold, data.fps, unpack),
      room: m.room && { fps: data.fps, front: unpack([m.room[0]], 100), back: unpack([m.room[1]], 100) } };
  }
  return moves;
}

/** Without the file the zombies still walk, run and scream on their first clips. */
export async function loadZombieMotion(THREE: any, url = "../assets/zombies/motion.json.gz"): Promise<ZombieMoves | null> {
  try {
    const reply = await fetch(new URL(url, location.href).href, { cache: "no-cache" });
    if (!reply.ok || !reply.body) throw new Error(`Zombie motion: ${reply.status}`);
    return readZombieMotion(THREE, await new Response(reply.body.pipeThrough(new DecompressionStream("gzip"))).json());
  } catch (error) { console.warn("Zombie motion unavailable:", error); return null; }
}
