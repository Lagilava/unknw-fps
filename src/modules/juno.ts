// The story as it is heard: Juno's messages between waves, the recording you left her, and the
// ending you reach by lowering your gun. The words and clip lengths are in juno_lines.json,
// the voices are rendered by scripts/audio/build-juno.py. Built in code for both entry points.
import LINES from "./juno_lines.json";

export type LineId = keyof typeof LINES;
export interface Line { who: string; text: string; wave?: number; after?: string; seconds: number }
export const LINE = LINES as Record<LineId, Line>;

/** Seventeen when you left; three years pass outside for every wave you survive. */
export const junoAge = (cleared: number) => 17 + 3 * cleared;

/** What is waiting once `cleared` waves are behind you, if anything is. */
export function messageFor(cleared: number): LineId | null {
  const found = (Object.keys(LINE) as LineId[]).find(id => LINE[id].wave === cleared);
  return found || null;
}

export const speakerOf = (id: LineId) => {
  const line = LINE[id];
  return line.who === "Juno" && line.wave ? `Juno, ${junoAge(line.wave)}` : line.who;
};

interface Voice { stop(fade?: number): void }
export interface StoryAudio {
  play(name: string, options?: { volume?: number; jitter?: number; priority?: number; bus?: "ui" }): Voice | null;
  duck(buses: Array<"music" | "world" | "voices">, amount: number, hold?: number, release?: number): void;
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
let voice: Voice | null = null;
let cardTimer = 0;
let busyUntil = 0;

function style() {
  if (document.getElementById("rb-juno-style")) return;
  const node = document.createElement("style");
  node.id = "rb-juno-style";
  node.textContent = `
    #rb-juno { position: fixed; left: 50%; bottom: 17vh; transform: translate(-50%, 8px); width: min(640px, 86vw); z-index: 75;
      padding: 12px 18px 14px; background: rgba(6,10,16,.78); border-left: 3px solid #7fe9ff; color: #f2f6f8; opacity: 0;
      pointer-events: none; transition: opacity .35s, transform .35s; font: 500 17px/1.5 var(--ui-font, system-ui, sans-serif); }
    #rb-juno.show { opacity: 1; transform: translate(-50%, 0); }
    #rb-juno span { display: block; margin-bottom: 4px; color: #7fe9ff; font-size: 12px; letter-spacing: .18em; text-transform: uppercase; }
    #rb-juno p { margin: 0; }
    #rb-ending { position: fixed; inset: 0; z-index: 120; background: #000; color: #e9e6df; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 22px; padding: 6vh 8vw; text-align: center; cursor: pointer;
      font: 400 clamp(17px, 2.4vw, 24px)/1.6 Georgia, serif; }
    #rb-ending p { margin: 0; max-width: 34em; animation: rbEndIn 1.2s ease both; }
    #rb-ending p b { display: block; font: 600 12px/2 var(--ui-font, system-ui, sans-serif); letter-spacing: .2em; color: #7fe9ff; text-transform: uppercase; }
    #rb-ending small { position: absolute; bottom: 24px; opacity: .4; font: 400 12px/1 var(--ui-font, system-ui, sans-serif); letter-spacing: .14em; }
    @keyframes rbEndIn { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }`;
  document.head.append(node);
}

function card(who: string, text: string, seconds: number) {
  style();
  let node = document.getElementById("rb-juno");
  if (!node) {
    node = document.createElement("div"); node.id = "rb-juno"; node.setAttribute("role", "status");
    document.body.append(node);
  }
  node.innerHTML = `<span>${escape(who)}</span><p>${escape(text)}</p>`;
  node.classList.add("show");
  window.clearTimeout(cardTimer);
  cardTimer = window.setTimeout(() => node!.classList.remove("show"), seconds * 1000);
}

/** Plays a line with its card. Returns how long it takes. */
export function speak(audio: StoryAudio, id: LineId): number {
  const line = LINE[id];
  voice?.stop(.2);
  voice = audio.play(id, { jitter: 0, priority: 1 });
  audio.duck(["music", "world", "voices"], .55, line.seconds, .8);
  card(speakerOf(id), line.after ? `${line.text} … ${line.after}` : line.text, line.seconds + 1.2);
  busyUntil = performance.now() + line.seconds * 1000;
  return line.seconds;
}

export const speaking = () => performance.now() < busyUntil;

export function hush() {
  voice?.stop(.2); voice = null; busyUntil = 0;
  window.clearTimeout(cardTimer);
  document.getElementById("rb-juno")?.classList.remove("show");
}

// ── Before wave one ────────────────────────────────────────────────────────
/** Your recording, then the studio. Stepped by the intro cutscene's clock; true once it is over. */
export function prologue(audio: StoryAudio) {
  let t = 0, step = 0;
  const cut = .5 + LINE.you_ferry.seconds;
  const end = cut + .3 + LINE.vey_welcome.seconds;
  return (dt: number) => {
    t += dt;
    if (step === 0 && t >= .5) { step = 1; speak(audio, "you_ferry"); }
    if (step === 1 && t >= cut) { step = 2; speak(audio, "vey_welcome"); }
    if (t < end) return false;
    hush();
    return true;
  };
}

// ── The ending ─────────────────────────────────────────────────────────────
type Page = { say?: LineId; text?: string; hold: number };
let closeOpen: (() => void) | null = null;

/** `cleared` waves decide how old she is when you wake. The last line never changes. */
export function playEnding(audio: StoryAudio, cleared: number, done: () => void) {
  style();
  closeEnding();
  const age = junoAge(cleared);
  const room = age >= 60
    ? "An old woman is asleep in the chair, still in her coat."
    : age >= 35 ? "A woman is asleep in the chair, still in her coat. There is grey coming into her hair."
      : "Your sister is in the chair in her work tabard, eating crisps.";
  const wakes = age >= 35
    ? "You're sick over the side. It wakes her. She looks at you for a long time."
    : "You're sick over the side. She stops chewing and looks at you for a long time.";
  const say = (id: LineId): Page => ({ say: id, hold: LINE[id].seconds + 1.4 });
  const pages: Page[] = [
    { text: "You wake on a narrow bed under the studio. You are twenty-one. The back of your neck is shaved.", hold: 6 },
    { text: room, hold: 4 },
    { text: wakes, hold: 5 },
    ...(age < 35 ? [say("end_shout")] : []),
    say(age >= 45 ? "end_little_old" : "end_little_young"),
    say("end_ferry"),
    { text: "She laughs until it turns into the other thing.", hold: 6 },
  ];
  const screen = document.createElement("div");
  screen.id = "rb-ending";
  screen.innerHTML = "<small>Click to continue</small>";
  document.body.append(screen);
  let index = 0, timer = 0;
  const shownAt = performance.now();
  const next = () => {
    window.clearTimeout(timer);
    if (index >= pages.length) { closeEnding(); done(); return; }
    const page = pages[index++];
    const p = document.createElement("p");
    if (page.say) {
      const line = LINE[page.say];
      p.innerHTML = `<b>${escape(line.who)}</b>${escape(line.text)}`;
      voice?.stop(.1);
      voice = audio.play(page.say, { jitter: 0, priority: 1 });
    } else p.textContent = page.text!;
    screen.querySelectorAll("p").forEach((old, i, all) => { if (i < all.length - 1) old.remove(); });
    screen.append(p);
    timer = window.setTimeout(next, page.hold * 1000);
  };
  // The click that was already on its way when you fell must not skip the first page.
  screen.addEventListener("pointerdown", () => { if (performance.now() - shownAt > 1500) next(); });
  closeOpen = () => { window.clearTimeout(timer); screen.remove(); hush(); };
  timer = window.setTimeout(next, 1800);
}

export function closeEnding() {
  const close = closeOpen; closeOpen = null; close?.();
}
