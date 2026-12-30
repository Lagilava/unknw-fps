// The game's own cutscenes as recorded films, so a slow graphics chip plays a video instead of drawing them.
// Only the picture is recorded (src/scripts/record-films.cjs): sound, black bars and fades still run live on top, and
// the last shot into the wave is always live. No film, or not downloaded in time: the cutscene is drawn as before.
import type { GraphicsLevel } from "./graphics_level";
import { RECORDED_DARK, RECORDED_LOOK, type Look } from "./color_grade";
import { filmFilterSVG, matchFilm } from "./film_colours";

/** What the game would draw this moment of the cutscene in: its grade, the weather's white balance, and whether the lights are out. */
export interface LiveColours { look: Look; eye: { x: number; y: number; z: number }; dark: boolean }

/** Seconds each film covers from the start of its cutscene. A cutscene cut differently since then is drawn live. */
export const FILM_SECONDS: Record<string, number> = {
  cue_intro: 22.8, cue_blackout: 16.1, cue_blackout_20: 13.4, cue_blackout_30: 14.7, cue_blackout_40: 13.2, cue_blackout_50: 13,
};
export type FilmSize = 2160 | 1080 | 720;
/** 4K is AV1, half the size of H.264 at that quality; every chip that can really play 4K can play it. */
const AV1_4K = { type: "file", video: { contentType: 'video/mp4; codecs="av01.0.12M.10"', width: 3840, height: 2160, bitrate: 12e6, framerate: 30 } } as const;

/** 4K for the High level on a screen that shows it, 1080p in the middle, 720p for phones, Very low and saving data. */
export function filmSize(m: { level: GraphicsLevel; mobile: boolean; screen: number; plays4k: boolean; saveData: boolean }): FilmSize {
  if (m.mobile || m.saveData || m.level === "lowest") return 720;
  return m.level === "high" && m.screen > 1200 && m.plays4k ? 2160 : 1080;
}
async function plays4k() {
  try { const can = await navigator.mediaCapabilities.decodingInfo(AV1_4K); return can.supported && can.smooth && can.powerEfficient; } catch (_) { return false; }
}

/** How the video follows the game's clock: keep it, nudge its speed, or jump. */
export function follow(film: number, game: number): { rate: number; seek: boolean } {
  const behind = game - film;
  if (Math.abs(behind) > .6) return { rate: 1, seek: true };
  return { rate: Math.abs(behind) < .04 ? 1 : Math.max(.85, Math.min(1.15, 1 + behind * .6)), seek: false };
}

export function createRecordedFilms(canvas: HTMLCanvasElement, device: { level: GraphicsLevel; mobile: boolean }) {
  let video: HTMLVideoElement | null = null, size: Promise<FilmSize> | null = null;
  let held = "", url = "", loading: { name: string; done: Promise<boolean>; stop: AbortController } | null = null;
  let failedAt = -1e9;
  let playing = false, clock = 0, seen = -1, seenAt = 0, lateSince = 0;

  const pickSize = () => size ??= plays4k().then(can => filmSize({ ...device, plays4k: can,
    screen: Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1), saveData: !!(navigator as any).connection?.saveData }));
  function screenVideo() {
    if (video) return video;
    video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.preload = "auto"; video.hidden = true;
    video.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;pointer-events:none;z-index:0";
    video.addEventListener("error", () => { if (playing) stop(); });
    canvas.insertAdjacentElement("afterend", video);
    return video;
  }

  /** Downloads a film ahead of time, whole, so that it cannot stall half way. Only one is kept. */
  function prepare(name: string, small = false): Promise<boolean> {
    if (api.off || !(name in FILM_SECONDS)) return Promise.resolve(false);
    if (held === name) return Promise.resolve(true);
    if (loading?.name === name && !small) return loading.done;
    if (playing || (!small && performance.now() - failedAt < 5000)) return Promise.resolve(false); // the game asks every frame
    loading?.stop.abort();
    const stopper = new AbortController();
    const done = (async () => {
      try {
        const answer = await fetch(`../assets/films/${name}-${small ? 720 : await pickSize()}.mp4`, { signal: stopper.signal });
        if (!answer.ok) throw new Error(`${answer.status}`);
        const data = await answer.blob();
        if (stopper.signal.aborted || playing) return false;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(data.type.startsWith("video/") ? data : new Blob([data], { type: "video/mp4" })); held = "";
        const v = screenVideo();
        v.src = url; v.load();
        await new Promise((shown, broken) => { v.addEventListener("loadeddata", shown, { once: true }); v.addEventListener("error", broken, { once: true }); });
        if (stopper.signal.aborted) return false;
        held = name;
        return true;
      } catch (_) {
        if (!stopper.signal.aborted) { failedAt = performance.now(); loading = null; } // so that it can be asked for again
        return false;
      }
    })();
    loading = { name, done, stop: stopper };
    return done;
  }
  /** Waits for a film whose cutscene is about to begin. Too slow: the small copy, because drawn live from wherever the player
   *  stands the cutscene is not quite the same one. */
  async function ready(name: string, patience = 6000) {
    const wait = (ms: number) => new Promise<boolean>(done => setTimeout(done, ms, false));
    if (!await Promise.race([prepare(name), wait(patience)]) && !api.off && name in FILM_SECONDS) await Promise.race([prepare(name, true), wait(patience * 2)]);
    if (held !== name || !video) return false;
    // A video that has lain still for a wave is put to sleep by the browser: wake it now, not during the first shot.
    const v = video;
    await Promise.race([v.play().then(() => new Promise(back => { v.pause(); v.addEventListener("seeked", back, { once: true }); v.currentTime = 0; })).catch(() => {}), new Promise(done => setTimeout(done, 1500))]);
    return true;
  }
  /** Pausing a video that has only just been told to play is no failure. */
  const play = (v: HTMLVideoElement) => { v.play().catch(error => { if (error?.name !== "AbortError") stop(); }); };

  // The film is shown in the grade the game has now (film_colours.ts). The lights go out in the middle of some: the filter then
  // changes on the film's own frame, not the game's, or one frame would flash.
  let colours: { dark: boolean; now: string; next: string; at: number } | null = null;
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  defs.setAttribute("style", "position:absolute;width:0;height:0"); defs.setAttribute("aria-hidden", "true");
  function filterFor({ look, eye, dark }: LiveColours) {
    const match = matchFilm(dark ? RECORDED_DARK : RECORDED_LOOK, look, eye), own = canvas.style.filter === "none" ? "" : canvas.style.filter;
    if (!match) return own || "none";
    const id = dark ? "film-dark" : "film-day";
    if (!defs.isConnected) document.body.append(defs);
    defs.querySelector(`#${id}`)?.remove(); defs.insertAdjacentHTML("beforeend", filmFilterSVG(id, match));
    return `url(#${id}) ${own}`; // then the player's own contrast and colour
  }
  function showColours(live: LiveColours) {
    if (!video) return;
    if (!colours) { const first = filterFor(live); colours = { dark: live.dark, now: first, next: first, at: 0 }; video.style.filter = first; }
    else if (live.dark !== colours.dark) { colours.dark = live.dark; colours.next = filterFor(live); colours.at = clock; }
    if (colours.now !== colours.next && video.currentTime >= colours.at - .02) video.style.filter = colours.now = colours.next;
  }

  /** The cutscene begins. `seconds` is how long its recorded part lasts as the game would draw it now. */
  function start(name: string, seconds: number) {
    if (api.off || held !== name || !video || video.readyState < 2 || Math.abs(seconds - FILM_SECONDS[name]) > .05) return false;
    playing = true; clock = 0; seen = -1; lateSince = 0;
    colours = null; // the first covers() sets them, once the cutscene has put its own weather up
    video.currentTime = 0; video.playbackRate = 1; video.hidden = false;
    play(video);
    return true;
  }
  /** The live picture is drawn this frame; the film goes once it is on screen. */
  function stop() {
    if (!playing) return;
    playing = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!playing && video) { video.pause(); video.hidden = true; } }));
  }
  /** Called once a frame before drawing: true while the film is the picture. */
  function covers(now: number, live?: LiveColours) {
    if (!playing || !video) return false;
    if (clock >= FILM_SECONDS[held]) { stop(); return false; }
    if (live) showColours(live);
    if (clock !== seen) { seen = clock; seenAt = now; if (video.paused) play(video); }
    else if (now - seenAt > 200) { video.pause(); return true; } // the game is paused
    const { rate, seek } = follow(video.currentTime, clock);
    if (video.playbackRate !== rate) video.playbackRate = rate;
    if (!seek) lateSince = 0;
    else {
      if (!video.seeking) video.currentTime = clock;
      lateSince ||= now;
      if (now - lateSince > 1500) { stop(); return false; } // this machine cannot play it: draw instead
    }
    return true;
  }
  const api = { off: false, prepare, ready, start, stop, covers, at: (t: number) => { clock = t; }, state: () => ({ held, playing, clock, film: video?.currentTime ?? 0, height: video?.videoHeight ?? 0 }) };
  return api;
}
