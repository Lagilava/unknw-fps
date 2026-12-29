// How the people in the story scenes move: recordings of real people, fitted to them by scripts/animate-story-people.py.
// This file only reads them and blends one into the next. No three.js in here.
export const MOVES = ["still", "wait", "hips", "hug", "talk", "tell", "row", "cry", "break", "laugh", "phone", "seatphone", "sit", "lap", "chin", "slump", "eat", "reach", "walk"] as const;
export type MoveName = typeof MOVES[number];
interface Take { n: number; rate: number; head: number[]; hips: number[]; q: Int16Array }
interface Bank { fps: number; bones: string[]; moves: Record<string, Take> }

let bank: Bank | null = null, coming: Promise<void> | null = null;
/** Fetch the recordings. Safe to call as often as you like; without them people stand as they were modelled. */
export function fetchMoves() {
  return coming ||= (async () => {
    const answer = await fetch("../assets/models/story/moves.json.gz");
    if (!answer.ok) throw new Error(String(answer.status));
    const bytes = new Uint8Array(await answer.arrayBuffer());
    // Some servers unpack a .gz on the way.
    const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(bytes);
    const file = JSON.parse(text);
    for (const key in file.moves) { const raw = Uint8Array.from(atob(file.moves[key].q), c => c.charCodeAt(0)); file.moves[key].q = new Int16Array(raw.buffer); }
    bank = file;
  })().catch(error => { console.warn("Story: the recorded moves could not be loaded", error); coming = null; });
}

/** Where a body is: a turn (x, y, z, w) per bone, each inside its parent, how far the hips have moved, and where the head usually is. */
export interface Body { bones: string[]; turns: Float32Array; hips: [number, number, number]; head: [number, number, number] }

function sample(name: MoveName, at: number, out: Body) {
  const take = bank!.moves[name], size = bank!.bones.length * 4, f = ((at * bank!.fps * take.rate) % take.n + take.n) % take.n, a = Math.floor(f), b = (a + 1) % take.n, k = f - a;
  for (let i = 0; i < size; i += 4) {
    const A = a * size + i, B = b * size + i, q = take.q, near = q[A] * q[B] + q[A + 1] * q[B + 1] + q[A + 2] * q[B + 2] + q[A + 3] * q[B + 3] < 0 ? -1 : 1;
    for (let j = 0; j < 4; j++) out.turns[i + j] = q[A + j] * (1 - k) + near * q[B + j] * k;
    level(out.turns, i);
  }
  for (let j = 0; j < 3; j++) { out.hips[j] = take.hips[a * 3 + j] * (1 - k) + take.hips[b * 3 + j] * k; out.head[j] = take.head[j]; }
}
function level(q: Float32Array, i: number) { const l = Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1; for (let j = 0; j < 4; j++) q[i + j] /= l; }
const empty = (): Body => ({ bones: bank!.bones, turns: new Float32Array(bank!.bones.length * 4), hips: [0, 0, 0], head: [0, 0, 0] });

/** One person moving. `to` changes what they do; the old move carries on under the new one until it has taken over. */
export function createMover(first: MoveName = "still", start = 0) {
  let now = { name: first, at: start }, was: { name: MoveName; at: number } | null = null, share = 1, over = 1;
  let a: Body | null = null, b: Body | null = null;
  return {
    get name() { return now.name; },
    /** `seconds` it takes to change over; 0 is a cut. `from` is where in the recording to come in. */
    to(name: MoveName, seconds = 1.1, from = 0) { if (name === now.name && !from) return; was = seconds ? now : null; now = { name, at: from }; share = seconds ? 0 : 1; over = Math.max(.05, seconds); },
    step(dt: number): Body | null {
      if (!bank) return null;
      a ||= empty(); b ||= empty();
      now.at += dt; if (was) was.at += dt; share = Math.min(1, share + dt / over);
      sample(now.name, now.at, a);
      if (!was) return a;
      const k = share * share * (3 - 2 * share); sample(was.name, was.at, b);
      if (share >= 1) was = null;
      for (let i = 0; i < a.turns.length; i += 4) {
        const near = a.turns[i] * b.turns[i] + a.turns[i + 1] * b.turns[i + 1] + a.turns[i + 2] * b.turns[i + 2] + a.turns[i + 3] * b.turns[i + 3] < 0 ? -1 : 1;
        for (let j = 0; j < 4; j++) a.turns[i + j] = a.turns[i + j] * k + near * b.turns[i + j] * (1 - k);
        level(a.turns, i);
      }
      for (let j = 0; j < 3; j++) { a.hips[j] = a.hips[j] * k + b.hips[j] * (1 - k); a.head[j] = a.head[j] * k + b.head[j] * (1 - k); }
      return a;
    },
  };
}
export type Mover = ReturnType<typeof createMover>;
