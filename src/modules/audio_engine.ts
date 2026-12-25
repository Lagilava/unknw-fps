// UNKNW audio engine: one Web Audio graph for every sound in the game.
//
//   voice ─► bus (weapons / voices / world / cinema / music / ui) ─► duck ─► muffle ─► glue
//     └────► room send ─► hall or street convolver ─────────────────────────►┘      ─► limiter ─► master
//
// * Positional sounds go through an HRTF panner, so left / right / behind follow the CAMERA.
//   Distance also darkens them, walls muffle them (`occlusion`), and they feed the room more.
// * Loud things push quieter things down for a moment (`duck`), as in a film mix.
// * Voices are capped; when full, the least important one is faded out, never cut.
// * Every method is safe before the files arrive or without Web Audio: it just stays silent.
//
// The interface bus skips ducking and muffling. Files are described in sound_bank.ts.

import { SOUND_BANK, ROOM_URLS, type SoundBus } from "./sound_bank";
import { createMusicDirector, type MusicDirector } from "./music_director";

export type VolumeCategory = "weapons" | "voices" | "world" | "music";
export interface Point { x: number; y: number; z: number }

export interface PlayOptions {
  volume?: number;
  rate?: number;
  pan?: number;
  delay?: number;
  /** World position. Without it the sound is in the player's head. */
  at?: Point;
  bus?: SoundBus;
  /** Random pitch spread, as a fraction. */
  jitter?: number;
  loop?: boolean;
  /** 0..1: who survives when the voice cap is reached. */
  priority?: number;
  /** Seconds before the same sound may start again. */
  gap?: number;
  /** Metres at which a positional sound is at full level. */
  near?: number;
  /** An enemy or its attack: falls off gently and stays clear, so it is heard across the map. */
  carry?: boolean;
  /** The player is looking straight at it: skip the wall test, which a point ON a wall can fail. */
  inSight?: boolean;
  /** Room reverb amount. Defaults: positional sounds some, others none. */
  room?: number;
}

export interface Voice {
  readonly name: string;
  readonly ended: boolean;
  stop(fade?: number): void;
  setVolume(volume: number, glide?: number): void;
  setRate(rate: number, glide?: number): void;
  move(at: Point): void;
}

interface LiveVoice extends Voice { priority: number; startedAt: number; bus: SoundBus }

const BUSES: SoundBus[] = ["weapons", "voices", "world", "cinema", "ui", "music"];
const HEARING_RANGE = 90;
const CARRY_RANGE = 170; // the building end to end

export function createAudioEngine() {
  let ctx: AudioContext | null = null;
  let graph: ReturnType<typeof buildGraph> | null = null;
  let lite = false;
  let masterVolume = 1;
  const volumes: Record<VolumeCategory, number> = { weapons: 1, voices: 1, world: 1, music: .65 };
  const buffers = new Map<string, Array<AudioBuffer | null>>(); // by take; null = not loaded
  const missing: string[] = [];
  const lastTake = new Map<string, number>();
  const lastStart = new Map<string, number>();
  const live = new Set<LiveVoice>();
  const listener: Point = { x: 0, y: 0, z: 0 };
  let occlusion: ((at: Point) => number) | null = null;
  // Slow time: sounds that belong to the arena play at this speed, pitch and all. Yours do not.
  let tempo = 1;
  const slowed = new Set<() => void>(); // the arena's live voices, each re-reading `tempo`
  let loading: Promise<void> | null = null;

  function context(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor({ latencyHint: "interactive" });
    graph = buildGraph(ctx!);
    setMono(mono);
    applyVolumes();
    // Browsers hold audio until a gesture, and phones suspend it again in the background.
    const wake = () => { if (ctx!.state === "suspended") ctx!.resume().catch(() => {}); };
    for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, wake, { passive: true, capture: true });
    return ctx;
  }

  function buildGraph(ac: AudioContext) {
    const gain = (value: number, to?: AudioNode) => { const g = ac.createGain(); g.gain.value = value; if (to) g.connect(to); return g; };
    const master = gain(masterVolume, ac.destination);
    // DynamicsCompressor adds make-up gain by itself; the trims after each stage take it back out.
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = .001; limiter.release.value = .09;
    limiter.connect(gain(.82, master));
    const glue = ac.createDynamicsCompressor();
    glue.threshold.value = -16; glue.knee.value = 12; glue.ratio.value = 2.2;
    glue.attack.value = .012; glue.release.value = .22;
    glue.connect(gain(.62, limiter));
    const muffle = ac.createBiquadFilter();
    muffle.type = "lowpass"; muffle.frequency.value = 20000; muffle.Q.value = .5;
    muffle.connect(glue);

    const bus = {} as Record<SoundBus, GainNode>;
    const duck = {} as Record<SoundBus, GainNode>;
    for (const name of BUSES) {
      duck[name] = gain(1, name === "ui" ? glue : muffle);
      bus[name] = gain(1, duck[name]);
    }

    // The room: one send, crossfaded between the concrete shell and the open street.
    const send = gain(1);
    const room = { hall: gain(0, muffle), street: gain(0, muffle) };
    const convolvers = {} as Record<"hall" | "street", ConvolverNode>;
    for (const kind of ["hall", "street"] as const) {
      convolvers[kind] = ac.createConvolver();
      convolvers[kind].connect(room[kind]);
    }
    return { master, muffle, bus, duck, send, room, convolvers };
  }

  function busVolume(name: SoundBus) {
    return name === "cinema" || name === "ui" ? 1 : volumes[name];
  }
  let mono = false;
  /** Accessibility: the same mix in both ears. */
  function setMono(on: boolean) {
    mono = on;
    if (!graph) return;
    graph.master.channelCount = on ? 1 : 2;
    graph.master.channelCountMode = on ? "explicit" : "max";
  }
  function applyVolumes() {
    if (!ctx || !graph) return;
    graph.master.gain.setTargetAtTime(masterVolume, ctx.currentTime, .03);
    for (const name of BUSES) graph.bus[name].gain.setTargetAtTime(busVolume(name), ctx.currentTime, .03);
  }

  async function fetchBuffer(url: string, rate?: number): Promise<AudioBuffer | null> {
    const ac = context();
    if (!ac) return null;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      const decoder = rate ? new OfflineAudioContext(2, 1, rate) : ac;
      return await decoder.decodeAudioData(await response.arrayBuffer());
    } catch {
      missing.push(url);
      return null;
    }
  }

  /** Load the whole bank, a few files at a time so it never competes with the world loading. */
  function load(options: { lite?: boolean } = {}): Promise<void> {
    if (loading) return loading;
    lite = !!options.lite;
    const queue: Array<() => Promise<void>> = [];
    for (const [name, def] of SOUND_BANK) {
      const takes: Array<AudioBuffer | null> = def.urls.map(() => null);
      def.urls.forEach((url, i) => {
        queue.push(async () => {
          takes[i] = await fetchBuffer(url);
          if (takes[i]) buffers.set(name, takes);
        });
      });
    }
    if (!lite) {
      for (const kind of ["hall", "street"] as const) {
        queue.push(async () => {
          const impulse = await fetchBuffer(ROOM_URLS[kind]);
          if (!impulse || !graph) return;
          graph.convolvers[kind].buffer = impulse;
          graph.send.connect(graph.convolvers[kind]);
        });
      }
    }
    const worker = async () => { for (let job = queue.shift(); job; job = queue.shift()) await job(); };
    loading = Promise.all(Array.from({ length: 6 }, worker)).then(() => {
      if (missing.length) console.warn(`Audio: ${missing.length} sound files could not be loaded`, missing.slice(0, 5));
    });
    return loading;
  }

  function pickTake(name: string): AudioBuffer | null {
    const takes = buffers.get(name);
    if (!takes?.length) return null;
    // Random, but never the same take twice in a row.
    const first = Math.floor(Math.random() * takes.length);
    let take = -1;
    for (let k = 0; k < takes.length; k++) {
      const i = (first + k) % takes.length;
      if (!takes[i]) continue;
      take = i;
      if (i !== lastTake.get(name)) break;
    }
    if (take < 0) return null;
    lastTake.set(name, take);
    return takes[take];
  }

  function makeRoomFor(priority: number): boolean {
    if (live.size < (lite ? 30 : 64)) return true;
    let weakest: LiveVoice | null = null;
    for (const v of live) {
      if (!weakest || v.priority < weakest.priority || (v.priority === weakest.priority && v.startedAt < weakest.startedAt)) weakest = v;
    }
    if (!weakest || weakest.priority > priority) return false;
    weakest.stop(.04);
    return true;
  }

  /** Air absorption and walls: how bright a sound still is when it reaches the listener. */
  function brightness(at: Point, carry = false, inSight = false) {
    const distance = Math.hypot(at.x - listener.x, at.y - listener.y, at.z - listener.z);
    const blocked = occlusion && !inSight ? occlusion(at) : 0;
    return { distance, blocked, cutoff: carry
      ? Math.max(1500, 18000 * Math.exp(-distance / 60) * (1 - .7 * blocked))
      : Math.max(500, 18000 * Math.exp(-distance / 32) * (1 - .82 * blocked)) };
  }

  function play(name: string, options: PlayOptions = {}): Voice | null {
    const def = SOUND_BANK.get(name);
    if (!ctx || !graph || !def || ctx.state === "closed") return null;
    // Until the first gesture nothing is audible; queued one-shots would all fire at once.
    if (ctx.state !== "running" && !options.loop) return null;
    const now = ctx.currentTime;
    if (options.gap && now - (lastStart.get(name) ?? -1e9) < options.gap) return null;
    const { at, volume = 1, priority = .5, delay = 0, loop = false, carry = false } = options;
    const heard = at ? brightness(at, carry, options.inSight) : null;
    if (heard && !loop && heard.distance > (carry ? CARRY_RANGE : HEARING_RANGE)) return null;
    const buffer = pickTake(name);
    if (!buffer || !makeRoomFor(priority)) return null;
    lastStart.set(name, now);

    const jitter = options.jitter ?? (loop ? 0 : .025);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = (options.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter) * (ofTheArena(options, options.bus ?? def.bus) ? tempo : 1);
    const level = ctx.createGain();
    level.gain.value = volume * (jitter ? .94 + Math.random() * .12 : 1);
    source.connect(level);
    return connectVoice(name, source, level, options, options.bus ?? def.bus, heard, now + delay);
  }

  /** Anything with a place in the world, and the ambience beds. The rest is in the player's hands or head. */
  const ofTheArena = (options: PlayOptions, bus: SoundBus) => bus !== "ui" && (!!options.at || (!!options.loop && bus === "world"));

  /** The arena's speed as heard, 1 = normal; `glide` seconds to get there, like a tape machine. */
  function setTime(rate: number, glide = .12) {
    tempo = rate;
    tempoGlide = glide;
    for (const follow of slowed) follow();
    music.setRate(rate, glide);
  }
  let tempoGlide = .12;

  /** Route any source through the same chain the bank uses (the car alarm is an oscillator). */
  function playSource(name: string, source: AudioScheduledSourceNode, options: PlayOptions & { duration: number }): Voice | null {
    if (!ctx || !graph || !makeRoomFor(options.priority ?? .5)) return null;
    const level = ctx.createGain();
    level.gain.value = options.volume ?? 1;
    source.connect(level);
    const voice = connectVoice(name, source, level, options, options.bus ?? "world", options.at ? brightness(options.at, options.carry) : null, ctx.currentTime);
    source.stop(ctx.currentTime + options.duration);
    return voice;
  }

  function connectVoice(name: string, source: AudioScheduledSourceNode, level: GainNode, options: PlayOptions, bus: SoundBus,
    heard: ReturnType<typeof brightness> | null, start: number): Voice {
    const ac = ctx!, g = graph!;
    let out: AudioNode = level;
    let panner: PannerNode | null = null;
    let air: BiquadFilterNode | null = null;
    if (options.at && heard) {
      air = ac.createBiquadFilter();
      air.type = "lowpass"; air.frequency.value = heard.cutoff; air.Q.value = .4;
      panner = ac.createPanner();
      panner.panningModel = lite || heard.distance > 45 ? "equalpower" : "HRTF";
      panner.distanceModel = "inverse";
      panner.refDistance = options.near ?? 4;
      panner.rolloffFactor = options.carry ? .7 : 1.1;
      panner.maxDistance = 250;
      panner.positionX.value = options.at.x; panner.positionY.value = options.at.y; panner.positionZ.value = options.at.z;
      level.connect(air).connect(panner);
      out = panner;
    } else if (options.pan) {
      const stereo = ac.createStereoPanner();
      stereo.pan.value = Math.max(-1, Math.min(1, options.pan));
      level.connect(stereo);
      out = stereo;
    }
    out.connect(g.bus[bus]);
    // Farther sounds arrive mostly as room.
    const wet = options.room ?? (heard ? Math.min(.8, .22 + heard.distance / 60) : 0);
    let send: GainNode | null = null;
    if (wet > 0 && !lite) {
      send = ac.createGain();
      send.gain.value = wet * busVolume(bus);
      out.connect(send).connect(g.send);
    }

    let ended = false;
    const speed = "playbackRate" in source ? (source as AudioBufferSourceNode).playbackRate : null;
    const arena = !!speed && ofTheArena(options, bus);
    let ownRate = speed ? speed.value / (arena ? tempo : 1) : 1;
    const follow = () => speed!.setTargetAtTime(ownRate * tempo, ac.currentTime, tempoGlide);
    if (arena) slowed.add(follow);
    const voice: LiveVoice = {
      name, bus, priority: options.priority ?? .5, startedAt: ac.currentTime,
      get ended() { return ended; },
      stop(fade = .06) {
        if (ended) return;
        const t = ac.currentTime;
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(0, t, Math.max(.002, fade / 3));
        try { source.stop(t + fade + .02); } catch { /* already stopped */ }
        live.delete(voice);
        slowed.delete(follow);
      },
      setVolume(volume, glide = .05) { if (!ended) level.gain.setTargetAtTime(volume, ac.currentTime, glide); },
      setRate(rate, glide = .05) {
        if (ended || !speed) return;
        ownRate = rate;
        speed.setTargetAtTime(rate * (arena ? tempo : 1), ac.currentTime, glide);
      },
      move(at) {
        if (ended || !panner || !air) return;
        const t = ac.currentTime;
        panner.positionX.setTargetAtTime(at.x, t, .03);
        panner.positionY.setTargetAtTime(at.y, t, .03);
        panner.positionZ.setTargetAtTime(at.z, t, .03);
        air.frequency.setTargetAtTime(brightness(at, options.carry, options.inSight).cutoff, t, .12);
      },
    };
    source.onended = () => {
      ended = true;
      live.delete(voice);
      slowed.delete(follow);
      source.disconnect(); level.disconnect(); air?.disconnect(); panner?.disconnect(); send?.disconnect();
      if (out !== level && out !== panner) out.disconnect();
    };
    live.add(voice);
    source.start(start);
    return voice;
  }

  /** Several sounds on a timeline, as one thing that can be called off (reloads). */
  function sequence(steps: Array<[name: string, delay: number, options?: PlayOptions]>): { stop(): void } {
    const voices = steps.map(([name, delay, options]) => play(name, { ...options, delay }));
    return { stop() { for (const v of voices) v?.stop(.05); } };
  }

  /** Hold `buses` down by `amount` (0..1), then let them come back. Never stacks. */
  function duck(buses: SoundBus[], amount: number, hold = .05, release = .25) {
    if (!ctx || !graph) return;
    const t = ctx.currentTime;
    for (const name of buses) {
      const p = graph.duck[name].gain;
      const target = Math.min(p.value, 1 - amount);
      p.cancelScheduledValues(t);
      p.setTargetAtTime(target, t, .008);
      p.setTargetAtTime(1, t + .02 + hold, release);
    }
  }

  // Hearing damage and dying both close the same filter; the stronger one wins.
  let concussedUntil = 0, vitality = 1;
  function applyMuffle(glide: number) {
    if (!ctx || !graph) return;
    const concussed = ctx.currentTime < concussedUntil;
    const cutoff = concussed ? 700 : vitality >= 1 ? 20000 : 2200 + 17800 * vitality * vitality;
    graph.muffle.frequency.setTargetAtTime(cutoff, ctx.currentTime, glide);
  }
  /** A blast close to the ears: the world goes under water and rings. */
  function concuss(strength: number) {
    if (!ctx || strength <= .05) return;
    concussedUntil = ctx.currentTime + .4 + strength * 1.6;
    applyMuffle(.015);
    play("cine_tinnitus", { volume: .3 * strength, bus: "ui", jitter: 0, gap: 2 });
  }

  /** Per frame. `indoors` 0..1 crossfades the rooms; `health` 0..1 dulls the world near death. */
  function update(state: { position: Point; forward: Point; indoors: number; health: number }) {
    if (!ctx || !graph || ctx.state !== "running") return;
    const t = ctx.currentTime, l = ctx.listener;
    Object.assign(listener, state.position);
    if (l.positionX) {
      l.positionX.setTargetAtTime(state.position.x, t, .02);
      l.positionY.setTargetAtTime(state.position.y, t, .02);
      l.positionZ.setTargetAtTime(state.position.z, t, .02);
      l.forwardX.setTargetAtTime(state.forward.x, t, .02);
      l.forwardY.setTargetAtTime(0, t, .02);
      l.forwardZ.setTargetAtTime(state.forward.z, t, .02);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { // Firefox
      (l as any).setPosition(state.position.x, state.position.y, state.position.z);
      (l as any).setOrientation(state.forward.x, 0, state.forward.z, 0, 1, 0);
    }
    graph.room.hall.gain.setTargetAtTime(.55 * state.indoors, t, .3);
    graph.room.street.gain.setTargetAtTime(.4 * (1 - state.indoors), t, .3);
    vitality = Math.min(1, state.health / .35);
    applyMuffle(ctx.currentTime < concussedUntil ? .02 : .35);
  }

  /** Fade out everything playing on one bus. New sounds on it are unaffected. */
  function fadeBus(bus: SoundBus, seconds = .3) {
    for (const v of [...live]) if (v.bus === bus) v.stop(seconds);
  }

  const music: MusicDirector = createMusicDirector({
    context,
    output: () => graph?.bus.music ?? null,
    fetchBuffer,
    isLite: () => lite,
  });

  return {
    load, play, playSource, sequence, duck, concuss, setTime, update, fadeBus, music,
    get context() { return context(); },
    get running() { return ctx?.state === "running"; },
    has: (name: string) => !!buffers.get(name)?.length,
    /** Which take `play` used last, so a subtitle can match the spoken line. */
    lastTakeOf: (name: string) => lastTake.get(name) ?? 0,
    setOcclusion(fn: (at: Point) => number) { occlusion = fn; },
    setMono,
    setMasterVolume(v: number) { masterVolume = Math.max(0, Math.min(1, v)); applyVolumes(); },
    setCategoryVolume(category: VolumeCategory, v: number) { volumes[category] = Math.max(0, Math.min(1, v)); applyVolumes(); },
    stats: () => ({
      state: ctx?.state ?? "off", loaded: buffers.size, total: SOUND_BANK.size, missing: [...missing],
      voices: [...live].map(v => v.name), muffleHz: Math.round(graph?.muffle.frequency.value ?? 0), music: music.stats(),
    }),
  };
}

export const audio = createAudioEngine();
