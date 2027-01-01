// Replays. Every wave is recorded while it is played and can be watched again, always from the player's own camera
// (V swings it round to look behind them, as in play). Nothing is simulated a second time: the recording keeps where
// every body, bone, gun and the camera were, and every sound and effect that was started, and playback puts them back.
// See CLAUDE.md, "Replays".
//
// Storage is change-only: a track keeps a key only when its value moved, plus the frame before, so a bone that holds
// still costs nothing and playback can draw a straight line between keys. Fingers, props on the back and hidden parts
// are nearly free; a full wave of twenty enemies is some tens of megabytes.

type Obj = any;

/** Frames a second kept. Playback draws between them, so this is smoothness of fast moves, not frame rate. */
export const REPLAY_RATE = 30;
/** Bodies further than this from the camera are kept half as often, and those beyond FAR a third as often. They take turns. */
const NEAR = 12, FAR = 32;
/** How long the fall is kept after the player goes down, and how much of the wave clear. */
export const REPLAY_TAIL = 3.5;

/** What the game says about the camera and the player in one frame. Indices into `ReplayRecording.view`. */
export const VIEW = {
  x: 0, y: 1, z: 2, yaw: 3, pitch: 4, cx: 5, cy: 6, cz: 7, qx: 8, qy: 9, qz: 10, qw: 11, fov: 12,
  back: 13, side: 14, ads: 15, sight: 16, gun: 17, hp: 18, maxHp: 19, mag: 20, ammo: 21, score: 22, kills: 23,
  // The shared flash light (gun flash, fire) where it stood in the world, and the exposure the frame was drawn with.
  flash: 24, flashX: 25, flashY: 26, flashZ: 27, flashColor: 28, flashReach: 29, exposure: 30,
} as const;
export const VIEW_SIZE = 31;

const NO_FRAMES = new Uint32Array(0), NO_VALS = new Float32Array(0);
let onlyFrame = NO_FRAMES; // shared by everything first seen in the same frame, never written to again

/** One value over time, kept only where it changed. */
class Keys {
  // Made only when something moves: an enemy has a hundred parts, most of them never do, and a whole wave comes at once.
  frames = NO_FRAMES;
  vals = NO_VALS;
  n = 0;
  private last: Float32Array;
  private prev: Float32Array;
  private prevFrame = -1;
  constructor(readonly w: number, readonly thr: number, readonly quat = false) {
    this.last = this.prev = NO_VALS;
  }
  get bytes() { return this.frames.byteLength + this.vals.byteLength; }
  private store(frame: number, v: ArrayLike<number>) {
    const n = this.n, w = this.w;
    if (n === this.frames.length) {
      // What moves at all moves often: from one straight to 64, as thousands of these growing 2, 4, 8, 16, 32 held up fights.
      const room = Math.max(64, n * 2);
      const frames = new Uint32Array(room); frames.set(this.frames); this.frames = frames;
      const vals = new Float32Array(room * w); vals.set(this.vals); this.vals = vals;
    }
    this.frames[n] = frame;
    const vals = this.vals, last = this.last;
    for (let i = 0, o = n * w; i < w; i++) last[i] = vals[o + i] = v[i];
    this.n = n + 1;
  }
  /** Returns the bytes this push added. `v` may be turned round (a quaternion and its negative are one turn). */
  push(frame: number, v: Float32Array): number {
    const w = this.w, before = this.n;
    if (this.quat && this.n) {
      let dot = 0;
      for (let i = 0; i < 4; i++) dot += v[i] * this.last[i];
      if (dot < 0) for (let i = 0; i < 4; i++) v[i] = -v[i];
    }
    if (!this.n) {
      // One small list for all three until it moves: the second key copies them out (store grows) before anything changes.
      this.vals = this.last = this.prev = v.slice(0, w);
      this.frames = onlyFrame[0] === frame ? onlyFrame : (onlyFrame = new Uint32Array([frame]));
      this.n = 1;
    } else {
      let moved = false;
      for (let i = 0; i < w; i++) if (Math.abs(v[i] - this.last[i]) > this.thr) { moved = true; break; }
      if (moved) {
        if (this.prev === this.last) this.prev = this.last.slice();
        // The frame before the move, so the line drawn between keys starts when the move did.
        if (this.prevFrame > this.frames[this.n - 1]) this.store(this.prevFrame, this.prev);
        this.store(frame, v);
      }
    }
    if (this.prev !== this.last) this.prev.set(v);
    this.prevFrame = frame;
    return (this.n - before) * (4 + 4 * w);
  }
  private find(f: number) {
    let lo = 0, hi = this.n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.frames[mid] <= f) lo = mid; else hi = mid - 1; }
    return lo;
  }
  /** The value at a frame that may fall between frames. Before the first key it is the first key. */
  sample(f: number, out: Float32Array | number[], step = false) {
    const w = this.w, i = this.find(f), fr = this.frames;
    if (step || i >= this.n - 1 || f <= fr[i]) { for (let k = 0; k < w; k++) out[k] = this.vals[i * w + k]; return; }
    const t = (f - fr[i]) / (fr[i + 1] - fr[i]), a = i * w, b = a + w;
    for (let k = 0; k < w; k++) out[k] = this.vals[a + k] + (this.vals[b + k] - this.vals[a + k]) * t;
    if (this.quat) { const l = Math.hypot(out[0], out[1], out[2], out[3]) || 1; for (let k = 0; k < 4; k++) out[k] /= l; }
  }
  first() { return this.n ? this.frames[0] : Infinity; }
}

/** A thing that moves as one (a body, a gun) and everything under it. Index 0 is the thing itself. */
interface Actor {
  root: Obj;
  /** Held in a hand or lying in the world: posed after the bodies, in whatever it hangs from at playback. */
  attached: boolean;
  nodes: Obj[];
  p: Keys[]; q: Keys[]; s: Keys[]; v: Keys[];
  /** A muzzle flash's age, where there is one. */
  u: (Keys | null)[];
  /** Whether the thing was in the world at all. */
  shown: Keys;
  /** Frame it was last kept in full, for bodies far from the camera. */
  kept: number;
}

export interface ReplayEvent { t: number; kind: string; args: any[] }
export interface ReplayMark { t: number; kind: "kill" | "headshot" | "hurt" | "down" }

export interface ReplayRecording {
  id: number;
  wave: number;
  dark: boolean;
  run: number;
  times: Float32Array;
  frames: number;
  view: Float32Array;
  events: ReplayEvent[];
  marks: ReplayMark[];
  actors: Actor[];
  byRoot: Map<Obj, Actor>;
  duration: number;
  bytes: number;
  /** Stopped keeping frames: too big, or the wave is over. */
  full: boolean;
  ended: boolean;
  /** Why it ended: "cleared", "down" or "" while it goes on. */
  outcome: string;
}

/** What the game tells the recorder and lets the player do. All of it is plain reads and writes of game state. */
export interface ReplayHooks {
  scene: Obj;
  /** Is a wave being played right now, and which; null when not. */
  now(): null | { wave: number; dark: boolean; run: number; tail: boolean; outcome?: string };
  player(): Obj | null;
  /** Guns and the loose magazine: posed in whatever they hang from. */
  attachments(): Obj[];
  /** Every enemy body in the world now, alive or still falling. */
  enemies(): Obj[];
  /** Every enemy body that could be drawn, to hide the ones not in the recording while it plays. */
  allEnemies(): Obj[];
  /** Fills one frame of VIEW numbers. */
  view(out: Float32Array): void;
  eye(): { x: number; y: number; z: number };
  /** Puts the camera where the recording says, with `back` (0..1) of the look behind. */
  putView(v: Float32Array, back: number, side: number): void;
  saveView(): () => void;
  /** Hides the menus, death screen and HUD while it plays, and brings them back. */
  cover(on: boolean): void;
  tickFx(dt: number): void;
  clearFx(): void;
  listen(): void;
  render(): void;
  /** The weather of the recorded wave, or back to the live one (null). */
  weather(wave: number | null): void;
  budget: number;
  keep: number;
}

const scratch = new Float32Array(4);

/** Copies what an effect was started with, so a vector changed afterwards does not change the replay. */
function keepArg(value: any, depth = 0): any {
  if (value == null || typeof value !== "object") return value;
  if (value.isVector3 || value.isColor || value.isVector2 || value.isQuaternion) return value.clone();
  if (value.isObject3D || value.isMaterial || value.isTexture) return value;
  if (ArrayBuffer.isView(value)) return (value as any).slice();
  if (depth > 2) return value;
  if (Array.isArray(value)) return value.map(v => keepArg(v, depth + 1));
  if (Object.getPrototypeOf(value) === Object.prototype) {
    const out: any = {};
    for (const key in value) out[key] = keepArg(value[key], depth + 1);
    return out;
  }
  return value;
}

export function createReplay(THREE: any, hooks: ReplayHooks) {
  const recordings: ReplayRecording[] = [];
  const handlers: Record<string, (...args: any[]) => any> = {};
  let rec: ReplayRecording | null = null;
  let nextId = 1, clock = 0, sinceFrame = 1, tail = 0, depth = 0, enabled = true;
  const attachSet = new Set<Obj>();
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  const tmpM = new THREE.Matrix4(), tmpInv = new THREE.Matrix4();
  const vecP = new Float32Array(3), vecQ = new Float32Array(4), vecS = new Float32Array(3), vecV = new Float32Array(1);

  // ── Recording ──────────────────────────────────────────────────────────────
  function begin(now: { wave: number; dark: boolean; run: number }) {
    if (recordings.length && recordings[0].run !== now.run) recordings.length = 0; // a new run forgets the last one's
    rec = {
      id: nextId++, wave: now.wave, dark: now.dark, run: now.run,
      times: new Float32Array(1024), frames: 0, view: new Float32Array(1024 * VIEW_SIZE),
      events: [], marks: [], actors: [], byRoot: new Map(), duration: 0, bytes: 0, full: false, ended: false, outcome: "",
    };
    recordings.push(rec);
    clock = 0; sinceFrame = 1; tail = 0;
    trim();
  }

  function end(outcome = "") {
    if (!rec) return;
    rec.ended = true;
    if (outcome && !rec.outcome) rec.outcome = outcome;
    rec = null;
  }

  /** Keeps the newest recordings that fit the memory budget. The one being recorded is never dropped. */
  function trim() {
    while (recordings.length > hooks.keep) recordings.shift();
    let total = recordings.reduce((sum, r) => sum + r.bytes, 0);
    while (recordings.length > 1 && total > hooks.budget && recordings[0] !== rec) total -= recordings.shift()!.bytes;
  }

  function listNodes(root: Obj) {
    const nodes = [root];
    const walk = (o: Obj) => {
      for (const child of o.children) {
        if (attachSet.has(child) || child.isLight || child.isCamera) continue;
        nodes.push(child);
        walk(child);
      }
    };
    walk(root);
    return nodes;
  }

  function actorFor(root: Obj, attached: boolean) {
    let actor = rec!.byRoot.get(root);
    if (actor) return actor;
    const nodes = listNodes(root);
    actor = {
      root, attached, nodes, kept: -99,
      p: nodes.map(() => new Keys(3, .0008)),
      q: nodes.map(() => new Keys(4, .0009, true)),
      s: nodes.map(() => new Keys(3, .0015)),
      v: nodes.map(() => new Keys(1, .5)),
      u: nodes.map(n => (n.material?.uniforms?.uAge ? new Keys(1, .01) : null)),
      shown: new Keys(1, .5),
    };
    rec!.byRoot.set(root, actor);
    rec!.actors.push(actor);
    // Bodies first, then what hangs from them.
    rec!.actors.sort((a, b) => Number(a.attached) - Number(b.attached));
    return actor;
  }

  function inWorld(o: Obj) {
    for (let node = o; node; node = node.parent) {
      if (node === hooks.scene) return true;
      if (!node.visible && node !== o) return false;
    }
    return false;
  }

  function keepActor(actor: Actor, frame: number, full: boolean) {
    const r = rec!, root = actor.root;
    const shown = root.visible && inWorld(root) && !root.userData.replayGone;
    vecV[0] = shown ? 1 : 0;
    r.bytes += actor.shown.push(frame, vecV);
    if (!shown || !full) return;
    actor.kept = frame;
    const nodes = actor.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (i === 0 && n.parent !== hooks.scene) {
        n.updateWorldMatrix(true, false);
        n.matrixWorld.decompose(tmpP, tmpQ, tmpS);
        vecP[0] = tmpP.x; vecP[1] = tmpP.y; vecP[2] = tmpP.z;
        vecQ[0] = tmpQ.x; vecQ[1] = tmpQ.y; vecQ[2] = tmpQ.z; vecQ[3] = tmpQ.w;
        vecS[0] = tmpS.x; vecS[1] = tmpS.y; vecS[2] = tmpS.z;
      } else {
        vecP[0] = n.position.x; vecP[1] = n.position.y; vecP[2] = n.position.z;
        vecQ[0] = n.quaternion.x; vecQ[1] = n.quaternion.y; vecQ[2] = n.quaternion.z; vecQ[3] = n.quaternion.w;
        vecS[0] = n.scale.x; vecS[1] = n.scale.y; vecS[2] = n.scale.z;
      }
      r.bytes += actor.p[i].push(frame, vecP) + actor.q[i].push(frame, vecQ) + actor.s[i].push(frame, vecS);
      if (i) { vecV[0] = n.visible ? 1 : 0; r.bytes += actor.v[i].push(frame, vecV); }
      const u = actor.u[i];
      if (u) { vecV[0] = n.material.uniforms.uAge.value; r.bytes += u.push(frame, vecV); }
    }
  }

  function keepFrame() {
    const r = rec!, frame = r.frames;
    if (frame === r.times.length) {
      const times = new Float32Array(frame * 2); times.set(r.times); r.times = times;
      const view = new Float32Array(frame * 2 * VIEW_SIZE); view.set(r.view); r.view = view;
    }
    r.times[frame] = clock;
    hooks.view(r.view.subarray(frame * VIEW_SIZE, (frame + 1) * VIEW_SIZE));
    const eye = hooks.eye();
    attachSet.clear();
    for (const a of hooks.attachments()) if (a) attachSet.add(a);
    const body = hooks.player();
    if (body) keepActor(actorFor(body, false), frame, true);
    for (const a of attachSet) keepActor(actorFor(a, true), frame, true);
    const present = new Set<Obj>();
    let turn = 0;
    for (const root of hooks.enemies()) {
      if (!root || present.has(root)) continue;
      present.add(root);
      const actor = actorFor(root, false);
      const away = Math.hypot(root.position.x - eye.x, root.position.z - eye.z), every = away > FAR ? 3 : away > NEAR ? 2 : 1;
      keepActor(actor, frame, frame - actor.kept >= every && (frame - actor.kept > every || (frame + turn++) % every === 0));
    }
    // Bodies that left the world since: say so once, or they would stand there to the end.
    for (const actor of r.actors) if (!actor.attached && actor.root !== body && !present.has(actor.root)) {
      vecV[0] = 0; r.bytes += actor.shown.push(frame, vecV);
    }
    r.frames = frame + 1;
    r.duration = clock;
    r.bytes += 4 + VIEW_SIZE * 4;
    if (r.bytes > hooks.budget * .85) r.full = true;
  }

  /** Once a frame, with the real seconds that passed. */
  function tick(dt: number) {
    if (playing.on) return;
    const now = enabled ? hooks.now() : null;
    if (!now) return; // paused, a scene, the menu: the recording waits

    if (rec && (rec.run !== now.run || rec.wave !== now.wave)) end();
    if (!rec) {
      if (now.tail) return; // a wave that ended before it was recorded
      // Going on with a wave after a pause or a replay: the same recording, if it is still this wave's.
      const last = recordings[recordings.length - 1];
      if (last && !last.ended && last.run === now.run && last.wave === now.wave) rec = last;
      else begin(now);
    }
    const r = rec!;
    if (now.tail) { tail += dt; if (tail > REPLAY_TAIL) { end(now.outcome); return; } }
    else tail = 0;
    if (r.full) return;
    // The frame is stamped with the time its pose belongs to; effects started since carry the same clock.
    sinceFrame += dt;
    if (sinceFrame >= 1 / REPLAY_RATE - 1e-4 || !r.frames) { sinceFrame = 0; keepFrame(); }
    clock += Math.min(dt, .1);
  }

  /** The recorder hears an effect being started. Nested effects are started again by their outer one. */
  function push(kind: string, args: any[]) {
    if (!rec || rec.full || playing.on || depth) return;
    rec.events.push({ t: clock, kind, args: args.map(a => keepArg(a)) });
    rec.bytes += 48 + args.length * 16;
  }

  /** Records every call of `object[method]` and replays it with the same arguments. */
  function wrap(object: any, method: string, kind: string, keep?: (...args: any[]) => boolean) {
    if (!object || typeof object[method] !== "function") return;
    const original = object[method].bind(object);
    handlers[kind] = original;
    object[method] = (...args: any[]) => {
      if (rec && !playing.on && !depth && (!keep || keep(...args))) push(kind, args);
      depth++;
      try { return original(...args); } finally { depth--; }
    };
  }

  /** For effects the game starts in its own functions: `note` records, `on` says how to play it back. */
  function note(kind: string, ...args: any[]) { push(kind, args); }
  function on(kind: string, handler: (...args: any[]) => any) { handlers[kind] = handler; }
  /** Something to point at on the timeline. */
  function mark(kind: ReplayMark["kind"]) { if (rec && !playing.on && !rec.full) rec.marks.push({ t: clock, kind }); }
  /** Effects started inside `fn` are not recorded by themselves. */
  function within<T>(fn: () => T): T { depth++; try { return fn(); } finally { depth--; } }

  // ── Playback ───────────────────────────────────────────────────────────────
  const playing = {
    on: false, rec: null as ReplayRecording | null, t: 0, speed: 1, paused: false,
    back: 0, backVel: 0, lookBehind: false, cursor: 0,
    saved: [] as { o: Obj; parent: Obj; visible: boolean; p: any; r: any; s: any; u?: number }[],
    hidden: [] as Obj[], added: [] as Obj[], restoreView: null as null | (() => void), onExit: null as null | (() => void),
  };
  const viewNow = new Float32Array(VIEW_SIZE), viewA = new Float32Array(VIEW_SIZE);

  function frameAt(r: ReplayRecording, t: number) {
    const n = r.frames;
    if (n < 2) return 0;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.times[mid] <= t) lo = mid; else hi = mid - 1; }
    if (lo >= n - 1) return n - 1;
    const span = r.times[lo + 1] - r.times[lo];
    return lo + (span > 0 ? Math.min(1, Math.max(0, (t - r.times[lo]) / span)) : 0);
  }

  function sampleView(r: ReplayRecording, f: number, out: Float32Array) {
    const i = Math.floor(f), j = Math.min(r.frames - 1, i + 1), t = f - i;
    const a = i * VIEW_SIZE, b = j * VIEW_SIZE;
    for (let k = 0; k < VIEW_SIZE; k++) out[k] = r.view[a + k] + (r.view[b + k] - r.view[a + k]) * t;
    // Turns go the short way round, and a quaternion and its negative are the same turn.
    const dy = r.view[b + VIEW.yaw] - r.view[a + VIEW.yaw];
    out[VIEW.yaw] = r.view[a + VIEW.yaw] + (dy - Math.round(dy / (2 * Math.PI)) * 2 * Math.PI) * t;
    let dot = 0;
    for (let k = 0; k < 4; k++) dot += r.view[a + VIEW.qx + k] * r.view[b + VIEW.qx + k];
    const sign = dot < 0 ? -1 : 1;
    let len = 0;
    for (let k = 0; k < 4; k++) { const v = r.view[a + VIEW.qx + k] + (sign * r.view[b + VIEW.qx + k] - r.view[a + VIEW.qx + k]) * t; out[VIEW.qx + k] = v; len += v * v; }
    len = Math.sqrt(len) || 1;
    for (let k = 0; k < 4; k++) out[VIEW.qx + k] /= len;
    // Numbers that are not in between: the gun in hand, and the flash light's colour and place.
    for (const k of [VIEW.gun, VIEW.flashX, VIEW.flashY, VIEW.flashZ, VIEW.flashColor, VIEW.flashReach]) out[k] = r.view[(t < .5 ? a : b) + k];
  }

  function save(o: Obj) {
    playing.saved.push({ o, parent: o.parent, visible: o.visible, p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone(),
      u: o.material?.uniforms?.uAge?.value });
  }

  function pose(r: ReplayRecording, f: number) {
    for (const actor of r.actors) {
      const root = actor.root;
      if (root.userData.replayGone) continue;
      const shown = f >= actor.shown.first() && (actor.shown.sample(f, scratch, true), scratch[0] > .5);
      if (!shown) { root.visible = false; continue; }
      if (!root.parent) { hooks.scene.add(root); playing.added.push(root); }
      root.visible = true;
      const nodes = actor.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!actor.p[i].n) continue;
        actor.p[i].sample(f, vecP); actor.q[i].sample(f, vecQ); actor.s[i].sample(f, vecS);
        if (i === 0 && root.parent !== hooks.scene) {
          tmpP.fromArray(vecP); tmpQ.fromArray(vecQ); tmpS.fromArray(vecS);
          root.parent.updateWorldMatrix(true, false);
          tmpM.compose(tmpP, tmpQ, tmpS).premultiply(tmpInv.copy(root.parent.matrixWorld).invert());
          tmpM.decompose(root.position, root.quaternion, root.scale);
        } else {
          n.position.fromArray(vecP); n.quaternion.fromArray(vecQ); n.scale.fromArray(vecS);
        }
        if (i && actor.v[i].n) { actor.v[i].sample(f, scratch, true); n.visible = scratch[0] > .5; }
        const u = actor.u[i];
        if (u?.n) { u.sample(f, scratch); n.material.uniforms.uAge.value = scratch[0]; }
      }
      if (!actor.attached) root.updateMatrixWorld(true); // so what hangs from it is placed against this frame's bones
    }
  }

  /** Effects between two moments, played forward. */
  function fire(r: ReplayRecording, to: number) {
    const events = r.events;
    while (playing.cursor < events.length && events[playing.cursor].t <= to) {
      const e = events[playing.cursor++];
      const handler = handlers[e.kind];
      if (!handler) continue;
      if (e.kind === "audio" && (playing.speed > 2.01 || playing.speed < .24)) continue;
      try { handler(...e.args); } catch (error) { console.warn("[replay] effect", e.kind, error); }
    }
  }

  function seek(t: number) {
    const r = playing.rec;
    if (!r) return;
    playing.t = Math.max(0, Math.min(r.duration, t));
    hooks.clearFx();
    // Effects already under way are not started half way: the next one starts clean.
    let lo = 0, hi = r.events.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (r.events[mid].t < playing.t) lo = mid + 1; else hi = mid; }
    playing.cursor = lo;
  }

  function start(r: ReplayRecording, onExit?: () => void) {
    if (playing.on) stop();
    if (rec === r) { rec = null; } // it goes on afterwards
    const actors = r.actors;
    playing.saved = []; playing.hidden = []; playing.added = [];
    for (const actor of actors) for (const n of actor.nodes) save(n);
    const inRecording = new Set(actors.map(a => a.root));
    for (const mesh of hooks.allEnemies()) if (mesh && !inRecording.has(mesh) && mesh.visible) { mesh.visible = false; playing.hidden.push(mesh); }
    playing.restoreView = hooks.saveView();
    playing.onExit = onExit || null;
    Object.assign(playing, { on: true, rec: r, speed: 1, paused: false, back: 0, backVel: 0, lookBehind: false });
    hooks.cover(true);
    hooks.weather(r.wave);
    seek(0);
  }

  function stop() {
    if (!playing.on) return;
    hooks.clearFx();
    for (const root of playing.added) root.parent?.remove(root);
    for (let i = playing.saved.length - 1; i >= 0; i--) {
      const s = playing.saved[i], o = s.o;
      if (s.parent && o.parent !== s.parent) s.parent.add(o);
      o.visible = s.visible; o.position.copy(s.p); o.rotation.copy(s.r); o.scale.copy(s.s); // as angles: a turn past 90 degrees comes back from a quaternion flipped, and the player faced the camera
      if (s.u !== undefined && o.material?.uniforms?.uAge) o.material.uniforms.uAge.value = s.u;
    }
    for (const mesh of playing.hidden) mesh.visible = true;
    playing.saved = []; playing.hidden = []; playing.added = [];
    playing.restoreView?.();
    hooks.weather(null);
    hooks.cover(false);
    playing.on = false;
    const exit = playing.onExit; playing.onExit = null; playing.rec = null;
    exit?.();
  }

  /** One drawn frame of playback, with the real seconds that passed. */
  function frame(dt: number) {
    const r = playing.rec;
    if (!r) return;
    dt = Math.min(dt, .1);
    const from = playing.t;
    if (!playing.paused) {
      playing.t = Math.min(r.duration, playing.t + dt * playing.speed);
      if (playing.t >= r.duration) playing.paused = true;
    }
    if (playing.t > from) fire(r, playing.t);
    const f = frameAt(r, playing.t);
    pose(r, f);
    sampleView(r, f, viewNow);
    // Looking behind: the player's own look-backs play as they happened, V turns it round for the replay too.
    const target = playing.lookBehind ? 1 : viewNow[VIEW.back];
    const rate = target > playing.back ? 9 : 7, fade = Math.exp(-rate * dt);
    const off = playing.back - target, push2 = playing.backVel + rate * off;
    playing.back = Math.max(0, Math.min(1, target + (off + push2 * dt) * fade));
    playing.backVel = (playing.backVel - rate * push2 * dt) * fade;
    hooks.putView(viewNow, playing.back, viewNow[VIEW.side] < 0 ? -1 : 1);
    hooks.listen();
    hooks.tickFx(playing.paused ? 0 : dt * playing.speed);
    hooks.render();
  }

  /** What the replay screen shows. */
  function status() {
    const r = playing.rec;
    if (!r) return null;
    viewA.set(viewNow);
    return { rec: r, t: playing.t, duration: r.duration, paused: playing.paused, speed: playing.speed, lookBehind: playing.lookBehind, view: viewA };
  }

  return {
    tick, wrap, note, on, mark, within, start, stop, frame, seek, status, end,
    get recording() { return rec; },
    get playing() { return playing.on; },
    /** Finished or going-on recordings of this run, oldest first. */
    list: () => recordings.filter(r => r.frames > 1),
    setEnabled(on: boolean) { enabled = on; if (!on) { end(); recordings.length = 0; } },
    play(pause?: boolean) { if (!playing.rec) return; playing.paused = pause ?? !playing.paused; if (!playing.paused && playing.t >= playing.rec.duration) seek(0); },
    setSpeed(speed: number) { playing.speed = speed; },
    lookBehind(on?: boolean) { playing.lookBehind = on ?? !playing.lookBehind; },
    clear() { end(); recordings.length = 0; },
    /** How the wave being recorded went: "cleared" or "down". */
    result(kind: string) { if (rec && !rec.outcome) rec.outcome = kind; },
  };
}

export type Replay = ReturnType<typeof createReplay>;
