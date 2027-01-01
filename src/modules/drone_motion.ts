// The drones' moves, animated in Blender (choreography/drones.py) and kept as plain numbers: thirty poses a second,
// each joint's own turn and shift. This module only plays them; celestial_performance.ts decides which.

export const MOTION_JOINTS = [
  "pelvis", "spine", "chest", "head", "shoulderL", "elbowL", "forearmL", "handL", "shoulderR", "elbowR", "forearmR", "cannonR",
  "padL", "padR", "skirtInL", "skirtInR", "skirtOutL", "skirtOutR", "waist0", "waist1", "waist2", "fingers", "fingertips", "thumb",
  "wing1:0", "wing1:1", "wing1:2", "wing1:3", "wing-1:0", "wing-1:1", "wing-1:2", "wing-1:3",
] as const;
export type MotionJoint = typeof MOTION_JOINTS[number];
const COUNT = MOTION_JOINTS.length;

export interface Move { seconds: number; frames: number; loop: boolean; turn: Array<Float32Array | null>; shift: Array<Float32Array | null>; fan: Float32Array }
export type Moves = Record<string, Move>;

/** One pose of the whole body: a quaternion and an offset from rest for every joint, and the back rods. */
export class MotionPose {
  turn = new Float64Array(COUNT * 4);
  shift = new Float64Array(COUNT * 3);
  fan = 0;
  constructor() { this.rest(); }
  rest() { this.turn.fill(0); for (let i = 3; i < this.turn.length; i += 4) this.turn[i] = 1; this.shift.fill(0); this.fan = 0; }
}

let bank: Record<string, Moves> | null = null, loading: Promise<void> | null = null;

export function readDroneMotion(data: any) {
  if (data?.version !== 1 || !data.kinds) throw new Error("Unknown drone motion file");
  // Each number is the step from the one before it.
  const unpack = (steps: number[], out: Float32Array, at: number, stride: number, scale: number) => {
    let sum = 0;
    for (let i = 0; i < steps.length; i++) { sum += steps[i]; out[i * stride + at] = sum / scale; }
  };
  const kinds: Record<string, Moves> = {};
  for (const [kind, moves] of Object.entries<any>(data.kinds)) {
    kinds[kind] = {};
    for (const [name, m] of Object.entries<any>(moves)) {
      const turn = MOTION_JOINTS.map(joint => {
        const track = m.turn[joint]; if (!track) return null;
        const out = new Float32Array(m.frames * 4);
        for (let axis = 0; axis < 3; axis++) unpack(track[axis], out, axis, 4, 8000);
        for (let i = 0; i < out.length; i += 4) out[i + 3] = Math.sqrt(Math.max(0, 1 - out[i] ** 2 - out[i + 1] ** 2 - out[i + 2] ** 2));
        return out;
      });
      const shift = MOTION_JOINTS.map(joint => {
        const track = m.shift[joint]; if (!track) return null;
        const out = new Float32Array(m.frames * 3);
        for (let axis = 0; axis < 3; axis++) unpack(track[axis], out, axis, 3, 4000);
        return out;
      });
      const fan = new Float32Array(m.frames); unpack(m.fan, fan, 0, 1, 1000);
      kinds[kind][name] = { seconds: m.seconds, frames: m.frames, loop: m.loop, turn, shift, fan };
    }
  }
  bank = kinds;
}

/** Fetched once. Without it the drones still fly, look and flinch, with their arms at rest. */
export function loadDroneMotion(url = "../assets/models/drones/motion.json.gz"): Promise<void> {
  return loading ??= (async () => {
    const reply = await fetch(new URL(url, location.href).href, { cache: "no-cache" });
    if (!reply.ok || !reply.body) throw new Error(`Drone motion: ${reply.status}`);
    readDroneMotion(await new Response(reply.body.pipeThrough(new DecompressionStream("gzip"))).json());
  })().catch(error => { console.warn("Drone motion unavailable:", error); });
}

export const movesFor = (kind: string): Moves => bank?.[kind] ?? {};

/** Mixes `weight` of a move at `time` into the pose: 1 replaces it, less leans towards it. */
export function mixMove(pose: MotionPose, move: Move | undefined, time: number, weight: number) {
  if (!move || weight <= 0) return;
  const last = move.frames - 1, at = move.loop ? ((time / move.seconds) % 1 + 1) % 1 * last : Math.min(1, Math.max(0, time / move.seconds)) * last;
  const f = Math.min(last - 1, Math.floor(at)), k = at - f, w = Math.min(1, weight), q = pose.turn, p = pose.shift;
  for (let j = 0; j < COUNT; j++) {
    const o = j * 4, track = move.turn[j];
    let x = 0, y = 0, z = 0, s = 1;
    if (track) {
      const a = f * 4, b = a + 4, same = track[a] * track[b] + track[a + 1] * track[b + 1] + track[a + 2] * track[b + 2] + track[a + 3] * track[b + 3] < 0 ? -k : k;
      x = track[a] * (1 - k) + track[b] * same; y = track[a + 1] * (1 - k) + track[b + 1] * same; z = track[a + 2] * (1 - k) + track[b + 2] * same; s = track[a + 3] * (1 - k) + track[b + 3] * same;
    }
    const n = 1 / (Math.sqrt(x * x + y * y + z * z + s * s) || 1); x *= n; y *= n; z *= n; s *= n;
    // The short way round, at an even pace.
    let dot = q[o] * x + q[o + 1] * y + q[o + 2] * z + q[o + 3] * s;
    if (dot < 0) { dot = -dot; x = -x; y = -y; z = -z; s = -s; }
    let from = 1 - w, to = w;
    if (dot < .9995) { const angle = Math.acos(dot), sin = Math.sin(angle); from = Math.sin(from * angle) / sin; to = Math.sin(to * angle) / sin; }
    x = q[o] * from + x * to; y = q[o + 1] * from + y * to; z = q[o + 2] * from + z * to; s = q[o + 3] * from + s * to;
    const m = 1 / (Math.sqrt(x * x + y * y + z * z + s * s) || 1); q[o] = x * m; q[o + 1] = y * m; q[o + 2] = z * m; q[o + 3] = s * m;
    const t = j * 3, move3 = move.shift[j];
    for (let axis = 0; axis < 3; axis++) {
      const v = move3 ? move3[f * 3 + axis] * (1 - k) + move3[f * 3 + 3 + axis] * k : 0;
      p[t + axis] += (v - p[t + axis]) * w;
    }
  }
  pose.fan += (move.fan[f] * (1 - k) + move.fan[f + 1] * k - pose.fan) * w;
}
