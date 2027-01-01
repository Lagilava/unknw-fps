// The replay's controls: a strip of card along the bottom with the timeline punched where you killed something,
// and the week and your health written straight on the picture, as the HUD is. Built in code so both HTML entry
// points get it; the look is at the end of menu_halo.css (".rp-").
import { VIEW, type Replay, type ReplayRecording } from "./replay";
import { escapeHtml as escape } from "./ferry_ui";

const SPEEDS = [0.25, 0.5, 1, 2, 4];

interface ScreenHooks {
  /** The key the player uses for looking behind them (they may have moved it off V). */
  isLookKey(code: string): boolean;
  gunName(index: number): string;
  /** The weather and darkness must match for a recording to be shown now. */
  canShow(rec: ReplayRecording): boolean;
  onOpen?(): void;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function installReplayScreen(replay: Replay, hooks: ScreenHooks) {
  const root = document.createElement("div");
  root.id = "replay-screen";
  root.className = "rp hidden";
  root.innerHTML = `
    <header class="rp-head"><h2></h2><p class="rp-how"></p></header>
    <p class="rp-facts"></p>
    <p class="rp-view"></p>
    <div class="rp-card" data-stock="white">
      <div class="rp-track" role="slider" tabindex="0" aria-label="Replay time"><div class="rp-line"><i class="rp-fill"></i></div><div class="rp-marks"></div><i class="rp-head-pin"></i></div>
      <div class="rp-row">
        <button type="button" class="rp-play"><b></b><small>Space</small></button>
        <span class="rp-time"></span>
        <button type="button" class="rp-slow" aria-label="Slower"><b>Slower</b><small>,</small></button>
        <span class="rp-speed"></span>
        <button type="button" class="rp-fast" aria-label="Faster"><b>Faster</b><small>.</small></button>
        <button type="button" class="rp-look"><b></b><small>V</small></button>
        <span class="rp-gap"></span>
        <button type="button" class="rp-prev"><b>Week before</b><small>[</small></button>
        <button type="button" class="rp-next"><b>Week after</b><small>]</small></button>
        <button type="button" class="rp-exit"><b>Leave</b><small>Esc</small></button>
      </div>
    </div>`;
  document.body.append(root);
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const head = $("h2"), how = $(".rp-how"), facts = $(".rp-facts"), view = $(".rp-view"), time = $(".rp-time"), speed = $(".rp-speed");
  const fill = $(".rp-fill"), pin = $(".rp-head-pin"), marks = $(".rp-marks"), track = $(".rp-track");
  const play = $(".rp-play b"), look = $(".rp-look b"), prev = $<HTMLButtonElement>(".rp-prev"), next = $<HTMLButtonElement>(".rp-next");
  const shown: Record<string, string> = {};
  const put = (el: HTMLElement, key: string, value: string, html = false) => {
    if (shown[key] === value) return;
    shown[key] = value;
    if (html) el.innerHTML = value; else el.textContent = value;
  };
  let trackWidth = 0;
  window.addEventListener("resize", () => { trackWidth = 0; });
  let current: ReplayRecording | null = null, marksOf = -1, marksAt = -1, exitFn: (() => void) | undefined, switching = false;

  const available = () => replay.list().filter(hooks.canShow);

  function open(rec?: ReplayRecording, onExit?: () => void) {
    const list = available();
    const pick = rec && list.includes(rec) ? rec : list[list.length - 1];
    if (!pick) return false;
    current = pick;
    exitFn = onExit;
    replay.start(pick, () => {
      if (switching) return;
      root.classList.add("hidden"); current = null; exitFn?.();
    });
    root.classList.remove("hidden");
    for (const key of Object.keys(shown)) delete shown[key];
    marksOf = -1; trackWidth = 0;
    hooks.onOpen?.();
    update();
    return true;
  }

  /** Another week, in the same screen. */
  function switchTo(step: number) {
    const list = available(), at = current ? list.indexOf(current) : -1, rec = list[at + step];
    if (!rec || !current) return;
    switching = true;
    try { replay.stop(); } finally { switching = false; }
    open(rec, exitFn);
  }

  function close() { replay.stop(); }

  function seekTo(clientX: number) {
    const box = track.getBoundingClientRect(), s = replay.status();
    if (!s || box.width <= 0) return;
    replay.seek(Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * s.duration);
  }
  let dragging = false;
  track.addEventListener("pointerdown", e => { dragging = true; track.setPointerCapture(e.pointerId); seekTo(e.clientX); });
  track.addEventListener("pointermove", e => { if (dragging) seekTo(e.clientX); });
  track.addEventListener("pointerup", () => { dragging = false; });

  const faster = (step: number) => {
    const s = replay.status();
    if (!s) return;
    const i = SPEEDS.indexOf(s.speed);
    replay.setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 2 : i) + step))]);
  };
  const skip = (seconds: number) => { const s = replay.status(); if (s) replay.seek(s.t + seconds); };
  $(".rp-play").addEventListener("click", () => replay.play());
  $(".rp-slow").addEventListener("click", () => faster(-1));
  $(".rp-fast").addEventListener("click", () => faster(1));
  $(".rp-look").addEventListener("click", () => replay.lookBehind());
  prev.addEventListener("click", () => switchTo(-1));
  next.addEventListener("click", () => switchTo(1));
  $(".rp-exit").addEventListener("click", close);
  // A click on the picture itself stops or starts it, as in a video player. It covers the canvas, so the game never sees it.
  root.addEventListener("click", e => { if (!(e.target as HTMLElement).closest(".rp-card")) replay.play(); });
  root.addEventListener("contextmenu", e => e.preventDefault());

  // Before the game's own keys: Space must not start a new run from the death screen, Esc must not resume.
  window.addEventListener("keydown", e => {
    if (!replay.playing) return;
    e.stopImmediatePropagation();
    if (/^F\d/.test(e.code) || e.ctrlKey || e.metaKey) return; // full screen, reload and the console still work
    e.preventDefault();
    if (e.repeat && !["ArrowLeft", "ArrowRight"].includes(e.code)) return;
    if (hooks.isLookKey(e.code)) { replay.lookBehind(); return; }
    switch (e.code) {
      case "Space": case "KeyK": replay.play(); break;
      case "ArrowLeft": case "KeyJ": skip(-5); break;
      case "ArrowRight": case "KeyL": skip(5); break;
      case "Home": replay.seek(0); break;
      case "Comma": case "Minus": case "NumpadSubtract": faster(-1); break;
      case "Period": case "Equal": case "NumpadAdd": faster(1); break;
      case "BracketLeft": switchTo(-1); break;
      case "BracketRight": switchTo(1); break;
      case "Escape": case "Backspace": close(); break;
    }
  }, true);
  window.addEventListener("keyup", e => { if (replay.playing) e.stopImmediatePropagation(); }, true);

  /** Once a drawn frame while it plays. Writes only what changed. */
  function update() {
    const s = replay.status();
    if (!s) return;
    const rec = s.rec, v = s.view;
    const list = available(), at = list.indexOf(rec);
    const outcome = rec.outcome === "cleared" ? "cleared" : rec.outcome === "down" ? "the week you went under" : rec.ended ? "" : "so far";
    put(head, "head", `Week ${rec.wave}${outcome === "cleared" ? ", cleared" : ""}`);
    put(how, "how", outcome && outcome !== "cleared" ? outcome[0].toUpperCase() + outcome.slice(1) : "Played back from your own eyes");
    const health = Math.max(0, Math.ceil(v[VIEW.hp]));
    put(facts, "facts", `<span><b>${health}</b> health</span><span><b>${Math.round(v[VIEW.mag])}</b> / ${Math.round(v[VIEW.ammo])} ${escape(hooks.gunName(v[VIEW.gun]))}</span><span><b>${Math.round(v[VIEW.score]).toLocaleString()}</b> score</span>`, true);
    put(view, "view", s.lookBehind ? "Looking behind you" : "");
    put(play, "play", s.paused ? (s.t >= s.duration - .05 ? "Again" : "Play") : "Pause");
    put(look, "look", s.lookBehind ? "Look ahead" : "Look behind");
    put(time, "time", `${clock(s.t)} of ${clock(s.duration)}`);
    put(speed, "speed", s.speed === 1 ? "Normal speed" : s.speed < 1 ? `${s.speed === .5 ? "Half" : "Quarter"} speed` : `${s.speed} times as fast`);
    prev.disabled = at <= 0;
    next.disabled = at < 0 || at >= list.length - 1;
    const frac = s.duration > 0 ? s.t / s.duration : 0;
    fill.style.transform = `scaleX(${frac.toFixed(4)})`;
    if (!trackWidth) trackWidth = track.clientWidth;
    pin.style.transform = `translateX(${(frac * trackWidth).toFixed(1)}px)`;
    // A hole punched for every kill, a notch where you went down. Remade only when new ones came in.
    if (marksOf !== rec.id || marksAt !== rec.marks.length) {
      marksOf = rec.id; marksAt = rec.marks.length;
      const span = Math.max(.001, s.duration);
      marks.innerHTML = rec.marks.map(m => `<i class="rp-mark is-${m.kind}" style="left:${(m.t / span * 100).toFixed(2)}%" title="${m.kind === "down" ? "You went down" : m.kind === "hurt" ? "Hit" : m.kind === "headshot" ? "Headshot" : "Kill"}"></i>`).join("");
    }
  }

  return { open, close, update, available };
}
