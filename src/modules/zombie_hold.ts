// A zombie that has hold of somebody: in which seconds of a blow, with which hand and where, and what gets you out of it.
// Rules and places only. The poses are animated in Blender (choreography/zombie_moves.py, "taking hold of you") against
// somebody standing `near` away; zombie_body.ts lays the hands on the points this file finds on whoever is really there.

type Site = "shoulder" | "leg";
interface Hold {
  /** Seconds into the blow at which the hands close, and let go. */
  from: number; to: number;
  /** Metres between the two bodies meanwhile. `low`: until the second `low[0]` it lies at your feet, `low[1]` away. */
  near: number; low?: [number, number];
  /** Where each hand is: [from, to, place]. Between two places it is on its way. */
  right: [number, number, Site][]; left: [number, number, Site][];
  /** The seconds the teeth go in. */
  bites: number[];
}
export const HOLDS: Record<string, Hold> = {
  latch: { from: .42, to: 1.88, near: .66, right: [[.42, 1.88, "shoulder"]], left: [[.42, 1.88, "shoulder"]], bites: [.7, 1.52] },
  pounce: { from: .74, to: 2.34, near: .66, right: [[.78, 2.34, "shoulder"]], left: [[.8, 2.34, "shoulder"]], bites: [1.2, 2] },
  // Up from the ground: a leg first, then hand over hand to the shoulders.
  climb: { from: .38, to: 2.82, near: .7, low: [1.15, 1.04], right: [[.38, 1, "leg"], [1.26, 2.82, "shoulder"]], left: [[.36, 1.24, "leg"], [1.52, 2.82, "shoulder"]], bites: [.62, 1.86, 2.5] },
};
export const HOLD = {
  /** Farther than this from each other and it has lost you, in metres. */
  lost: 1.25,
  /** How fast you still walk, dragging it along. */
  speed: .3,
  /** The share of its health that has to be shot off to make it let go. */
  hurt: .3,
  /** Seconds in which nobody takes hold of you again. */
  rest: 3,
};
/** Blows that keep farther off than arm's length, in metres: on all fours its head is well ahead of its hips. */
export const STAND: Record<string, number> = { lowClaw: 1.15, lowClawLeft: 1.15, climbMiss: 1.1 };
const ease = (n: number) => { const c = Math.max(0, Math.min(1, n)); return c * c * (3 - 2 * c); };

/** Is this blow, at this second, one that has somebody? */
export const holding = (strike: { name: string; time: number; held?: boolean } | null | undefined) => {
  const h = strike && HOLDS[strike.name];
  return !!h && strike!.time >= h.from && strike!.time < h.to;
};

/** How far apart the two bodies stand at this second of the blow. */
export function apart(name: string, time: number) {
  const h = HOLDS[name]; if (!h) return 0;
  return h.low ? h.low[1] + (h.near - h.low[1]) * ease((time - h.low[0]) / .5) : h.near;
}

type V = { x: number; y: number; z: number };
/** The joints a hand can go for, in the world. */
export interface Body { armL: V; armR: V; legL: V; legR: V; kneeL: V; kneeR: V }
/** Where a wrist goes, how much of the way there it is, and how the hand lies: which way the fingers point and which way the thumb. */
export interface Grip { x: number; y: number; z: number; weight: number; finger: V; thumb: V }
export const newGrip = (): Grip => ({ x: 0, y: 0, z: 0, weight: 0, finger: { x: 0, y: 0, z: 1 }, thumb: { x: 0, y: 1, z: 0 } });

/** Where a hand goes on this body, seen from (x, z). It is worked out from where the zombie stands, not from which way you face:
 *  turn round in its arms and the hands stay on the near sides of you. `side` is 1 for its right hand. */
function place(out: Grip, body: Body, site: Site, side: number, x: number, z: number) {
  const a = site === "shoulder" ? body.armL : body.legL, b = site === "shoulder" ? body.armR : body.legR;
  let mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
  if (site === "leg") { const k = .45; mx += ((body.kneeL.x + body.kneeR.x) / 2 - mx) * k; my += ((body.kneeL.y + body.kneeR.y) / 2 - my) * k; mz += ((body.kneeL.z + body.kneeR.z) / 2 - mz) * k; }
  const d = Math.hypot(mx - x, mz - z) || 1, fx = (mx - x) / d, fz = (mz - z) / d;       // the way it reaches
  const rx = -fz, rz = fx;                                                              // its right hand's side
  const wide = Math.abs((b.x - a.x) * rx + (b.z - a.z) * rz) / 2 + (site === "shoulder" ? .03 : .1), back = site === "shoulder" ? .1 : .06;
  out.x = mx + rx * side * wide - fx * back; out.y = my + (site === "shoulder" ? .1 : 0); out.z = mz + rz * side * wide - fz * back;
  const f = out.finger, t = out.thumb;
  if (site === "shoulder") { f.x = fx - rx * side * .15; f.y = -.62; f.z = fz - rz * side * .15; t.x = -rx * side; t.y = 0; t.z = -rz * side; }   // over the top, fingers down the back of it
  else { f.x = fx - rx * side * .5; f.y = -.1; f.z = fz - rz * side * .5; t.x = 0; t.y = 1; t.z = 0; }                                            // round the outside of the leg
}
/** Where the hand on `side` should be now, and how much of the way there it is. */
export function gripOf(out: Grip, name: string, time: number, side: number, body: Body, x: number, z: number): Grip {
  out.weight = 0; const spans = HOLDS[name]?.[side > 0 ? "right" : "left"]; if (!spans) return out;
  for (let i = 0; i < spans.length; i++) {
    const [from, to, site] = spans[i], next = spans[i + 1];
    if (time < from - .12) break;
    if (time >= to && next && time >= next[0] - .12) continue;
    place(out, body, site, side, x, z);
    out.weight = ease((time - from + .12) / .14) * (1 - ease((time - to) / .14));
    break;
  }
  return out;
}
