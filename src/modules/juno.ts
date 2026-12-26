// The story, staged. Between waves Juno comes to the visitors' window and you see her: three years
// older each time you go back in. Also the night bus before wave one and the bed at the end.
// The hidden layer is explained in CLAUDE.md, "The story".
// Words, pauses and phrase timings are in juno_lines.ts, the picture is story_stage.ts, and SCENES
// below is the acting: what she does on which phrase. Built in code for both entry points.
import LINES from "./juno_lines";
import { fetchPerson } from "./story_people";
import { createStage, type Look, type Pose, type Stage } from "./story_stage";

export type LineId = keyof typeof LINES;
interface Line { who: string; wave?: number; quote?: number[]; say: [string, number][]; cues?: [number, number][]; seconds?: number }
export const LINE = LINES as unknown as Record<LineId, Line>;
const SUNG = "♪";
/** What a sung bar reads as: nobody should have to hear it to know what happened. */
/** The words, each with the second she starts them (sing-story.py). */
const SINGS: Partial<Record<LineId, Array<[number, string]>>> = {
  juno_2: [[0, "Oh, who's that rowing in the dark?"], [5.8, "It's cold black water, wind and rain and foam."]],
  juno_9: [[0, "It's cold black water, wind and rain and foam."], [7.4, "Let go the oars, you're home."]],
};
/** The whole message as text, for the archive. */
export const textOf = (id: LineId) => LINE[id].say.map(([phrase]) => phrase === SUNG ? `(She sings: ${SINGS[id]!.map(([, words]) => words).join(" ")})` : phrase).join(" ");
/** One or two sentences of it, for the menu and the death screen. */
export const quoteOf = (id: LineId) => (LINE[id].quote || [0]).map(i => LINE[id].say[i][0]).join(" ");

/** Seventeen when you left; three years pass outside for every wave you survive. */
export const junoAge = (cleared: number) => 17 + 3 * cleared;
/** Who is waiting once `cleared` waves are behind you, if anyone is. */
export const messageFor = (cleared: number): LineId | null =>
  (Object.keys(LINE) as LineId[]).find(id => LINE[id].wave === cleared) || null;

interface Voice { stop(fade?: number): void }
export interface StoryAudio {
  play(name: string, options?: { volume?: number; jitter?: number; priority?: number; loop?: boolean; delay?: number }): Voice | null;
  duck(buses: Array<"music" | "world" | "voices" | "weapons">, amount: number, hold?: number, release?: number): void;
}

// ── The acting ─────────────────────────────────────────────────────────────
type Cue = [phrase: number, pose: Partial<Pose>, rate?: number, after?: number];
interface Scene { look: Look; from?: Partial<Pose>; cues: Cue[]; late?: number; stay?: number }

const RED: Look["coat"] = [.20, .035, .02];
const SCENES: Partial<Record<LineId, Scene>> = {
  // Furious. Stands well back, comes at the glass, then can't look.
  juno_1: { look: { who: "juno_20", grey: 0, coat: RED }, from: { near: -.5, yaw: .5, x: -.05, angry: .5, sad: 0 }, cues: [
    [0, { yaw: .1, angry: .6 }, 4], [1, { yaw: .3, near: -.3, angry: .4, sad: .3 }, 2], [2, { yaw: 0, near: 0, brows: .3, angry: .6 }, 4], [3, { near: .3, pitch: -.04, angry: .95, brows: 0 }, 6], [4, { near: .55, x: 0, angry: .8, sad: .3 }, 2.5], [5, { near: .65, angry: .1, sad: .8, cry: .2 }, 1.6], [6, { near: .2, yaw: .45, pitch: .12, angry: .2, sad: .6, cry: 0 }, 2], [7, { yaw: 0, pitch: 0, angry: .8, brows: .2 }, 6], [7, { near: -.3, yaw: .75, x: -.10, angry: .2, sad: .9, cry: .35 }, 1.6, 3.4]] },
  // End of a night shift. Sings without noticing, notices, stops.
  juno_2: { look: { who: "juno_23", grey: 0, coat: [.10, .17, .15] }, from: { near: 0, pitch: .16, roll: .08, sad: .35 }, cues: [
    [0, { pitch: .04, roll: 0 }], [1, { yaw: -.15, pitch: .06, smile: .15 }, 2], [2, { yaw: 0, pitch: 0, near: .3, smile: .2, sad: .3 }, 2], [3, { yaw: .4, brows: .2, smile: 0 }, 3], [3, { yaw: 0, near: .6, brows: .35, sad: .3 }, 2.5, 2.4], [4, { near: .45, sad: .5, smile: .1, brows: 0 }, 1.6], [5, { yaw: .3, pitch: .14, smile: .45, angry: .15, sad: .1 }, 4], [5, { yaw: .1, pitch: .06, smile: .3, angry: 0 }, 2, 2.6], [6, { yaw: .55, pitch: .18, roll: .07, near: .3, smile: .15, sad: .3 }, 1.2], [7, { yaw: 0, roll: 0, pitch: .12, smile: 0, sad: .8 }, 3], [8, { pitch: 0, near: .6, smile: .3, sad: .5, hand: 1, handX: .19, handY: 1.46 }, 2]] },
  // Tells you what nobody else will, and enjoys the last bit until she doesn't.
  juno_3: { look: { who: "juno_26", grey: 0, coat: [.02, .05, .10] }, from: { near: .1, yaw: .35 }, cues: [
    [0, { yaw: -.35, brows: .2 }, 2], [0, { yaw: 0, near: .35 }, 2, 1.6], [1, { pitch: .03, sad: .4, brows: 0 }, 2], [2, { near: .5, sad: .5 }, 1.6], [3, { pitch: .05, sad: .4 }, 2], [3, { pitch: .24 }, 3, 3], [4, { pitch: 0, near: .75, smile: .3, sad: .2 }, 1.5], [5, { near: .85, roll: .06, smile: .6, brows: .4 }, 2], [6, { near: .5, roll: -.10, shake: .5, smile: 1, brows: .2 }, 3], [6, { shake: 0, roll: 0, smile: .2, brows: 0, sad: .6 }, 2, 1.8], [7, { near: .8, hand: 1, handX: .20, handY: 1.50, smile: .15, sad: .85, cry: .15 }, 1.6]] },
  juno_5: { look: { who: "juno_32", grey: 0, coat: [.19, .16, .12], shirt: [.09, .05, .035] }, from: { near: .1, yaw: -.1, smile: .3, sad: 0 }, cues: [
    [0, { near: .3, yaw: .1, smile: .55 }], [1, { roll: .1, pitch: .12, smile: .8, brows: .3 }, 3], [2, { roll: 0, pitch: 0, near: .6, smile: .2, sad: .5, brows: 0 }, 1.4], [3, { yaw: .3, smile: .15, angry: .25 }, 2], [3, { yaw: 0, angry: 0, smile: .6, brows: .3 }, 3, 3], [4, { shake: .35, smile: .9, brows: .1 }, 2], [4, { shake: 0, smile: .5, sad: .3 }, 1.6, 3.4], [5, { yaw: -.25, pitch: .08, smile: .15, sad: .4 }, 1.6], [6, { yaw: 0, pitch: 0, near: .75, hand: 1, handY: 1.52, smile: .1, sad: .8, cry: .1 }, 1.5]] },
  // Brings someone. The someone hides, then does it when nobody is asking.
  juno_7: { look: { who: "juno_38", grey: .06, coat: [.05, .06, .11] }, from: { near: .1, x: .08, child: 0, childTurn: -1, smile: .3, sad: 0 }, cues: [
    [0, { child: 1, yaw: .1, smile: .5 }, 2], [1, { yaw: .35, pitch: .14, smile: .65 }, 2], [2, { yaw: .5, pitch: .2, childTurn: -1.2 }, 3], [3, { yaw: .55, brows: .3 }, 3], [3, { yaw: .1, pitch: 0, smile: .7, brows: 0 }, 2, 1.4], [4, { yaw: 0, childTurn: 0, smile: .5 }, 2], [4, { wave: 1 }, 5, 3], [5, { near: .4, smile: .4, sad: .4, wave: 0 }, 1.6], [6, { yaw: .4, pitch: .2, smile: .4, sad: .5 }, 1.6], [6, { yaw: 0, pitch: 0 }, 2, 2.2], [7, { near: .6, smile: .1, sad: .85, cry: .1 }, 1.4]], stay: 1 },
  // Tells it from the beginning, then comes right up and finishes it.
  juno_9: { look: { who: "juno_44", grey: .28, coat: [.09, .035, .06], stoop: .1 }, from: { near: 0, pitch: .2, yaw: .2, sad: .45 }, cues: [
    [0, { pitch: .02, yaw: 0 }], [1, { near: .2, pitch: .08, yaw: .2, sad: .7 }, 1.6], [2, { near: .3, pitch: 0, yaw: 0 }, 1.5], [3, { yaw: .35, smile: .35, sad: .3 }, 2], [4, { yaw: 0, near: .55, smile: .25, sad: .5 }, 1.6], [5, { near: .75, pitch: .06, smile: .1 }, 1.4], [6, { near: 1, pitch: .10, roll: .09, hand: 1, handX: .21, handY: 1.50, smile: .1, sad: .7 }, 1.1], [7, { pitch: 0, roll: 0, sad: .6, smile: 0 }, 1.4], [8, { yaw: .25, pitch: .15, shake: .4, smile: .7, cry: .3 }, 3], [8, { shake: 0, yaw: 0, pitch: 0, smile: .3, cry: .15, sad: .6 }, 2, 1.8]], stay: 2 },
  // Straight from the service.
  juno_11: { look: { who: "juno_50", grey: .45, coat: [.012, .012, .015], shirt: [.05, .05, .05], stoop: .15 }, from: { near: .1, pitch: .25, sad: .7 }, cues: [
    [0, { pitch: 0 }, 1.6], [1, { near: .3, yaw: -.15, smile: .2, sad: .5 }, 1.4], [2, { yaw: 0, near: .45, smile: 0, sad: .9, cry: .2 }, 1.4], [3, { near: .5, sad: .5, cry: 0 }, 1.4], [4, { roll: .10, yaw: .12, smile: .4, brows: .3 }, 2.5], [4, { roll: 0, yaw: 0, brows: 0, smile: .3, sad: .6 }, 2, 4], [5, { pitch: .15, sad: .8, smile: .1 }, 1.6], [5, { pitch: 0, hand: 1, handY: 1.44, near: .65 }, 1.5, 2]] },
  // The window is empty for a while first.
  juno_13: { look: { who: "juno_56", grey: .6, coat: [.07, .055, .045], stoop: .2 }, from: { here: 0, x: -.75, near: -.7, yaw: .6, sad: .5 }, late: 5, cues: [
    [0, { yaw: .25, near: .1 }, 1.4], [1, { yaw: 0, near: .2, sad: .3 }, 2], [2, { yaw: -.25, near: .3, sad: .2, angry: .15 }, 2], [3, { yaw: 0, pitch: .22, sad: .9, cry: .2, angry: .2 }, 1.6], [4, { pitch: 0, near: .5, sad: .9, cry: .3, angry: 0 }, 1.4], [5, { near: .7, hand: 1, handY: 1.44, sad: .6, smile: .3, cry: .1 }, 1.4]] },
  // Looks up, at somebody taller than you were.
  juno_15: { look: { who: "juno_62", grey: .75, coat: [.06, .09, .075], stoop: .3, height: 1.61 }, from: { near: .3, pitch: .1, sad: .4 }, cues: [
    [0, { pitch: 0 }, 2], [1, { pitch: -.24, near: .5, brows: .35 }, 1.5], [2, { pitch: -.05, smile: .3, sad: .5, brows: .1 }, 1.2], [3, { near: .75, smile: .1, sad: .6, brows: 0 }, 1.3], [3, { hand: 1, handX: .20, handY: 1.55, sad: .95, cry: .2 }, 1.3, 2.6]], stay: 1 },
  // Not sure which window it is.
  juno_18: { look: { who: "juno_71", grey: .95, coat: [.11, .085, .12], stoop: .45, height: 1.57 }, from: { near: 0, yaw: -.6, x: -.10, sad: .2, brows: .3 }, cues: [
    [0, { yaw: .5, smile: .3 }, 1.3], [0, { yaw: 0, x: 0, near: .3, smile: .45, brows: .1 }, 1.4, 1.4], [1, { pitch: .12, sad: .5, smile: .1 }, 1.6], [2, { pitch: 0, near: .4, smile: .7, sad: .1, brows: .2 }, 2], [3, { near: .5, smile: .4, sad: .3, brows: 0 }, 1.6], [4, { roll: .08, near: .65, smile: .6 }, 1.6], [4, { hand: 1, handY: 1.40, roll: 0 }, 1.2, 1.8]], stay: 1 },
  juno_20: { look: { who: "juno_77", grey: 1, coat: [.11, .085, .12], stoop: .6, height: 1.52 }, from: { near: .6, hand: 1, handX: .20, handY: 1.40, pitch: .18, sad: .5 }, cues: [
    [0, { pitch: 0 }, 1.2], [1, { yaw: .2, roll: .06, sad: .3 }, 1.6], [2, { yaw: 0, roll: 0, near: .8, sad: .6 }, 1.2], [3, { smile: .35, sad: .3, brows: .2 }, 1.4], [4, { near: .9, smile: 0, sad: .95, cry: .3, brows: 0 }, 1], [5, { near: 1, smile: .55, sad: .4, cry: .1 }, .9], [6, { hand: 0, pitch: .2, near: .4, sad: .6, smile: .1, cry: 0 }, 1.5], [7, { pitch: 0, near: .2, yaw: .25, smile: .5, sad: .4 }, 1.4]], stay: 1 },
  // Juno's red coat, on somebody else.
  gran_22: { look: { who: "gran_16", grey: 0, coat: RED, paper: true, height: 1.68 }, from: { near: -.2, pitch: .3, brows: .2, sad: .2 }, cues: [
    [0, { pitch: 0, yaw: .1, smile: .35, brows: .3 }, 4], [1, { yaw: 0, near: 0, smile: .1, sad: .4, brows: .1 }, 2], [2, { pitch: .3, yaw: -.1, smile: .35, sad: .2 }, 2], [2, { pitch: 0, yaw: 0 }, 2.5, 1.8], [3, { pitch: .28, smile: 0, brows: .1 }, 3], [4, { pitch: .28 }], [4, { pitch: 0, brows: .3, smile: .2 }, 3, 2.4], [5, { near: .5, yaw: -.1, sad: .5, smile: .3, brows: 0 }, 1.4], [5, { hand: 1, handY: 1.52, yaw: 0 }, 1.6, 2]], stay: 1 },
};

/** Get whoever comes after this wave ready, so nobody waits for her at the glass. */
export function expect(wave: number) {
  const id = messageFor(wave); if (id && SCENES[id]) void fetchPerson(SCENES[id]!.look.who);
  if (id === "juno_7") void fetchPerson("child_3");
}
/** And the passenger, for the opening. */
export const expectPrologue = () => { void fetchPerson("you_21"); };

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

/** One scene on screen: canvas, captions, clock, skip keys. Everything it starts, `end` stops. */
function openScene(audio: StoryAudio, room: "visit_room" | "visit_bus" | null) {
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
  let voice: Voice | null = null;
  let playing: { id: LineId; started: number; cues: Cue[]; done: Set<Cue>; rate: number } | null = null;
  const tone = room ? audio.play(room, { loop: true, volume: .8, jitter: 0, priority: 1 }) : null;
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
      const t = (now - playing.started) / 1000, line = LINE[playing.id], cues = line.cues || [];
      const at = cues.findIndex(([a, b], i) => t >= a && t < Math.min(b + .55, cues[i + 1]?.[0] ?? 1e9));
      const speakingNow = at >= 0 && t < cues[at][1];
      caption(at >= 0 ? line.say[at][0] : "", playing.id, at >= 0 ? t - cues[at][0] : 0);
      stage?.to(speakingNow ? { talk: .25 + .55 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.3)) } : { talk: 0 }, playing.rate);
      for (const cue of playing.cues) {
        if (playing.done.has(cue) || t < (cues[cue[0]]?.[0] ?? 0) + (cue[3] || 0) - (cue[3] ? 0 : .25)) continue;
        playing.done.add(cue); playing.rate = cue[2] ?? 2.5;
        stage?.to(cue[1], playing.rate);
        if (cue[1].hand === 1) audio.play("visit_touch", { volume: .6, delay: .75, jitter: .05 });
      }
    }
    stage?.draw(dt, fade); // black film is still film: dust and scratches run over the cards
  };
  const caption = (text: string, id?: LineId, into = 0) => {
    const shown = text === SUNG ? `♪ ${SINGS[id!]!.filter(([from]) => into >= from).at(-1)![1]}` : text;
    if (id) cap.dataset.who = LINE[id].who;
    if (shown) { if (cap.textContent !== shown) cap.textContent = shown; cap.classList.toggle("sung", text === SUNG); }
    cap.classList.toggle("on", !!shown);
  };
  raf = requestAnimationFrame(tick);
  const scene = {
    root, over, get stage() { return stage; }, get live() { return live; }, caption, handlers,
    fade(to: number, seconds: number) { fadeTo = to; fadeRate = 1 / Math.max(.05, seconds); },
    async wait(seconds: number) { await Promise.race([wait(seconds), over]); return live; },
    async title(big: string, small: string, seconds: number) {
      // Photographed with the scene; the copy in the page is for screen readers, and for no WebGL.
      when.innerHTML = "<b></b><span></span>"; when.children[0].textContent = big; when.children[1].textContent = small;
      void stage?.title(big, small); when.classList.toggle("on", !stage);
      const go = await scene.wait(seconds); when.classList.remove("on"); void stage?.title(); return go;
    },
    /** Says a line, acting out `cues`; resolves when it has been said. */
    async say(id: LineId, cues: Cue[] = [], cut = false) {
      if (!live) return false;
      voice = audio.play(id, { jitter: 0, priority: 1 });
      playing = { id, started: performance.now(), cues, done: new Set(), rate: 2.5 };
      const go = await scene.wait((cut ? LINE[id].cues!.at(-1)![1] : LINE[id].seconds!) + .05);
      if (go) { playing = null; stage?.to({ talk: 0 }); caption(""); }
      return go;
    },
    buttons(list: Array<[code: string, key: string, label: string, act: () => void]>) {
      keys.replaceChildren(...list.map(([code, key, label, act]) => {
        handlers[code] = act;
        const b = document.createElement("button"); b.type = "button"; b.innerHTML = "<kbd></kbd>"; b.firstChild!.textContent = key; b.append(label);
        b.addEventListener("click", act); return b;
      }));
      keys.classList.toggle("on", list.length > 0);
    },
    end() {
      if (!live) return;
      live = false; covering = false; if (open === scene) open = null;
      cancelAnimationFrame(raf); window.removeEventListener("keydown", onKey, true);
      voice?.stop(.25); tone?.stop(.5);
      audio.duck(HUSHED, 0, 0, .5);
      stage?.dispose(); root.remove(); finish();
    },
  };
  open = scene;
  return scene;
}

export function hush() {
  open?.end();
  voiceOver?.stop(.2); voiceOver = null; busyUntil = 0;
  document.querySelector("body > .rb-cap")?.classList.remove("on");
}

// ── A visit ────────────────────────────────────────────────────────────────
const NUMBERS = ["", "Three", "Six", "Nine", "Twelve", "Fifteen", "Eighteen", "Twenty-one", "Twenty-four", "Twenty-seven"];

/** She comes to the window. Resolves when you have gone back in. `timed` never waits for you (co-op). */
export async function visit(audio: StoryAudio, id: LineId, timed = false) {
  const line = LINE[id], acting = SCENES[id]!, wave = line.wave!;
  const scene = openScene(audio, "visit_room");
  const { stage } = scene;
  const visitsBefore = (Object.keys(LINE) as LineId[]).filter(other => (LINE[other].wave || 1e9) < wave).length;
  stage?.begin("visit", acting.look, acting.from, Math.max(0, visitsBefore - 1), id === "juno_7");
  let left = false, spoken = false, touched = false;
  let leave = () => {};
  const leaving = new Promise<void>(resolve => { leave = () => { left = true; resolve(); }; });
  const goBack = () => leave();
  scene.handlers.Escape = goBack;
  const touch = () => {
    if (touched || left) return;
    touched = true;
    // Hers comes up to meet yours if it is not there already.
    stage?.to({ yours: 1, hand: 1, near: Math.max(.6, stage.pose.near), yaw: 0, pitch: .04, smile: Math.max(.25, stage.pose.smile), sad: .6, angry: 0 }, 2.2);
    audio.play("visit_touch", { volume: .7, delay: .35, jitter: .05 });
    scene.buttons([["Space", "Space", spoken ? "Go back in" : "Leave", goBack]]);
  };

  // Time first, so it is never in doubt: how long it has been, and who got older.
  await scene.wait(.5);
  const years = NUMBERS[wave] || String(wave * 3);
  const who = id === "gran_22" ? "Visiting day. You are still 21." : `Visiting day. Juno is ${junoAge(wave)}. You are still 21.`;
  await Promise.race([scene.title(`${years} years have passed outside`, who, 3.6), leaving]);
  if (scene.live && !left) {
    scene.fade(1, 1.6);
    scene.buttons([["Space", "Space", "Leave", goBack], ...(id === "gran_22" ? [] : [["KeyE", "E", "Put your hand on the glass", touch] as [string, string, string, () => void]])]);
    if (acting.late) {
      await Promise.race([scene.wait(acting.late), leaving]);
      if (!left) stage?.to({ here: 1, x: 0, near: 0 }, 1.1);
    }
    if (!left) await Promise.race([scene.wait(1.5), leaving]);
    if (!left) await Promise.race([scene.say(id, acting.cues), leaving]);
    spoken = true;
  }
  if (scene.live && !left) {
    if (!timed) {
      scene.buttons([...(touched || id === "gran_22" ? [] : [["KeyE", "E", "Put your hand on the glass", touch] as [string, string, string, () => void]]), ["Space", "Space", "Go back in", goBack]]);
      // She stays as long as she can. If you say nothing, she is the one who goes.
      await Promise.race([scene.wait(16), leaving]);
    } else await scene.wait(1.5 + (acting.stay || 0));
    if (scene.live && !left) { stage?.to({ hand: 0, yaw: .8, near: -.4, x: -.2, child: 0 }, 1.2); await scene.wait(1.4); }
  }
  if (scene.live) { scene.buttons([]); scene.fade(0, left ? .45 : 1.1); await scene.wait(left ? .5 : 1.3); }
  scene.end();
}

/** A line over the action, for when the game must not stop. */
let voiceOver: Voice | null = null;
export function speak(audio: StoryAudio, id: LineId) {
  if (open) return;
  style(); hush();
  const line = LINE[id];
  let cap = document.querySelector<HTMLElement>("body > .rb-cap");
  if (!cap) { cap = el("rb-cap"); document.body.append(cap); }
  voiceOver = audio.play(id, { jitter: 0, priority: 1 });
  audio.duck(["music", "world", "voices"], .5, line.seconds, .8);
  const mine = busyUntil = performance.now() + line.seconds! * 1000;
  line.say.forEach(([phrase], i) => setTimeout(() => { if (busyUntil === mine) { cap!.dataset.who = line.who; cap!.textContent = phrase; cap!.classList.add("on"); } }, line.cues![i][0] * 1000));
  setTimeout(() => { if (busyUntil === mine) cap!.classList.remove("on"); }, line.seconds! * 1000 + 300);
}

// ── Before wave one ────────────────────────────────────────────────────────
/** The number 40, then the studio lights. Returns a check that turns true once it is over. */
export function prologue(audio: StoryAudio) {
  let done = false;
  void (async () => {
    const scene = openScene(audio, "visit_bus");
    scene.stage?.begin("bus", { who: "you_21", grey: 0, coat: [.07, .09, .12], skin: [.36, .185, .105] }, { x: -.30, near: .3, yaw: -.35, pitch: .12 });
    scene.buttons([["Space", "Space", "Skip", () => scene.end()]]);
    await scene.wait(.5);
    if (scene.live) await scene.title("The last bus, tonight", `You are 21. Your sister Juno is ${junoAge(0)}. It is just the two of you.`, 4.6);
    scene.fade(1, 1.6);
    await scene.wait(1.5);
    if (scene.live) await scene.say("you_ferry", [
      [0, { pitch: .04, smile: .35 }], [1, { yaw: -.1, smile: .5 }, 1.6], [2, { yaw: -.3, smile: .25 }, 1.6], [3, { yaw: -.1, roll: .06, shake: .25, smile: .8 }, 2], [4, { roll: 0, shake: 0, yaw: -.4, smile: .1, sad: .4 }, 2], [5, { yaw: -.2, smile: .3 }, 2], [6, { pitch: .2, yaw: -.15, smile: 0, sad: .7 }, 1.4], [7, { near: .4, pitch: .26, sad: .9 }, 1], [8, { near: .5, pitch: .08, yaw: 0, cry: .15 }, 1.4], [9, { pitch: .05 }, 2]], true);
    // The bus tells the truth for you, and you hang up.
    if (scene.live) await scene.say("bus_stop", [[0, { yaw: -.55, pitch: -.12, brows: .5, sad: .5, cry: 0 }, 6], [1, { yaw: -.2, pitch: .3, brows: 0, sad: .9 }, 1.6]]);
    if (scene.live) {
      scene.fade(0, .05); scene.stage?.lamps(true);
      await scene.say("vey_welcome");
      scene.stage?.lamps(false);
      await scene.wait(.4);
    }
    scene.end();
    done = true;
  })();
  return () => done;
}

// ── The ending ─────────────────────────────────────────────────────────────
/** You wake. `cleared` waves decide how old she is; the last line never changes. */
export async function playEnding(audio: StoryAudio, cleared: number, done: () => void) {
  const age = junoAge(cleared), old = age >= 45;
  const scene = openScene(audio, "visit_room");
  const { stage } = scene;
  const base = cleared >= 18 ? SCENES.juno_20! : cleared >= 15 ? SCENES.juno_15! : cleared >= 9 ? SCENES.juno_11! : cleared >= 6 ? SCENES.juno_7! : cleared >= 3 ? SCENES.juno_3! : SCENES.juno_1!;
  const coat: Look["coat"] = cleared >= 9 ? [.07, .055, .045] : base.look.coat;
  stage?.begin("bed", { ...base.look, coat, height: Math.min(base.look.height ?? 1.64, 1.56) - .04 }, { x: .06, pitch: .55, roll: .28, lids: 0, focus: 0, near: -.1 });
  scene.handlers.Escape = () => scene.end();
  await scene.wait(1);
  if (scene.live) await scene.title("You wake up under the studio", `${cleared * 3} years have passed. Juno is ${age}. You are still 21.`, 4.6);
  await scene.wait(.6);
  scene.fade(1, .1);
  // Eyes that have not been used for a long time.
  for (const [lids, hold] of [[.35, .8], [0, .9], [.55, 1], [.1, .5], [1, 2.6]] as const) { if (!scene.live) break; stage?.to({ lids, focus: lids * .55 }, 3); await scene.wait(hold); }
  stage?.to({ focus: .75 }, .8);
  await scene.wait(2.2);
  stage?.to({ pitch: .1, roll: .05 }, 5); await scene.wait(.9);         // something wakes her
  stage?.to({ pitch: -.02, roll: 0, near: .35, brows: .7, sad: .3 }, 1.2); await scene.wait(4.5); // she looks for a long time
  // What the bed is, and the lie you left on, so the last line lands.
  if (scene.live) await (age < 35
    ? scene.say("end_shout", [[0, { near: .5, sad: .7, cry: .3 }, 3], [1, { angry: .9, brows: 0, cry: 0 }, 5], [2, { near: .6, angry: .7 }, 3], [3, { yaw: .4, pitch: .15, angry: .3, sad: .8 }, 2]])
    : scene.say(old ? "end_wake_old" : "end_wake_young", [[0, { near: .5, sad: .7, cry: .3 }, 2], [1, { yaw: .3, pitch: -.12, smile: .3, brows: .3, cry: .1 }, 1.8], [1, { yaw: 0, pitch: 0, smile: .5 }, 2, 3], [2, { near: .6, smile: .2, sad: .8, brows: 0, cry: .2 }, 1.4], [3, { near: .65, pitch: .05, smile: .35, sad: .6 }, 1.6]]));
  if (scene.live) { stage?.to({ yaw: 0, pitch: 0, near: .7, angry: 0, brows: 0, sad: .6 }, 1.1); await scene.wait(1.9); }
  if (scene.live) await scene.say(old ? "end_little_old" : "end_little_young", [[0, { near: .85, roll: .08, smile: .4, cry: .2 }, 1]]);
  await scene.wait(1.9);
  if (scene.live) await scene.say("end_ferry");
  // She laughs until it turns into the other thing.
  await scene.wait(.7);
  stage?.to({ shake: .8, pitch: -.12, smile: 1, cry: .1 }, 4); await scene.wait(2.6);
  stage?.to({ shake: .55, pitch: .45, roll: .12, near: 1, smile: 0, cry: 1, sad: .6 }, .9); await scene.wait(4.2);
  stage?.to({ shake: .2, lids: .5 }, .8); await scene.wait(1.4);
  stage?.to({ lids: 0 }, 2); scene.fade(0, 1.4); await scene.wait(2.2);
  if (scene.live) { await scene.title("The Ferry Job", `You were gone ${cleared * 3} years. Juno is ${age}. You are still 21.`, 4.5); await scene.wait(.8); }
  scene.end();
  done();
}
