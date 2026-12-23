// UNKNW: the reactive score. Orchestra and synths, composed and rendered by
// scripts/audio/build-score.py; this module only decides what is heard when.
//
// * A SCENE is a set of loops that start on the same sample and stay in step. Intensity
//   (0..1, from the fight) opens and closes them, so the music builds without ever restarting.
// * A STINGER is a one-shot (wave start, wave clear…). The scene dips under it.
// * A CUE is a cutscene's score. It follows the picture's clock and silences the scene.

import { MUSIC_URL } from "./sound_bank";

export type MusicScene = "off" | "menu" | "combat" | "dark";
export type Stinger = "sting_wave" | "sting_clear" | "sting_fail" | "sting_grid";

/** Each loop is silent below `from` and fully open at `to` (intensity). */
interface Stem { file: string; volume: number; from: number; to: number }
const SCENES: Record<Exclude<MusicScene, "off">, Stem[]> = {
  menu: [{ file: "menu", volume: .9, from: 0, to: 0 }],
  combat: [
    { file: "combat_base", volume: .8, from: 0, to: 0 },
    { file: "combat_pulse", volume: .75, from: .12, to: .35 },
    { file: "combat_drums", volume: .8, from: .32, to: .6 },
    { file: "combat_brass", volume: .8, from: .66, to: .88 },
  ],
  dark: [
    { file: "dark_base", volume: .95, from: 0, to: 0 },
    { file: "dark_drive", volume: .85, from: .2, to: .5 },
  ],
};
/** Weak devices keep the base and one driving layer. */
const LITE_SKIPS = new Set(["combat_pulse", "combat_brass"]);

interface Host {
  context(): AudioContext | null;
  output(): AudioNode | null;
  fetchBuffer(url: string): Promise<AudioBuffer | null>;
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
  let playing: Playing[] = [];
  let intensity = 0, lastUpdate = 0;
  let sting: Shot | null = null;
  let cue: (Shot & { corrected: number }) | null = null;
  let cueWanted = false;

  function load(file: string) {
    let pending = files.get(file);
    if (!pending) {
      pending = host.fetchBuffer(`${MUSIC_URL}${file}.ogg`).then(buffer => { if (buffer) ready.set(file, buffer); return buffer; });
      files.set(file, pending);
    }
    return pending;
  }
  const stemsOf = (name: MusicScene) => name === "off" ? [] : SCENES[name].filter(s => !(host.isLite() && LITE_SKIPS.has(s.file)));

  /** One at a time, most urgent first. The blackout is only fetched when one is near. */
  async function preload() {
    for (const file of ["menu", "cue_intro", ...stemsOf("combat").map(s => s.file), "sting_wave", "sting_clear", "sting_fail"]) await load(file);
  }
  async function preloadBlackout() {
    for (const file of ["cue_blackout", ...stemsOf("dark").map(s => s.file), "sting_grid"]) await load(file);
  }

  function bedNode(ctx: AudioContext): GainNode | null {
    const out = host.output();
    if (!bed && out) { bed = ctx.createGain(); bed.connect(out); }
    return bed;
  }
  function opened(stem: Stem) {
    if (stem.to <= stem.from) return stem.volume;
    const k = Math.max(0, Math.min(1, (intensity - stem.from) / (stem.to - stem.from)));
    return stem.volume * k * k * (3 - 2 * k);
  }

  function setScene(next: MusicScene) {
    if (next === scene) return;
    scene = next;
    const ctx = host.context();
    if (!ctx) return;
    for (const p of playing) {
      p.gain.gain.cancelScheduledValues(ctx.currentTime);
      p.gain.gain.setTargetAtTime(0, ctx.currentTime, .5);
      p.source.stop(ctx.currentTime + 3);
      p.source.onended = () => p.gain.disconnect();
    }
    playing = [];
    if (next !== "off") Promise.all(stemsOf(next).map(s => load(s.file))).then(() => { if (scene === next && !playing.length) startScene(ctx); });
  }
  function startScene(ctx: AudioContext) {
    const out = bedNode(ctx);
    if (!out) return;
    const at = ctx.currentTime + .1;
    for (const stem of stemsOf(scene)) {
      const buffer = ready.get(stem.file);
      if (!buffer) continue;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer; source.loop = true;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(opened(stem), at, .8);
      source.connect(gain).connect(out);
      source.start(at);
      playing.push({ source, gain, stem });
    }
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
    for (const p of playing) p.gain.gain.setTargetAtTime(opened(p.stem), now, .6);
    if (sting && now > sting.endsAt - 1.5) sting = null;
    const bedLevel = cueWanted ? 0 : sting ? .32 : 1;
    bedNode(ctx)?.gain.setTargetAtTime(bedLevel, now, cueWanted ? .12 : sting ? .15 : 1);
  }

  return {
    preload, preloadBlackout, setScene, update, stinger, syncCue, releaseCue,
    stats: () => ({ scene, intensity: +intensity.toFixed(2), stems: playing.map(p => `${p.stem.file} ${p.gain.gain.value.toFixed(2)}`), sting: sting?.name ?? null, cue: cue?.name ?? null, loaded: [...ready.keys()] }),
  };
}
