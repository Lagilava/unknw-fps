// Faces that move: blinks, looking about, the squint behind the sights, shouting and pain.
//
// The movements are recordings of actors (face_clips.ts). The shapes they drive are built into the models by
// src/scripts/face/build-faces.py: a head without them is left alone, so any body can be handed in. How it is all made: docs/faces.md.
// Nothing here moves a joint; it only sets morph weights, after the body is posed.
import { FACE_CLIPS, FACE_SHAPES } from "./face_clips";
import { clamp, ease, follow } from "./body_rig";

const COUNT = FACE_SHAPES.length, RATE = 30;
const at = Object.fromEntries(FACE_SHAPES.map((name, i) => [name, i])) as Record<typeof FACE_SHAPES[number], number>;
type Kind = keyof typeof FACE_CLIPS;

const decoded = new Map<string, Float32Array>();
function frames(kind: Kind, take: number) {
  const key = kind + take, text = FACE_CLIPS[kind][take];
  let out = decoded.get(key);
  if (!out) {
    out = new Float32Array(text.length);
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i] = ((c === 125 ? 92 : c) - 35) / 89; }
    decoded.set(key, out);
  }
  return out;
}
/** Adds a recording's face at `seconds` to `into`, `share` strong. */
function sample(data: Float32Array, seconds: number, share: number, into: Float32Array) {
  const last = data.length / COUNT - 1, f = clamp(seconds * RATE, 0, last), a = Math.floor(f), b = Math.min(last, a + 1), t = f - a;
  for (let i = 0; i < COUNT; i++) into[i] += (data[a * COUNT + i] * (1 - t) + data[b * COUNT + i] * t) * share;
}

/** A recording played by a cutscene: `seconds` into it, covering `share` of the face. */
export interface FaceTake { kind: Kind; seconds: number; share: number }
export interface FaceInput {
  /** A cutscene has the face: these recordings, the lids this far shut, and the eyes exactly where lookLeft and lookDown say. */
  acting?: { takes: FaceTake[]; lids: number };
  /** Eye at the sights, 0 to 1. */
  aim?: number;
  /** How hard the body is working: teeth together, brow down. */
  strain?: number;
  /** Out of breath: mouth open. */
  breath?: number;
  wounds?: number;
  /** Where the eyes go before the head does: radians to their own left, and down. */
  lookLeft?: number; lookDown?: number;
  dead?: boolean;
}

export function createFace(model: any) {
  const heads: { weights: number[]; slot: number[] }[] = [];
  model.traverse((o: any) => {
    const names = o.morphTargetDictionary;
    if (names && "blinkL" in names) heads.push({ weights: o.morphTargetInfluences, slot: FACE_SHAPES.map(n => names[n] ?? -1) });
  });
  const face = new Float32Array(COUNT), clip = new Float32Array(COUNT);
  let blinkIn = 1 + Math.random() * 3, blinkTime = -1, blinkTake = 0;
  let kind: Kind | "" = "", take = 0, time = 0, length = 0, wait = 0, share = 0, power = 1, lastTake = -1;
  let glanceIn = 1, glanceX = 0, glanceY = 0, eyeX = 0, eyeY = 0, aim = 0, strain = 0, breath = 0, slack = 0, clock = Math.random() * 9, resting = true;

  function start(what: Kind, strength: number, seconds?: number) {
    const takes = FACE_CLIPS[what].length;
    take = Math.floor(Math.random() * takes); if (take === lastTake) take = (take + 1) % takes;
    kind = what; lastTake = take; time = 0; wait = 0; power = strength;
    const whole = frames(what, take).length / COUNT / RATE;
    length = seconds ? Math.min(whole, Math.max(.35, seconds)) : whole;
  }
  /** Hurt cuts off anything; `power` 0 to 1. */
  function hurt(strength = 1) { if (kind !== "pain" || time > .25) start("pain", clamp(.55 + strength * .45, 0, 1), .5 + strength * .7); }
  /** Mouth open and working, for as long as the voice lasts, starting `delay` seconds from now. Pain comes first. */
  function shout(seconds?: number, strength = 1, delay = 0) { if (kind !== "pain") { start("shout", strength, seconds); wait = delay; } }

  function update(dt: number, input: FaceInput = {}) {
    if (!heads.length) return;
    clock += dt; face.fill(0);
    const dead = !!input.dead;
    slack = follow(slack, dead ? 1 : 0, dead ? 3 : 20, dt);
    aim = follow(aim, dead ? 0 : input.aim || 0, 11, dt); strain = follow(strain, dead ? 0 : input.strain || 0, 7, dt); breath = follow(breath, dead ? 0 : input.breath || 0, 3, dt);
    const wounds = input.wounds || 0;

    // ── What he is doing ─────────────────────────────────────────────────────
    // One held look, run to and fro so it never quite stands still, with the eye that is off the sights half shut.
    if (aim > .01) { const whole = FACE_CLIPS.aim[0].length / COUNT / RATE; sample(frames("aim", 0), Math.abs((clock * .4) % 2 - 1) * whole, aim, face); face[at.squint] += .5 * aim; face[at.cheeks] += .3 * aim; face[at.blinkL] += .42 * aim * aim; face[at.blinkR] += .08 * aim; face[at.press] += .3 * aim; }
    if (strain > .01) { face[at.browDownL] += .5 * strain; face[at.browDownR] += .45 * strain; face[at.squint] += .4 * strain; face[at.upperUp] += .22 * strain; face[at.lowerDown] += .5 * strain; face[at.stretch] += .45 * strain; }
    if (breath > .01) { const puff = .5 + .5 * Math.sin(clock * 7); face[at.jawOpen] += (.1 + .12 * puff) * breath; face[at.browInUp] += .25 * breath; face[at.funnel] += .1 * puff * breath; }
    face[at.browInUp] += .35 * wounds * (1 - strain); face[at.squint] += .3 * wounds; face[at.jawOpen] += .05 * wounds; face[at.stretch] += .15 * wounds;

    // ── A recording over the top ─────────────────────────────────────────────
    if (wait > 0) wait -= dt;
    else if (kind) {
      time += dt;
      const env = ease(time / .09) * ease((length - time) / .22);
      if (time >= length) kind = "";
      share = env;
      if (kind && env > 0) {
        clip.fill(0);
        const data = frames(kind, take);
        sample(data, time, power, clip);
        for (let i = 0; i < COUNT; i++) face[i] += (clip[i] - face[i]) * env;
      }
    } else share = 0;
    const acting = input.acting;
    if (acting) for (const { kind, seconds, share } of acting.takes) {
      const data = frames(kind, 0), whole = (data.length / COUNT - 1) / RATE;
      clip.fill(0); sample(data, seconds < whole ? seconds : whole - Math.abs((seconds - whole) % .8 - .4) * .5, 1, clip); // past its end the look is held, not frozen
      for (let i = 0; i < COUNT; i++) face[i] += (clip[i] - face[i]) * share;
    }

    // ── Eyes ─────────────────────────────────────────────────────────────────
    if ((glanceIn -= dt) <= 0) { const still = 1 - .8 * aim; glanceX = (Math.random() - .5) * .34 * still; glanceY = (Math.random() - .5) * .16 * still; glanceIn = .35 + Math.random() * 1.9; if (Math.abs(glanceX) > .13 && Math.random() < .4) blinkIn = Math.min(blinkIn, .02); }
    if (acting) { glanceX = glanceY = 0; blinkIn = Math.max(blinkIn, .6); }
    // Eyes jump, they do not glide.
    eyeX = follow(eyeX, dead ? 0 : clamp((input.lookLeft || 0) + glanceX, -.42, .42), 32, dt); eyeY = follow(eyeY, dead ? 0 : clamp((input.lookDown || 0) + glanceY, -.2, .3), 32, dt);
    face[at.lookLeft] = eyeX / .384; face[at.lookDown] += eyeY / .314;
    if (dead) blinkTime = -1;
    else if (blinkTime >= 0) {
      const data = frames("blink", blinkTake);
      blinkTime += dt; clip.fill(0); sample(data, blinkTime, 1, clip);
      for (const i of [at.blinkL, at.blinkR]) face[i] = Math.max(face[i], clip[i]);
      if (blinkTime * RATE >= data.length / COUNT) blinkTime = -1;
    } else if ((blinkIn -= dt * (1 - .75 * aim)) <= 0) { blinkTime = 0; blinkTake = Math.floor(Math.random() * FACE_CLIPS.blink.length); blinkIn = Math.random() < .14 ? .12 : 1.4 + Math.random() * 4.2; }
    if (acting) for (const i of [at.blinkL, at.blinkR]) face[i] = Math.max(face[i], acting.lids);
    if (slack > .01) for (let i = 0; i < COUNT; i++) face[i] += ((i === at.blinkL ? .62 : i === at.blinkR ? .55 : i === at.jawOpen ? .16 : 0) - face[i]) * slack;

    // A squint lifts the lower lid to meet the upper one, so together they may not go further than shut.
    for (const i of [at.blinkL, at.blinkR]) face[i] = clamp(face[i], 0, 1 - .3 * clamp(face[at.squint], 0, 1));
    for (let i = 0; i < COUNT; i++) if (i !== at.lookLeft && i !== at.lookDown) face[i] = clamp(face[i], 0, 1);
    write(); resting = false;
  }
  function write() { for (const { weights, slot } of heads) for (let i = 0; i < COUNT; i++) if (slot[i] >= 0) weights[slot[i]] = face[i]; }
  /** Too far off to see: costs nothing until the next update. */
  function rest() { if (!resting) { face.fill(0); write(); resting = true; } }
  function reset() { kind = ""; blinkTime = -1; slack = aim = strain = breath = 0; }
  return { update, hurt, shout, rest, reset, real: heads.length > 0, _diag: () => ({ kind, take, share, face: Object.fromEntries(FACE_SHAPES.map((n, i) => [n, +face[i].toFixed(3)])) }) };
}
/** Takes the shapes off a model again, for a renderer that is better off without them (WebGPU). */
export function stillFace(model: any) {
  model.traverse((o: any) => {
    if (!o.morphTargetDictionary || !("blinkL" in o.morphTargetDictionary)) return;
    o.geometry.morphAttributes = {}; delete o.morphTargetDictionary; delete o.morphTargetInfluences;
  });
}
export type Face = ReturnType<typeof createFace>;
