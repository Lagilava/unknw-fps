// UNKNW: the reactive score. Orchestra and synths, composed and rendered by
// scripts/audio/build-score.py; this module only decides what is heard when.
//
// * A SCENE is a set of loops that start on the same sample and stay in step. Intensity
//   (0..1, from the fight) opens and closes them, so the music builds without ever restarting.
// * Combat has ten CHAPTERS, one per wave, each with its own tempo and harmony around one song, the
//   tenth in the blackout. A new wave's chapter takes over on a phrase line, never mid-bar.
// * With nobody near, only a low bed is left: the place itself (ambience.ts) is the music then.
// * A STINGER is a one-shot (wave start, wave clear…). The scene dips under it.
// * A CUE is a cutscene's score. It follows the picture's clock and silences the scene.

import { MUSIC_URL } from "./sound_bank";

export type MusicScene = "off" | "menu" | "combat" | "dark";
export type Stinger = "sting_wave" | "sting_clear" | "sting_fail" | "sting_grid";

/** Each loop is at `rest` (or silent) below `from` and fully open at `to` (intensity). */
interface Stem { file: string; volume: number; from: number; to: number; rest?: number }
const CHAPTERS = 10;
/** The first loop of a scene is sixteen bars; chapters change every four. Tempo differs per chapter. */
const PHRASES = 4;

/** The loops of a scene; in combat, of this wave's chapter. */
export function stemsFor(scene: MusicScene, wave: number): Stem[] {
  if (scene === "off") return [];
  if (scene === "menu") return [{ file: "menu", volume: .9, from: 0, to: 0 }];
  if (scene === "dark") return [
    // A dance record: the drums come in as soon as there is anyone to fight, not when it gets bad.
    { file: "dark_base", volume: .75, from: 0, to: .15, rest: .55 },
    { file: "dark_drive", volume: .85, from: .03, to: .14 },
    { file: "w10_song", volume: .88, from: .08, to: .24 },
  ];
  const chapter = (Math.max(1, wave) - 1) % CHAPTERS + 1;
  const n = `w${Math.min(chapter, CHAPTERS - 1)}`; // power is back before the tenth wave ends
  const sooner = Math.min(.3, Math.floor((Math.max(1, wave) - 1) / CHAPTERS) * .15); // each time round, the top opens earlier
  return [
    { file: `${n}_bed`, volume: .85, from: .02, to: .25, rest: .4 },
    { file: `${n}_song`, volume: 1, from: .03, to: .16 },
    { file: `${n}_drive`, volume: .75, from: .1, to: .32 },
    { file: `${n}_peak`, volume: .7, from: .6 - sooner, to: .85 - sooner },
  ];
}

interface Host {
  context(): AudioContext | null;
  output(): AudioNode | null;
  /** `rate`: decode at this sample rate instead of the device's. */
  fetchBuffer(url: string, rate?: number): Promise<AudioBuffer | null>;
  isLite(): boolean;
}
interface Playing { source: AudioBufferSourceNode; gain: GainNode; stem: Stem }
interface Shot { name: string; source: AudioBufferSourceNode; gain: GainNode; startedAt: number; endsAt: number }

export type MusicDirector = ReturnType<typeof createMusicDirector>;

export function createMusicDirector(host: Host) {
  const files = new Map<string, Promise<AudioBuffer | null>>();
  const ready = new Map<string, AudioBuffer>();
  let bed: GainNode | null = null; // all scene loops; dips under stingers and cues
  let scene: MusicScene = "off";
  let playing: Playing[] = [], leaving: Playing[] = []; // leaving: a chapter playing out its last phrase
  let wanted = "", startedAt = 0; // the stem files asked for; when the current loops began
  let intensity = 0, lastUpdate = 0;
  let rate = 1, rateFrom = 1, rateAt = 0, rateGlide = .1; // slow time bends the score like a tape
  let sting: Shot | null = null;
  let cue: (Shot & { corrected: number }) | null = null;
  let cueWanted = false;

  function load(file: string) {
    let pending = files.get(file);
    if (!pending) {
      pending = host.fetchBuffer(`${MUSIC_URL}${file}.ogg`, host.isLite() ? 24000 : undefined).then(buffer => { if (buffer) ready.set(file, buffer); return buffer; });
      files.set(file, pending);
    }
    return pending;
  }
  /** One file after another with air between them: each is up to 25 MB once decoded, and four landing in one frame stop the game. */
  async function inTurn(names: string[], still: () => boolean) {
    for (const file of names) {
      if (ready.has(file)) continue;
      await load(file);
      if (!still()) return;
      await new Promise(go => setTimeout(go, 120));
    }
  }
  /** Weak devices do without the top layer (and hold their music at half the sample rate). */
  const stemsOf = (name: MusicScene, wave: number) => stemsFor(name, wave).filter(s => !(host.isLite() && s.file.endsWith("_peak")));

  /** One at a time, most urgent first. The blackout is only fetched when one is near. */
  async function preload() {
    for (const file of ["menu", "cue_intro", ...stemsOf("combat", 1).map(s => s.file), "sting_wave", "sting_clear", "sting_fail"]) await load(file);
  }
  let blackoutNear = "";
  /** `cue` is the score of that blackout's opening: each has its own. */
  async function preloadBlackout(near: boolean, cue = "cue_blackout") {
    if ((near ? cue : "") === blackoutNear) return;
    blackoutNear = near ? cue : "";
    if (!near) return;
    for (const file of [cue, ...stemsOf("dark", 10).map(s => s.file), "sting_grid"]) await load(file);
  }

  function bedNode(ctx: AudioContext): GainNode | null {
    const out = host.output();
    if (!bed && out) { bed = ctx.createGain(); bed.connect(out); }
    return bed;
  }
  function opened(stem: Stem) {
    if (stem.to <= stem.from) return stem.volume;
    const k = Math.max(0, Math.min(1, (intensity - stem.from) / (stem.to - stem.from)));
    const rest = stem.rest ?? 0;
    return rest + (stem.volume - rest) * k * k * (3 - 2 * k);
  }

  /** Every frame. `wave` picks the chapter; it only matters in combat. */
  function setScene(next: MusicScene, wave = 1) {
    const stems = stemsOf(next, wave), key = stems.map(s => s.file).join();
    if (key === wanted) return;
    wanted = key;
    const ctx = host.context();
    if (!ctx) return;
    const newChapter = next === "combat" && scene === "combat" && playing.length > 0;
    scene = next;
    // Another chapter: the old one plays on until the new one is here and a phrase ends.
    if (!newChapter) stopScene(ctx.currentTime, .5, true);
    if (stems.length) inTurn(stems.map(s => s.file), () => wanted === key).then(() => {
      if (wanted !== key) return;
      const soon = ctx.currentTime + .1;
      const phrase = playing.length ? playing[0].source.buffer!.duration / PHRASES : 0;
      catchUp(ctx.currentTime);
      const at = phrase ? startedAt + Math.ceil((soon - startedAt) / phrase) * phrase : soon;
      const crossing = playing.length > 0;
      stopScene(at, .3);
      startScene(ctx, stems, at, crossing ? .06 : .8);
      forget(new Set(stems.map(s => s.file)));
    });
  }
  function stopScene(at: number, glide: number, everything = false) {
    for (const p of everything ? [...leaving, ...playing] : playing) {
      p.gain.gain.cancelScheduledValues(at);
      p.gain.gain.setTargetAtTime(0, at, glide);
      p.source.stop(at + glide * 6);
      p.source.onended = () => p.gain.disconnect();
    }
    leaving = everything ? [] : playing;
    playing = [];
  }
  /** Drop decoded chapters that are over: each is ~70 MB. The blackout stays once it is near. */
  function forget(current: Set<string>) {
    for (const file of [...ready.keys()]) {
      if (current.has(file) || !/^(w\d|dark|menu)/.test(file) || (blackoutNear && stemsFor("dark", 10).some(s => s.file === file))) continue;
      ready.delete(file); files.delete(file);
    }
  }
  function startScene(ctx: AudioContext, stems: Stem[], at: number, glide: number) {
    const out = bedNode(ctx);
    if (!out) return;
    startedAt = at;
    for (const stem of stems) {
      const buffer = ready.get(stem.file);
      if (!buffer) continue;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer; source.loop = true;
      source.playbackRate.value = rate;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(opened(stem), at, glide);
      source.connect(gain).connect(out);
      source.start(at);
      playing.push({ source, gain, stem });
    }
  }

  /** Every loop bends together, so they stay in step. */
  function setRate(next: number, glide: number) {
    const ctx = host.context();
    if (!ctx || next === rate) return;
    const now = ctx.currentTime;
    catchUp(now);
    rateFrom = rateFrom + (rate - rateFrom) * (1 - Math.exp(-(now - rateAt) / rateGlide));
    rate = next; rateAt = now; rateGlide = glide;
    for (const p of [...leaving, ...playing]) p.source.playbackRate.setTargetAtTime(rate, now, glide);
    counted = 0;
  }
  /** Music time lost while slowed moves `startedAt`, or the next chapter would enter off the bar. */
  let counted = 0;
  function catchUp(now: number) {
    const t = Math.max(0, now - rateAt);
    const lost = (1 - rate) * t - (rateFrom - rate) * rateGlide * (1 - Math.exp(-t / rateGlide));
    startedAt += lost - counted;
    counted = lost;
  }

  function shoot(name: string, offset: number, fadeIn: number): Shot | null {
    const ctx = host.context(), out = host.output(), buffer = ready.get(name);
    if (!ctx || !out || !buffer || offset >= buffer.duration) return null;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = fadeIn ? 0 : 1;
    if (fadeIn) gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeIn);
    source.connect(gain).connect(out);
    source.start(0, Math.max(0, offset));
    source.onended = () => gain.disconnect();
    return { name, source, gain, startedAt: ctx.currentTime - offset, endsAt: ctx.currentTime + buffer.duration - offset };
  }
  function release(shot: Shot, fade: number) {
    const ctx = host.context();
    if (!ctx) return;
    shot.gain.gain.cancelScheduledValues(ctx.currentTime);
    shot.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    try { shot.source.stop(ctx.currentTime + fade + .05); } catch { /* already ended */ }
  }

  /** `from` enters the file late, to land its impact on a known moment. */
  function stinger(name: Stinger, options: { from?: number } = {}) {
    const ctx = host.context();
    if (!ctx || ctx.state !== "running" || cueWanted) return;
    load(name); // normally there already
    // The grid coming back outranks the wave fanfares that follow within seconds of it.
    if (sting && sting.name === "sting_grid" && name !== "sting_fail" && sting.endsAt - ctx.currentTime > 2) return;
    const shot = shoot(name, options.from ?? 0, .02);
    if (!shot) return;
    if (sting) release(sting, .4);
    sting = shot;
  }

  /** Every frame of a cutscene: starts its cue, and re-seats it if the picture ran slow. */
  function syncCue(name: string, t: number) {
    const ctx = host.context();
    cueWanted = true;
    if (!ctx || ctx.state !== "running") return;
    load(name);
    if (sting) { release(sting, .3); sting = null; }
    const now = ctx.currentTime;
    if (cue && cue.name === name) {
      const drift = now - cue.startedAt - t;
      if (Math.abs(drift) < .12 || now - cue.corrected < .6) return;
    }
    const shot = shoot(name, t, cue ? .05 : 0);
    if (!shot) return;
    if (cue) release(cue, .08);
    cue = { ...shot, corrected: now };
  }
  /** The cutscene is over. Skipped: fade the cue now. Otherwise its last chord rings out. */
  function releaseCue(skipped: boolean) {
    cueWanted = false;
    if (cue && skipped) release(cue, .35);
    cue = null;
  }

  /** Per frame. Rises quickly, falls slowly: a lull is not the end of the fight. */
  function update(target: number) {
    const ctx = host.context();
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime, dt = Math.min(.5, now - lastUpdate);
    if (dt < .1) return; // ten times a second is plenty
    lastUpdate = now;
    intensity += (Math.max(0, Math.min(1, target)) - intensity) * (1 - Math.exp(-dt / (target > intensity ? 1.4 : 7)));
    if (now > startedAt + .3) for (const p of playing) p.gain.gain.setTargetAtTime(opened(p.stem), now, .6);
    if (sting && now > sting.endsAt - 1.5) sting = null;
    const bedLevel = cueWanted ? 0 : sting ? .32 : 1;
    bedNode(ctx)?.gain.setTargetAtTime(bedLevel, now, cueWanted ? .12 : sting ? .15 : 1);
  }

  /** The mixer was replaced under us: forget what was playing, and the next setScene starts it again. */
  function reset() {
    for (const p of [...leaving, ...playing]) try { p.source.stop(); } catch { /* its context is gone */ }
    for (const shot of [sting, cue]) try { shot?.source.stop(); } catch { /* same */ }
    playing = []; leaving = [];
    bed = sting = cue = null;
    wanted = ""; scene = "off";
    startedAt = lastUpdate = rateAt = counted = 0;
    rateFrom = rate;
  }

  return {
    reset, preload, preloadBlackout, setRate, setScene, update, stinger, syncCue, releaseCue,
    stats: () => ({ scene, intensity: +intensity.toFixed(2), stems: playing.map(p => `${p.stem.file} ${p.gain.gain.value.toFixed(2)}`), sting: sting?.name ?? null, cue: cue?.name ?? null, loaded: [...ready.keys()] }),
  };
}
