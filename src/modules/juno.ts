// The story, staged. One wave is one weekly show, and the game is one year of them. Between shows you are frozen, and
// on some Wednesdays Juno comes to the visitors' window. Then she stops coming. Also the opening and the endings.
// The hidden layer is explained in CLAUDE.md, "The story".
// There are no voices, only subtitles: the words are in juno_lines.ts, the picture is story_stage.ts, and SCENES below is
// the acting: what somebody does on which line, and what the camera does about it.
import LINES, { type Line } from "./juno_lines";
import { fetchPerson } from "./story_people";
import { perform, speaks } from "./story_acting";
import { createStage, fetchShot, type GradeName, type Look, type Pose, type ShotName, type Stage } from "./story_stage";

export type LineId = keyof typeof LINES;
export const LINE = LINES as Record<LineId, Line>;
export const phrases = (id: LineId) => LINE[id].say.map(said => typeof said === "string" ? said : said[0]);
/** The whole message as text, for the archive. */
export const textOf = (id: LineId) => phrases(id).map(text => text.startsWith("♪") ? `(She sings: “${text.slice(2)}”)` : text).join(" ");
/** One or two sentences of it, for the menu and the death screen. */
export const quoteOf = (id: LineId) => (LINE[id].quote || [0]).map(i => phrases(id)[i]).join(" ");

/** The show runs for a year of weekly episodes. Clearing this wave is the end of the game. */
export const LAST_WEEK = 52;
/** The week Juno dies, on her way home from work. Nobody tells you until week 44. */
export const LOST_WEEK = 33;
/** Who is waiting once `cleared` waves are behind you, if anyone is. */
export const messageFor = (cleared: number): LineId | null =>
  (Object.keys(LINE) as LineId[]).find(id => LINE[id].wave === cleared) || null;

interface Voice { stop(fade?: number): void }
export interface StoryAudio {
  play(name: string, options?: { volume?: number; jitter?: number; priority?: number; loop?: boolean; delay?: number }): Voice | null;
  duck(buses: Array<"music" | "world" | "voices" | "weapons">, amount: number, hold?: number, release?: number): void;
}

// ── The acting ─────────────────────────────────────────────────────────────
/** On line `phrase`, `after` seconds in, ease to `pose` at `rate` (CUT is a cut), or cut to one of the SHOTS. */
type Cue = [phrase: number, pose: Partial<Pose> | ShotName, rate?: number, after?: number];
interface Scene { look: Look; from?: Partial<Pose>; cues: Cue[]; mood?: GradeName; late?: number }
const CUT = 99;
/** Framings of whoever is at the glass. A cut goes to one of these; the slow pushes happen inside them. */
const WIDE: Partial<Pose> = { zoom: 1, panX: 0, panY: 0, orbit: 0 };
const CLOSE: Partial<Pose> = { zoom: 1.62, panX: 0, panY: .10, orbit: 0 };
const SIDE: Partial<Pose> = { zoom: 1.45, panX: .02, panY: .09, orbit: .62 };
const HAND: Partial<Pose> = { zoom: 1.5, panX: .16, panY: -.06, orbit: 0 };

/** On the bus you sit at the edge of the picture; a close-up brings you in from it. */
const SEAT: Partial<Pose> = { ...WIDE, x: -.30 }, SEAT_CLOSE: Partial<Pose> = { ...CLOSE, x: -.05, panY: .07 }, SEAT_SIDE: Partial<Pose> = { ...SEAT_CLOSE, zoom: 1.35, orbit: -.45 };

const RED: Look["coat"] = [.24, .028, .018], CARDIGAN: Look["coat"] = [.035, .095, .070];
const SCHOOL: Look = { who: "juno_17", grey: 0, coat: RED }, WORK: Look = { who: "juno_library", grey: 0, coat: CARDIGAN, shirt: [.24, .22, .18] };
const ADEYEMI: Look = { who: "adeyemi_60", grey: .55, coat: [.10, .055, .085], shirt: [.16, .13, .09], height: 1.60 };
const VEY: Look = { who: "vey_52", grey: .35, coat: [.030, .032, .055], shirt: [.42, .40, .36], height: 1.80 };

const SCENES: Partial<Record<LineId, Scene>> = {
  // Furious. Stands well back, comes at the glass, then can't look.
  juno_1: { look: SCHOOL, from: { near: -.5, yaw: .5, x: -.05, angry: .5, sad: 0 }, cues: [
    [0, { yaw: .1, angry: .6 }, 4], [1, { yaw: .3, near: -.3, angry: .4, sad: .3 }, 2], [2, { yaw: 0, near: 0, brows: .3, angry: .6 }, 4], [3, { ...CLOSE, near: .2 }, CUT], [3, { pitch: -.04, angry: .95, brows: 0 }, 6],
    [4, { ...WIDE, near: .55 }, CUT], [4, { x: 0, angry: .8, sad: .3 }, 2.5], [5, { near: .65, angry: .1, sad: .8, cry: .2, zoom: 1.25, panY: .06 }, .8], [6, { near: .2, yaw: .45, pitch: .12, angry: .2, sad: .6, cry: 0 }, 2], [7, WIDE, CUT], [7, { yaw: 0, pitch: 0, angry: .8, brows: .2 }, 6], [7, { near: -.3, yaw: .75, x: -.10, angry: .2, sad: .9, cry: .35 }, 1.6, 3]] },
  // Straight from school. Sings without noticing, notices, stops.
  juno_2: { look: SCHOOL, from: { near: 0, pitch: .1, roll: .04, sad: .2 }, cues: [
    [0, { pitch: 0, roll: 0, smile: .3 }], [1, { yaw: .4, brows: .2, smile: .1 }, 3], [2, { yaw: 0, near: .6, brows: .35, sad: .3, smile: 0, zoom: 1.35, panY: .08 }, 1.2], [3, { near: .45, sad: .5, smile: .1, brows: 0, zoom: 1, panY: 0 }, 1.6], [4, { yaw: .3, pitch: .1, smile: .6, sad: .1 }, 4],
    [5, SIDE, CUT], [5, { yaw: .1, pitch: .16, roll: .05, smile: .2, sad: .3 }, 1.4], [6, { pitch: .05, smile: 0, sad: .8 }, 3], [6, { ...CLOSE, yaw: 0, roll: 0 }, CUT, 1.8], [7, WIDE, CUT], [7, { pitch: 0, near: .6, smile: .3, sad: .5, hand: 1, handX: .19, handY: 1.46 }, 2]] },
  juno_4: { look: SCHOOL, from: { near: .1, yaw: .3, sad: .3 }, cues: [
    [0, { yaw: 0, near: .3, smile: .2 }, 2], [1, { yaw: -.15, smile: .3, brows: .2 }, 2], [2, { yaw: .3, brows: .4, smile: .35 }, 2.5], [3, { ...CLOSE }, CUT], [3, { yaw: 0, near: .5, sad: .5, smile: 0, brows: 0 }, 1.6], [4, { ...WIDE }, CUT], [4, { yaw: -.3, smile: .3, brows: .4 }, 3], [5, { yaw: .1, smile: .25, sad: .4 }, 2], [5, { yaw: 0, pitch: .08, smile: 0, sad: .6 }, 1.4, 2], [6, { hand: 1, handY: 1.48, near: .6 }, 1.8]] },
  // The one happy visit. Holds the badge up to the glass, then says what she really came to say.
  juno_7: { look: WORK, from: { near: .3, smile: .6, brows: .3, sad: 0 }, cues: [
    [0, { near: .6, smile: .8 }, 3], [1, { yaw: .15, roll: .05, smile: .8, brows: .2 }, 2], [2, { hand: 1, handX: .15, handY: 1.34, smile: 1 }, 3], [2, HAND, CUT, .9], [3, { ...WIDE, hand: 0 }, CUT], [3, { near: .5, smile: .3, sad: .4, brows: 0 }, 1.5],
    [4, { ...CLOSE }, CUT], [4, { sad: .7, smile: .15, near: .65 }, 1.2], [5, { zoom: 1.85, panY: .12, pitch: .04, sad: .95, cry: .15, smile: 0 }, .5]] },
  juno_11: { look: { ...WORK, stoop: .06 }, from: { near: 0, pitch: .2, tired: .35, sad: .5 }, cues: [
    [0, { pitch: 0, near: .2 }, 1.6], [1, { yaw: .25, tired: .4 }, 1.6], [2, { yaw: 0, smile: .2 }, 2], [2, "bus", 0, 2], [3, { ...WIDE, smile: .3 }, CUT], [4, { ...CLOSE }, CUT], [4, { near: .5, smile: .3, sad: .6 }, 1.6], [5, { pitch: .12, smile: .15, sad: .75, cry: .1 }, 1.4]] },
  // Knows she has done something wrong. Turns it round.
  juno_16: { look: { ...WORK, stoop: .10 }, from: { near: -.2, yaw: .5, pitch: .15, tired: .55, sad: .4 }, cues: [
    [0, { yaw: .1, pitch: .06 }, 2], [1, { near: .1, yaw: -.2 }, 2], [2, { yaw: 0, smile: .25, brows: .2 }, 2], [3, { ...SIDE }, CUT], [3, { smile: .1, brows: 0, pitch: .05 }, 1.5], [4, { ...CLOSE, yaw: 0, pitch: 0 }, CUT], [4, { zoom: 1.9, panY: .12, sad: .9, smile: 0, cry: .2, near: .5 }, .45], [5, { ...WIDE, cry: 0 }, CUT], [5, { smile: .35, sad: .5, pitch: .08 }, 1.5]] },
  // Says what the whole story has been waiting for her to say.
  juno_21: { look: { ...WORK, stoop: .16 }, from: { near: -.1, yaw: .6, pitch: .2, tired: .8, sad: .5 }, cues: [
    [0, { yaw: .25, smile: .15 }, 2], [1, { yaw: 0, pitch: .05, smile: .2, brows: .3 }, 2], [2, { smile: 0, brows: 0, sad: .5 }, 2], [2, "table", 0, 1.4], [3, { ...CLOSE, pitch: .1, smile: 0 }, CUT], [3, { sad: .9, cry: .35 }, 1], [4, { zoom: 1.95, panY: .13, pitch: 0, near: .6, cry: .25, smile: 0 }, .4], [5, { ...WIDE }, CUT], [5, { hand: 1, handX: .19, handY: 1.46, near: .7, smile: .4, sad: .6, cry: .1 }, 1.4]] },
  juno_26: { look: { ...SCHOOL, stoop: .08 }, from: { near: .2, tired: .5, smile: .3, sad: .1 }, cues: [
    [0, { roll: .04, smile: .6, brows: .3 }, 3], [1, { roll: 0, smile: .5, brows: .1 }, 2], [1, { yaw: .2, pitch: .1, smile: .1, sad: .5 }, 1.6, 1.8], [2, { yaw: 0, pitch: 0, sad: .2 }, 2], [2, { near: .4, smile: .4 }, 2], [3, { ...SIDE }, CUT], [3, { smile: .55, pitch: .05, sad: .2 }, 1.4], [4, { ...CLOSE, pitch: 0 }, CUT], [4, { near: .75, hand: 1, handX: .19, handY: 1.50, smile: .5, sad: .7, cry: .2, zoom: 1.4 }, .8]] },
  // The last one. Nothing in it says so, except that she is so tired, and that she has finished.
  juno_31: { look: { ...SCHOOL, stoop: .24 }, from: { near: 0, pitch: .3, tired: 1.1, sad: .5 }, cues: [
    [0, { pitch: .08, smile: .2 }, 1.2], [1, { yaw: .2, pitch: .14 }, 1.2], [2, { yaw: 0, pitch: .04, near: .3, smile: .35 }, 1.4], [3, { ...SIDE }, CUT], [3, { smile: .4, pitch: .1 }, 1], [4, { ...CLOSE, pitch: 0 }, CUT], [4, { zoom: 1.85, panY: .12, near: .5, smile: .3, sad: .5, brows: .3 }, .4], [5, { pitch: .34, lids: .72, tired: 1.6, smile: 0, brows: 0 }, .9], [5, { pitch: 0, lids: 1, tired: .9 }, 5, 2.4],
    [6, { ...WIDE }, CUT], [6, { hand: 1, handX: .20, handY: 1.44, near: .7, smile: .45, sad: .6 }, 1.2]] },
  // Nobody. The window, the lamp, and the marks of her hands.
  nobody_36: { look: { ...SCHOOL }, mood: "gone", from: { here: 0 }, late: 6, cues: [[0, { light: .35 }, .8]] },
  vey_40: { look: VEY, mood: "gone", from: { near: -.3, yaw: .2, smile: .4, sad: 0, brows: .2 }, cues: [
    [0, { near: .3, yaw: 0, smile: .6, brows: .3 }, 2], [1, { roll: .04, smile: .3, brows: .2 }, 2], [2, { roll: 0, smile: .5, near: .6 }, 2], [3, { ...CLOSE }, CUT], [3, { smile: .55, brows: .3 }, 2], [4, { ...SIDE, yaw: .95 }, CUT], [4, { smile: 0, brows: 0, angry: .35, near: 0 }, 5]] },
  adeyemi_44: { look: ADEYEMI, mood: "gone", from: { near: 0, pitch: .12, sad: .5 }, cues: [
    [0, { pitch: 0, smile: .2 }, 1.6], [1, { yaw: .5, brows: .3, smile: .3 }, 3], [1, { yaw: 0, smile: 0, brows: 0, near: .4 }, 2.5, 2.2], [2, { ...CLOSE }, CUT], [2, { zoom: 1.9, panY: .12, sad: 1, cry: .3 }, .35], [3, { ...WIDE }, CUT], [3, { near: .6, angry: .35, sad: .7, cry: .1 }, 2], [4, { near: .8, angry: 0, sad: .9, cry: .3 }, 2]] },
};

/** Get whoever comes after this wave ready, so nobody waits for her at the glass. */
export function expect(wave: number) {
  const id = messageFor(wave), scene = id && SCENES[id];
  if (scene) { void fetchPerson(scene.look.who); for (const cue of scene.cues) if (typeof cue[1] === "string") void fetchShot(cue[1]); }
  if (wave === LAST_WEEK) { void fetchPerson("adeyemi_60"); void fetchPerson("you_21"); for (const name of ["frozen", "crowd", "crowd_off", "library", "drawer", "empty", "calendar", "answer", "ringing", "plates", "kerb", "sunday", "shoes", "lights", "alone"] as const) void fetchShot(name); }
}
/** And everything the opening shows. */
export const expectPrologue = () => { void fetchPerson("you_21"); for (const name of ["table", "sunday", "gone", "bus", "phone", "studio", "frozen"] as const) void fetchShot(name); };

// ── The frame around it ────────────────────────────────────────────────────
const el = (cls: string, text = "") => { const n = document.createElement("div"); n.className = cls; n.textContent = text; return n; };

function style() {
  if (document.getElementById("rb-story-style")) return;
  const node = document.createElement("style");
  node.id = "rb-story-style";
  node.textContent = `
    #rb-story { position: fixed; inset: 0; z-index: 64; background: #000; overflow: hidden; color: #f3efe6; font-family: var(--slab, Georgia, serif); cursor: default; }
    #rb-story .rb-stage { position: absolute; inset: 0; width: 100%; height: 100%; }
    .rb-cap { position: absolute; z-index: 2; left: 0; right: 0; bottom: 12.5vh; margin: 0 auto; width: min(34em, 88vw); text-align: center; text-wrap: balance;
      font-size: clamp(18px, 2.7vh, 30px); line-height: 1.4; font-weight: 500; -webkit-text-stroke: .17em rgba(0,0,0,.72); paint-order: stroke fill; text-shadow: 0 0 3px #000, 0 1px 14px #000, 0 0 30px rgba(0,0,0,.8); opacity: 0; transition: opacity .16s; }
    #rb-story .rb-cap { z-index: 3; } .rb-cap.on { opacity: 1; } .rb-cap.sung { font-style: italic; }
    .rb-cap[data-who]::before { content: attr(data-who); display: block; font-family: var(--grot, sans-serif); font-size: .62em; font-weight: 600; font-style: normal; color: #e8c37a; }
    body > .rb-cap { position: fixed; z-index: 64; bottom: 21vh; pointer-events: none; }
    .rb-when { position: absolute; z-index: 3; inset: 0; display: grid; place-content: center; text-align: center; gap: 1.1vh; opacity: 0; transition: opacity .7s; pointer-events: none; }
    .rb-when.on { opacity: 1; } .rb-when b { font-size: clamp(26px, 5vh, 56px); font-weight: 500; letter-spacing: -.01em; } .rb-when span { font-size: clamp(15px, 2.2vh, 24px); opacity: .62; }
    .rb-keys { position: absolute; z-index: 3; left: 0; right: 0; bottom: 2.4vh; display: flex; justify-content: center; gap: 28px; opacity: 0; transition: opacity .5s; }
    .rb-keys.on { opacity: 1; } .rb-keys button { all: unset; cursor: pointer; font-size: clamp(13px, 1.8vh, 17px); color: #d9d4c8; padding: 6px 4px; }
    .rb-keys button:focus-visible { outline: 2px solid #f3efe6; outline-offset: 2px; }
    .rb-keys kbd { font: inherit; font-weight: 600; color: #fff; background: none; border: 2px solid #f3efe6; padding: 1px 8px; height: auto; margin-right: 8px; }`;
  document.head.append(node);
}

const wait = (seconds: number) => new Promise<void>(resolve => setTimeout(resolve, seconds * 1000));
const HUSHED: Array<"music" | "world" | "voices" | "weapons"> = ["music", "world", "voices", "weapons"];

let open: { end(): void } | null = null;
let covering = false;
/** True while a scene hides the game completely: nothing behind it needs drawing. */
export const coversGame = () => covering;
export const speaking = () => performance.now() < busyUntil;
let busyUntil = 0;
/** Set by the scene picker (scene_picker.ts) while it runs a scene: Backspace then goes back to its list. */
let toList: (() => void) | null = null;
export const fromList = (back: (() => void) | null) => { toList = back; };

type Room = "visit_room" | "visit_bus" | "visit_rain" | "visit_crowd" | "visit_line" | null;
/** One scene on screen: canvas, captions, clock, skip keys. Everything it starts, `end` stops. */
function openScene(audio: StoryAudio, room: Room) {
  style(); hush();
  const root = el(""); root.id = "rb-story"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Story scene");
  const cap = el("rb-cap"), when = el("rb-when"), keys = el("rb-keys");
  cap.setAttribute("aria-live", "polite");
  root.append(when, cap, keys);
  document.body.append(root);
  let stage: Stage | null = null;
  try { stage = createStage(); } catch (error) { console.warn("Story stage unavailable", error); }
  if (stage) root.prepend(stage.canvas);
  let live = true, raf = 0, last = performance.now(), fade = 0, fadeTo = 0, fadeRate = 1.4;
  let playing: { id: LineId; at: number; since: number; cues: Cue[]; said(): void } | null = null;
  let music: Voice | null = null;
  let tone: Voice | null = null;
  let hurry = () => {}; // the same key moves a title card on
  const inRoom = (name: Room, fade = .8) => { tone?.stop(fade); tone = name ? audio.play(name, { loop: true, volume: .8, jitter: 0, priority: 1 }) : null; };
  inRoom(room);
  audio.duck(HUSHED, .94, 180, .8);
  covering = true;
  const handlers: Record<string, () => void> = {};
  const onKey = (event: KeyboardEvent) => {
    const act = handlers[event.code];
    // The game must not hear a jump or a shot that was meant for this screen.
    if (act) { event.preventDefault(); event.stopPropagation(); if (!event.repeat) act(); }
  };
  window.addEventListener("keydown", onKey, true);
  let finish = () => {};
  const over = new Promise<void>(resolve => { finish = resolve; });

  const tick = (now: number) => {
    if (!live) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    fade += Math.sign(fadeTo - fade) * Math.min(Math.abs(fadeTo - fade), dt * fadeRate);
    if (playing) {
      const { id, cues, at } = playing, t = playing.since += dt, text = phrases(id)[at], long = holds(id, at);
      // The mouth stops when the words would, not when the subtitle goes.
      const speaking = Math.min(long - .5, .3 + text.length * .055);
      // An actor plays the line (story_acting.ts). Singing, and a line nobody has played, only moves the mouth; whoever listens keeps it shut.
      const acted = stage && !text.startsWith("♪") ? perform(stage.look.who, LINE[id].who, id, at, t, speaking) : null, sings = stage && speaks(stage.look.who, LINE[id].who);
      stage?.play(acted);
      stage?.to({ talk: !acted && sings && t < speaking ? .25 + .55 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.3)) : 0 });
      for (const cue of cues.filter(([phrase, , , after = 0]) => phrase === at && t >= after)) { cues.splice(cues.indexOf(cue), 1); act(cue[1], cue[2]); }
      if (t >= long) next();
    }
    stage?.draw(dt, fade); // black film is still film: dust and scratches run over the cards
  };
  /** How long a subtitle stays: long enough for a slow reader, and longer where the line needs air after it. */
  const holds = (id: LineId, at: number) => { const said = LINE[id].say[at], text = phrases(id)[at]; return Math.max(1.7, 1.1 + text.length * .060) + (typeof said === "string" ? 0 : said[1]); };
  const act = (pose: Partial<Pose> | ShotName, rate = 2.5) => {
    if (typeof pose === "string") { void stage?.cut(pose); return; }
    if (rate === CUT) void stage?.cut("");
    stage?.to(pose, rate);
    if (pose.hand === 1) audio.play("visit_touch", { volume: .6, delay: .75, jitter: .05 });
  };
  /** On to the next subtitle; whatever the last one still had to do is done first. */
  const next = () => {
    if (!playing) { hurry(); return; }
    for (const cue of playing.cues.filter(([phrase]) => phrase === playing!.at)) { playing.cues.splice(playing.cues.indexOf(cue), 1); act(cue[1], cue[2]); }
    playing.at++; playing.since = 0;
    if (playing.at >= LINE[playing.id].say.length) { const { said } = playing; playing = null; stage?.play(null); stage?.to({ talk: 0 }); caption(""); said(); }
    else caption(phrases(playing.id)[playing.at], LINE[playing.id].who);
  };
  const caption = (text: string, who = "") => {
    if (text) {
      if (who) cap.dataset.who = who; else delete cap.dataset.who;
      cap.textContent = text; cap.classList.toggle("sung", text.startsWith("♪") || text.startsWith("("));
      cap.classList.remove("on"); void cap.offsetWidth;
    }
    cap.classList.toggle("on", !!text);
  };
  raf = requestAnimationFrame(tick);
  const scene = {
    root, over, get stage() { return stage; }, get live() { return live; }, caption, handlers,
    fade(to: number, seconds: number) { fadeTo = to; fadeRate = 1 / Math.max(.05, seconds); },
    async wait(seconds: number) { await Promise.race([wait(seconds), over]); return live; },
    /** A wait that "Next line" may cut short. */
    async pause(seconds: number) { await Promise.race([scene.wait(seconds), new Promise<void>(resolve => { hurry = resolve; })]); return live; },
    async title(big: string, small: string, seconds: number) {
      // Photographed with the scene; the copy in the page is for screen readers, and for no WebGL.
      when.innerHTML = "<b></b><span></span>"; when.children[0].textContent = big; when.children[1].textContent = small;
      void stage?.title(big, small); when.classList.toggle("on", !stage);
      const go = await scene.pause(seconds); when.classList.remove("on"); void stage?.title(); return go;
    },
    /** Shows a line, one subtitle at a time, acting out `cues`; resolves when it has been read. */
    async say(id: LineId, cues: Cue[] = []) {
      if (!live) return false;
      await Promise.race([new Promise<void>(said => { playing = { id, at: 0, since: 0, cues: [...cues], said }; caption(phrases(id)[0], LINE[id].who); }), over]);
      return live;
    },
    /** For whoever would rather read faster than the film runs. */
    next, get talking() { return !!playing; },
    async cut(name: ShotName | "", pose?: Partial<Pose>) { if (live) { await Promise.race([stage?.cut(name), wait(5), over]); // a cutaway still on its way is not waited for
      if (pose) stage?.to(pose, CUT); } },
    buttons(list: Array<[code: string, key: string, label: string, act: () => void]>) {
      if (toList) list = [...list, ["Backspace", "Backspace", "All scenes", toList]];
      keys.replaceChildren(...list.map(([code, key, label, act]) => {
        handlers[code] = act;
        const b = document.createElement("button"); b.type = "button"; b.innerHTML = "<kbd></kbd>"; b.firstChild!.textContent = key; b.append(label);
        b.addEventListener("click", act); return b;
      }));
      keys.classList.toggle("on", list.length > 0);
    },
    /** The piano under the scene. */
    score(name: string, loop = true) { if (!live) return; music?.stop(1.5); music = name ? audio.play(name, { volume: .8, jitter: 0, priority: 1, loop }) : null; },
    sound(name: string, volume = .8) { if (live) audio.play(name, { volume, jitter: 0, priority: 1 }); },
    hushMusic() { music?.stop(.05); music = null; },
    room(name: Room, fade?: number) { if (live) inRoom(name, fade); },
    end() {
      if (!live) return;
      live = false; covering = false; if (open === scene) open = null;
      cancelAnimationFrame(raf); window.removeEventListener("keydown", onKey, true);
      tone?.stop(.5); music?.stop(1.2);
      audio.duck(HUSHED, 0, 0, .5);
      stage?.dispose(); root.remove(); finish();
    },
  };
  open = scene;
  return scene;
}

export function hush() {
  open?.end();
  busyUntil = 0;
  document.querySelector("body > .rb-cap")?.classList.remove("on");
}

// ── A visit ────────────────────────────────────────────────────────────────
type Scenery = ReturnType<typeof openScene>;
const NEXT = (scene: Scenery): [string, string, string, () => void] => ["Space", "Space", "Next line", () => scene.next()];

/** Someone comes to the window. Resolves when you have gone back in. `timed` never waits for you (co-op). */
export async function visit(audio: StoryAudio, id: LineId, timed = false) {
  const line = LINE[id], acting = SCENES[id]!, wave = line.wave!, juno = id.startsWith("juno_");
  const scene = openScene(audio, "visit_room");
  const { stage } = scene;
  const visitsBefore = (Object.keys(LINE) as LineId[]).filter(other => other.startsWith("juno_") && LINE[other].wave! < wave).length;
  stage?.begin("visit", acting.look, { ...acting.from }, Math.max(0, visitsBefore - 1), acting.mood);
  let left = false, leave = () => {};
  const leaving = new Promise<void>(resolve => { leave = () => { left = true; resolve(); }; });
  const goBack = () => leave();
  scene.handlers.Escape = goBack;
  // She puts her hand up and waits for yours. You are frozen, so it never comes, and she takes hers down.
  const reach = async () => {
    scene.buttons([["Space", "Space", "Next show", goBack]]);
    if (stage && stage.pose.hand < .5) audio.play("visit_touch", { volume: .7, delay: .35, jitter: .05 });
    stage?.to({ ...WIDE, hand: 1, near: Math.max(.6, stage.pose.near), yaw: 0, pitch: .04, smile: .3, sad: .4, angry: 0, brows: .3 }, 2.2);
    await scene.wait(1.6);
    if (scene.live && !left) scene.caption("You can't lift your hand. You are frozen until the next show.");
    await scene.wait(4);
    if (scene.live && !left) stage?.to({ hand: 0, pitch: .2, smile: 0, sad: .9, brows: 0 }, 1);
    await scene.wait(1.6);
    if (scene.live) scene.caption("");
  };

  // Time first, so it is never in doubt: which week this is, and that she has been away.
  await scene.wait(.4);
  const before = (Object.keys(LINE) as LineId[]).filter(other => other.startsWith("juno_") && LINE[other].wave! < wave).map(other => LINE[other].wave!);
  const missed = wave - Math.max(0, ...before) - 1;
  const under = wave === 1 ? "Wednesday. Visiting day. You are frozen until the next show." : juno && missed > 0 ? `Wednesday. Juno has missed ${missed === 1 ? "one week" : `${missed} weeks`}.` : id === "nobody_36" ? "Wednesday. Visiting day." : id === "adeyemi_44" ? "Wednesday. Somebody has come to see you." : "Wednesday. Visiting day.";
  await Promise.race([scene.title(`Week ${wave} of ${LAST_WEEK}`, under, 3.4), leaving]);
  if (scene.live && !left) {
    scene.fade(1, 1.6); scene.score(acting.mood === "gone" ? "story_gone" : wave >= 21 ? "story_late" : "story_visit");
    scene.buttons([NEXT(scene), ["Escape", "Esc", "Skip", goBack]]);
    await Promise.race([scene.wait(acting.late || 1.5), leaving]);
    if (!left) await Promise.race([scene.say(id, acting.cues), leaving]);
    // They were listening.
    if (id === "adeyemi_44" && scene.live && !left) { stage?.to({ ...WIDE, hand: 1, handX: .20, handY: 1.44, cry: .7, near: .9 }, 1.4); await Promise.race([scene.say("sound_off"), leaving]); stage?.to({ talk: 0 }); }
  }
  if (scene.live && !left) {
    if (!timed && (juno || id === "adeyemi_44")) {
      if (stage) stage.to(WIDE, 1.2);
      scene.buttons([["KeyE", "E", "Reach for her hand", () => void reach()], ["Space", "Space", "Next show", goBack]]);
      // She stays as long as she can. If you do nothing, she is the one who goes.
      await Promise.race([scene.wait(16), leaving]);
    } else await scene.wait(2);
    if (scene.live && !left && id !== "nobody_36") { stage?.to({ hand: 0, yaw: .8, near: -.4, x: -.2 }, 1.2); await scene.wait(1.4); }
  }
  if (scene.live) { scene.buttons([]); scene.fade(0, left ? .45 : 1.1); await scene.wait(left ? .5 : 1.3); }
  scene.end();
}

/** A line over the action, for when the game must not stop. */
export function speak(audio: StoryAudio, id: LineId) {
  if (open) return;
  style(); hush();
  let cap = document.querySelector<HTMLElement>("body > .rb-cap");
  if (!cap) { cap = el("rb-cap"); document.body.append(cap); }
  const each = 3, long = phrases(id).length * each;
  audio.duck(["music", "world", "voices"], .5, long, .8);
  const mine = busyUntil = performance.now() + long * 1000;
  phrases(id).forEach((text, i) => setTimeout(() => { if (busyUntil === mine) { cap!.dataset.who = LINE[id].who; cap!.textContent = text; cap!.classList.add("on"); } }, i * each * 1000));
  setTimeout(() => { if (busyUntil === mine) cap!.classList.remove("on"); }, long * 1000 + 300);
}

// ── Before wave one ────────────────────────────────────────────────────────
const YOU: Look = { who: "you_21", grey: 0, coat: [.07, .09, .12], skin: [.36, .185, .105] };
/** The opening, over a cutscene that waits for it. Returns a check that turns true once it is over. */
export function prologue(audio: StoryAudio) {
  let done = false;
  void playPrologue(audio).then(() => { done = true; });
  return () => done;
}
/** Last Sunday, the number 40, then the studio. */
export async function playPrologue(audio: StoryAudio) {
  const scene = openScene(audio, null), { stage } = scene;
  const beat = (seconds: number) => scene.pause(seconds);
  stage?.begin("bus", YOU, { x: -.30, near: .3, yaw: -.35, pitch: .12 });
  scene.buttons([NEXT(scene), ["Escape", "Esc", "Skip", () => scene.end()]]);
  // Last Sunday: the bills first, then what they made you say.
  if (await beat(.4)) await scene.title("Number 12, Block 9", "You are 21. Your little sister Juno is 17. It is just the two of you.", 4.6);
  scene.score("story_opening");
  await scene.cut("table"); scene.fade(1, 1.4); await beat(3.6);
  await scene.cut("sunday"); await beat(1.2);
  await scene.say("sunday_song"); await scene.say("sunday_you");
  await scene.cut("gone"); await beat(3.6);
  scene.fade(0, 1); await beat(1.2);
  // The night you left.
  if (scene.live) await scene.title("Four days later", "The last bus, the number 40.", 3);
  scene.room("visit_bus");
  await scene.cut("bus"); scene.fade(1, .8); await beat(3.8);
  await scene.cut("");
  await scene.say("you_ferry", [
    [0, { pitch: .04, smile: .2 }], [1, { yaw: -.1, smile: .35 }, 1.6], [2, { yaw: -.3, smile: .1, sad: .3 }, 1.6], [3, { yaw: -.15, pitch: .1, smile: 0, sad: .5 }, 1.4], [4, { yaw: -.4, pitch: .02 }, 2],
    [5, { ...SEAT_SIDE, yaw: -.2 }, CUT], [5, { smile: .25, sad: .2 }, 2], [6, { pitch: .1, yaw: -.15, smile: 0, sad: .5 }, 1.4], [7, { ...SEAT_CLOSE }, CUT], [7, { near: .4, pitch: .20, sad: .8 }, 1], [8, "gone"], [9, { ...SEAT_CLOSE }, CUT], [9, { near: .5, pitch: .04, yaw: 0, smile: .15, sad: .6, zoom: 1.9, panY: .12 }, .8]]);
  // The bus tells the truth for you, and you hang up.
  if (scene.live) audio.play("visit_chime", { volume: .8, jitter: 0, priority: 1 });
  await scene.say("bus_stop", [[0, { ...SEAT }, CUT], [0, { yaw: -.55, pitch: -.12, brows: .5, sad: .5, cry: 0 }, 6], [1, { yaw: -.2, pitch: .3, brows: 0, sad: .9 }, 1.6]]);
  await scene.cut("phone"); await beat(3.6);
  if (scene.live) {
    scene.fade(0, .05); scene.score(""); scene.room(null); await beat(.7);
    stage?.lamps(true); await beat(1.6);
    stage?.lamps(false); await scene.cut("studio"); scene.fade(1, .05);
    if (scene.live) audio.play("visit_audience", { volume: .9, jitter: 0, priority: 1 });
    await scene.say("vey_welcome", [[3, "frozen"], [4, "studio"]]);
    scene.fade(0, .05); await beat(.6);
  }
  scene.end();
}

// ── The endings ────────────────────────────────────────────────────────────
/** Eyes that have not been used for a long time. */
async function wake(scene: Scenery) {
  const { stage } = scene;
  scene.fade(1, .1);
  for (const [lids, hold] of [[.35, .8], [0, .9], [.55, 1], [.1, .5], [1, 2.2]] as const) { if (!scene.live) break; stage?.to({ lids, focus: lids * .55 }, 3); await scene.wait(hold); }
  stage?.to({ focus: .75 }, .8);
  await scene.wait(1.4);
}
const bedside = (look: Look): Look => ({ ...look, height: 1.52 });

/** Mrs. Adeyemi tells you. `won` is week 52; otherwise you stopped after Juno had died. */
async function told(scene: Scenery, won: boolean) {
  const { stage } = scene, beat = (seconds: number) => scene.wait(seconds);
  scene.score("story_ending");
  stage?.begin("bed", bedside(ADEYEMI), { x: .06, pitch: .30, roll: .1, lids: 0, focus: 0, near: -.1, sad: .5 });
  await wake(scene);
  stage?.to({ pitch: 0, roll: 0, near: .3, smile: .3 }, 1.4); await beat(1.6);
  await scene.say("end_told", [
    [0, { smile: .4, near: .4 }, 1.5], [1, { smile: .1, sad: .7 }, 1.4], [2, { yaw: .25, sad: .7 }, 1.2], [2, "library", 0, 2.6], [4, { ...WIDE, near: .5, yaw: .15 }, CUT], [5, { zoom: 1.5, panY: .09, yaw: 0, sad: 1, cry: .3 }, CUT],
    [6, { pitch: .15, cry: .5 }, 1.2], [7, { zoom: 1.7, panY: .11 }, .3], [8, { pitch: .05, cry: .6 }, .8]]);
  if (scene.live) { scene.score(""); await beat(2.6); }
  await scene.cut("drawer"); await scene.say(won ? "end_money" : "end_free");
  await scene.say("end_rent", [[1, { ...WIDE, zoom: 1.3, panY: .06, near: .5, pitch: .12, yaw: .2, sad: .9, cry: .3 }, CUT]]);
  await scene.say("end_home", [[0, { yaw: 0, pitch: 0, smile: .1 }, 1.2], [2, { pitch: -.14, yaw: .1, cry: .2 }, 1], [3, { ...CLOSE, pitch: .1, yaw: 0, cry: .5, sad: 1, smile: 0 }, CUT]]);
  scene.fade(0, 1.2); await beat(1.8);
  // The same bus, with nobody in the other seat. No words and no music: it is only a bus.
  if (scene.live) {
    scene.room("visit_bus"); stage?.begin("bus", YOU, { x: -.30, near: .3, yaw: -.45, pitch: .20, sad: .8 });
    scene.fade(1, 1.4); await scene.pause(4.2);
    if (scene.live) { await scene.cut("", { ...SEAT_CLOSE, yaw: -.3, pitch: .12, sad: .9, cry: .3 }); stage?.to({ yaw: .15, pitch: .16, cry: .7, zoom: 1.75, panY: .11 }, .5); }
    await scene.pause(3); scene.sound("visit_chime"); await scene.say("bus_home"); scene.fade(0, 1); await beat(1.2); scene.room(null);
  }
  if (scene.live) await scene.title("Number 12, Block 9", "It was just the two of you.", 4.4);
  await home(scene);
}

/** Nobody is in. She rang your phone in the weeks when she couldn't come, and it kept everything. */
async function home(scene: Scenery) {
  const beat = (seconds: number) => scene.pause(seconds);
  const message = async (stamp: LineId, call: LineId, cues: Cue[] = []) => { await beat(1.3); scene.sound("visit_beep", .5); await scene.say(stamp); await scene.say(call, cues); };
  scene.room("visit_room");
  await scene.cut("empty"); scene.fade(1, 2); await beat(6.5);
  await scene.cut("calendar"); await beat(6.5);
  await scene.cut("answer"); await beat(2.4);
  scene.room("visit_line"); await scene.say("phone_new");
  await message("phone_3", "call_3");
  await message("phone_19", "call_19", [[0, "library"], [1, "ringing", 0, .6]]);
  await scene.cut("answer");
  await message("phone_28", "call_28", [[0, "plates"]]);
  // The last one, as often as you want it.
  for (let again = true; again && scene.live;) {
    again = false;
    scene.buttons([NEXT(scene), ["Escape", "Esc", "Skip", () => scene.end()]]);
    scene.stage?.begin("visit", SCHOOL, { ...CLOSE, near: .4, pitch: .03, tired: .5, smile: .35, sad: .4 }, 6);
    await scene.cut("answer"); scene.fade(1, .8); scene.room("visit_line");
    scene.sound("visit_beep", .5); await scene.say("phone_33");
    scene.room("visit_rain"); await scene.cut("kerb");
    await scene.say("call_33", [[1, "drawer"], [2, "kerb"], [4, "calendar"], [5, "kerb"]]);
    scene.score("story_message", false);
    // The Sunday she was told to stop, then her face at the glass, where she stopped herself, then the shoes she put out for you.
    await scene.say("call_song", [[0, "sunday"], [1, { ...CLOSE }, CUT], [1, { near: .55, smile: .45, sad: .5, cry: .25, zoom: 1.8, panY: .12 }, .35], [2, "shoes"]]);
    await scene.cut("lights"); await scene.say("call_end");
    // Nobody says it, nothing is shown, and there is no sound on it.
    scene.fade(0, .04); scene.hushMusic(); scene.room(null, .03); scene.buttons([]); await scene.wait(4);
    if (!scene.live) return;
    await scene.cut("answer"); scene.fade(1, 1.6); await scene.wait(1);
    scene.sound("visit_beep", .4); await scene.say("phone_end");
    await Promise.race([scene.wait(25), new Promise<void>(chosen => scene.buttons([
      ["KeyE", "E", "Play it again", () => { again = true; chosen(); }], ["Space", "Space", "Put the phone down", chosen], ["Escape", "Esc", "Skip", () => scene.end()]]))]);
    if (again) { scene.fade(0, .5); await scene.wait(.7); }
  }
  scene.buttons([["Escape", "Esc", "Skip", () => scene.end()]]);
  scene.fade(0, 1); await scene.wait(1.4);
  await scene.cut("alone"); scene.room("visit_room"); scene.fade(1, 2.4); await scene.wait(5);
  scene.score("story_home"); await scene.wait(11);
  scene.fade(0, 3); await scene.wait(3.4); scene.room(null);
}

/** Juno tells you off. `spelled` is whether she had started her sentence. */
async function reunited(scene: Scenery, spelled: boolean) {
  const { stage } = scene, beat = (seconds: number) => scene.wait(seconds);
  scene.score("story_home");
  stage?.begin("bed", bedside(SCHOOL), { x: .06, pitch: .55, roll: .28, lids: 0, focus: 0, near: -.1, sad: .3 });
  await wake(scene);
  stage?.to({ pitch: .1, roll: .05 }, 5); await beat(.9);                                             // something wakes her
  stage?.to({ pitch: -.02, roll: 0, near: .35, brows: .7, sad: .3 }, 1.2); await beat(3.4);          // she looks for a long time
  await scene.say("alive_wake", [[0, { near: .5, sad: .7, cry: .3 }, 2], [1, { angry: .9, brows: 0, cry: 0 }, 5], [2, { near: .6, angry: .7 }, 3], [3, { zoom: 1.5, panY: .09 }, CUT], [3, { angry: .1, sad: 1, cry: .5 }, 1.2]]);
  if (spelled) await scene.say("alive_letters", [[0, { ...WIDE }, CUT], [0, { smile: .4, cry: .4, near: .8 }, 1.4]]);
  await beat(1); await scene.say("alive_heard"); await beat(.6);
  // She has nothing ready for that.
  stage?.to({ ...WIDE, near: .85, brows: .4, smile: .2, cry: .4, sad: .7, angry: 0 }, 2); await beat(2.2);
  stage?.to({ shake: .35, brows: 0, pitch: .45, roll: .12, near: 1, smile: 0, cry: 1, sad: .6 }, .9); await beat(3.6);
  stage?.to({ shake: 0, pitch: 0, roll: 0, near: .7, cry: .3, smile: .5 }, 1.4); await beat(1.2);
  await scene.say("alive_home", [[0, { smile: .4, brows: .1 }, 2]]);
  scene.fade(0, 1); await beat(1.2);
  await scene.cut("supper"); scene.fade(1, 1.6); await beat(2);
  await scene.say("alive_song"); await beat(2.6);
  scene.fade(0, 2); await beat(2.2);
}

/** Week 52: the show keeps its word. */
export async function playFinale(audio: StoryAudio, done: () => void) {
  const scene = openScene(audio, null), { stage } = scene;
  scene.buttons([NEXT(scene), ["Escape", "Esc", "Skip", () => scene.end()]]);
  stage?.begin("bed", bedside(ADEYEMI));
  await scene.title(`Week ${LAST_WEEK} of ${LAST_WEEK}`, "The last show.", 3.4);
  stage?.lamps(true); await scene.wait(1.4); stage?.lamps(false);
  await scene.cut("studio"); scene.fade(1, .05);
  if (scene.live) audio.play("visit_audience", { volume: 1, jitter: 0, priority: 1 });
  await scene.say("vey_win", [[1, "frozen"], [2, "studio"]]);
  // What was behind the lamps the whole time: empty seats, and the crowd on a screen.
  scene.room("visit_crowd"); await scene.cut("crowd"); await scene.pause(5.5);
  await scene.say("studio_off");
  scene.room(null, .02); scene.sound("visit_switch", .9); await scene.cut("crowd_off"); await scene.wait(1.2);
  scene.room("visit_room"); await scene.wait(5.5); scene.fade(0, 1.4); await scene.wait(2);
  if (scene.live) await scene.title("The next morning, under the studio", "They have let you out for good. It has been one year.", 4.4);
  await told(scene, true);
  if (scene.live) { await scene.title("The Ferry Job", `Fifty-two weeks. The rent was paid in week ${LOST_WEEK}.`, 8); await scene.wait(1); }
  scene.end(); done();
}

/** You put the gun down and let them win. After `cleared` weeks, who is there when you wake? */
export async function playEnding(audio: StoryAudio, cleared: number, done: () => void) {
  const scene = openScene(audio, null), alive = cleared < LOST_WEEK;
  if (!alive) expect(LAST_WEEK);
  scene.buttons([NEXT(scene), ["Escape", "Esc", "Skip", () => scene.end()]]);
  scene.stage?.begin("bed", bedside(alive ? SCHOOL : ADEYEMI));
  const weeks = cleared === 1 ? "one week" : `${cleared} weeks`;
  await scene.wait(.8);
  await scene.title("You wake up under the studio", `You put the gun down, so the show has let you go. You were gone ${weeks}.`, 5);
  if (alive) await reunited(scene, cleared >= 4); else await told(scene, false);
  if (scene.live) { await scene.title("The Ferry Job", alive ? `You were gone ${weeks}. You still owe the rent.` : `You were gone ${weeks}. The rent was paid in week ${LOST_WEEK}.`, 7); await scene.wait(.8); }
  scene.end(); done();
}
