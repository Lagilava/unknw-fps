// A zombie that has hold of somebody: in which seconds of a blow, where it stands to them, and what gets you out of it.
// Rules and places only. The poses are worked out against the player's own body (choreography/zombie_holds.py), and with
// them come, frame by frame, where the zombie stands as the player sees it (`path`) and where its head and wrists are as
// the bone each of them holds sees it (`grips`). Whoever is really there, it is put in the same place on them.

interface Hold {
  /** Seconds into the blow at which it has you, and lets go. */
  from: number; to: number;
  /** The seconds the teeth go in. `leg`: until this second it is at your leg. */
  bites: number[]; leg?: number;
  /** It is slower to get round you: this far at most, in degrees (`HOLD.side`). */
  round?: number;
}
export const HOLDS: Record<string, Hold> = {
  latch: { from: .42, to: 1.88, bites: [.7, 1.52] },
  pounce: { from: .74, to: 2.34, bites: [1.2, 2] },
  climb: { from: .38, to: 2.82, bites: [.62, 1.86, 2.5], leg: 1.1, round: 100 },              // a leg first, then hand over hand to the neck
};
export const HOLD = {
  /** Closer than this to its place when its hands close, and it has you; farther off it than `lost` later, and it has lost you. Metres. */
  caught: .5, lost: .65,
  /** It hangs on your left, past the gun. Coming from here (degrees round you, 0 ahead, left counts up) it gets there without going through you or the barrel. */
  side: [-25, 168] as [number, number],
  /** How fast you still walk, dragging it along, and how fast you still turn, with all that on your arm. */
  speed: .3, turn: .45,
  /** The share of its health that has to be shot off to make it let go. */
  hurt: .3,
  /** Seconds in which nobody takes hold of you again. */
  rest: 3,
};
/** Every other blow: it claws you from arm's length (`Room`, choreography/zombie_room.py), and beside the barrel, not through
 *  it. `beside`: degrees to your left that clear the gun; `near`: no closer than this between blows; `reach`: how much
 *  farther off you have to be for it to miss. */
export const STAND = { beside: 20, near: 1.1, reach: .3 };
export interface Room { fps: number; front: Float32Array; back: Float32Array }
/** How near it may stand at this second of the blow, `way` round you (radians, 0 ahead). A back has no arms and no gun in the way. */
export function roomAt(r: Room, time: number, way: number) {
  const last = r.front.length - 1, f = Math.max(0, Math.min(last, time * r.fps)), i = Math.floor(f), j = Math.min(last, i + 1), k = f - i, b = ease((Math.abs(way) * 180 / Math.PI - 90) / 60);
  const at = (a: Float32Array) => a[i] * (1 - k) + a[j] * k;
  return at(r.front) * (1 - b) + at(r.back) * b;
}
const ease = (n: number) => { const c = Math.max(0, Math.min(1, n)); return c * c * (3 - 2 * c); };

/** Is this blow, at this second, one that has somebody? */
export const holding = (strike: { name: string; time: number; held?: boolean } | null | undefined) => {
  const h = strike && HOLDS[strike.name];
  return !!h && strike!.time >= h.from && strike!.time < h.to;
};

// ── Where it stands ──────────────────────────────────────────────────────────
export interface Grip { part: "Head" | "LeftHand" | "RightHand"; bone: string; from: number; to: number; first: number; at: Float32Array }
export interface HoldTrack { fps: number; path: Float32Array; grips: Grip[] }
/** Out of the motion file: numbers per move, three a frame. */
export function readHold(m: any, fps: number, unpack: (columns: number[][], scale: number) => Float32Array): HoldTrack {
  const [x, z, turn] = m.path, place = unpack([x, z], 1000), yaw = unpack([turn], 100), path = new Float32Array(yaw.length * 3);
  for (let i = 0; i < yaw.length; i++) { path[i * 3] = place[i * 2]; path[i * 3 + 1] = place[i * 2 + 1]; path[i * 3 + 2] = yaw[i] * Math.PI / 180; }
  return { fps, path, grips: m.grips.map((g: any) => ({ ...g, at: unpack(g.at, 1000) })) };
}
function sample(out: number[], from: Float32Array, frame: number) {
  const last = from.length / 3 - 1, f = Math.max(0, Math.min(last, frame)), i = Math.floor(f), j = Math.min(last, i + 1), k = f - i;
  for (let c = 0; c < 3; c++) out[c] = from[i * 3 + c] * (1 - k) + from[j * 3 + c] * k;
  return out;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Somebody's place and which way they face, as the game turns them (0 looks along -z). */
export interface Frame { x: number; z: number; turn: number }
export interface Stand { x: number; z: number; turn: number }
const spot = [0, 0, 0];
/** Where round somebody a point is: metres off, and radians from straight ahead, their left counting up. */
export function around(f: Frame, x: number, z: number) {
  const dx = x - f.x, dz = z - f.z, s = Math.sin(f.turn), c = Math.cos(f.turn);
  return { far: Math.hypot(dx, dz), way: Math.atan2(-dx * c + dz * s, -dx * s - dz * c) };
}
/** Can it get to its place on your left from there? */
export const comesAt = (name: string, f: Frame, x: number, z: number) => { const d = around(f, x, z).way * 180 / Math.PI; return d > HOLD.side[0] && d < (HOLDS[name].round ?? HOLD.side[1]); };

/** How it came: what is left between where it was and where the move begins, as distance and as the way round you. */
export interface Coming { far: number; way: number; turn: number }
export function coming(track: HoldTrack, f: Frame, x: number, z: number, turn: number): Coming {
  sample(spot, track.path, 0); const a = around(f, x, z);
  return { far: a.far - Math.hypot(spot[0], spot[1]), way: wrap(a.way - Math.atan2(spot[0], spot[1])), turn: wrap(turn - f.turn - spot[2]) };
}
/** Where it should be at this second. It comes round you, never through you: what `from` is off by melts away until the hands close. */
export function standAt(out: Stand, name: string, track: HoldTrack, time: number, f: Frame, from?: Coming): Stand {
  sample(spot, track.path, time * track.fps);
  let far = Math.hypot(spot[0], spot[1]), way = Math.atan2(spot[0], spot[1]), turn = spot[2];
  if (from) {
    const by = HOLDS[name].from, first = 1 - ease(time / (by * .8)), later = 1 - ease(time / by);
    far = Math.max(far + from.far * later, Math.min(1, first * 1.1)); way += from.way * first; turn += from.turn * first;
  }
  const s = Math.sin(f.turn + way), c = Math.cos(f.turn + way);
  out.x = f.x - s * far; out.z = f.z - c * far; out.turn = f.turn + turn;
  return out;
}

/** How much this grip holds at this second, and where it is on the bone it holds (`out`, metres, in the bone's own directions). */
export function gripAt(out: number[], g: Grip, time: number, fps: number) {
  const w = ease((time - g.from) / .14) * (1 - ease((time - g.to + .12) / .12));
  if (w > 0) sample(out, g.at, time * fps - g.first);
  return w;
}
