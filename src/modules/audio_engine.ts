// UNKNW audio engine: one Web Audio graph for every sound in the game.
//
//   dry: source -> spatial path -> category EQ -> mix compressor -> peak protection -> master
//   wet: source -> category send -> hall/street -> filtered return -> same mix
//
// * Positional sounds go through an HRTF panner, so left / right / behind follow the CAMERA.
//   Distance also darkens them, walls muffle them (`occlusion`), and they feed the room more.
// * Loud things push quieter things down for a moment (`duck`), as in a film mix.
// * Voices are capped; when full, the least important one is faded out, never cut. The crowd has its
//   own, smaller cap, so no number of enemies can take the player's own sounds away.
// * Nothing is synthesised while you play: every sound is a finished file, and what runs here is only
//   placing and mixing it. That must stay cheaper than real time or the browser goes silent, so
//   `keepAlive` watches the audio clock, thins the crowd when it lags, and rebuilds a dead mixer.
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

interface LiveVoice extends Voice { priority: number; startedAt: number; bus: SoundBus; placed: boolean; hrtf: boolean; loop: boolean; refresh(t: number): void; rank(): number; kill(): void }

const BUSES: SoundBus[] = ["weapons", "voices", "world", "cinema", "ui", "music"];
const HEARING_RANGE = 90;
const CARRY_RANGE = 170; // the building end to end
/** What may sound at once, by how far the browser is falling behind (0 = keeping up). `placed` are sounds in the
 *  world, `hrtf` the ones that get true 3D: the dearest thing in the graph, and past a dozen nobody can tell. */
const BUDGET = [{ all: 48, placed: 30, hrtf: 12 }, { all: 34, placed: 20, hrtf: 6 }, { all: 24, placed: 12, hrtf: 0 }];
const LITE_VOICES = 30;
/** Copies of one sound in the world at once; more is only louder. */
const SAME_SOUND = 5;

export function createAudioEngine() {
  let ctx: AudioContext | null = null;
  let graph: ReturnType<typeof buildGraph> | null = null;
  let activity = 0, lastEvent = 0, mixPressure = 0;
  let spatialSerial = 0;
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
  const impulses: Partial<Record<"hall" | "street", AudioBuffer>> = {};

  let listening = false;
  function connectRooms() {
    if (!graph) return;
    for (const kind of ["hall", "street"] as const) {
      const impulse = impulses[kind];
      if (!impulse || graph.convolvers[kind].buffer) continue;
      graph.convolvers[kind].buffer = impulse;
      graph.send.connect(graph.convolvers[kind]);
    }
  }

  function context(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor({ latencyHint: "interactive" });
    graph = buildGraph(ctx!);
    connectRooms();
    setMono(mono);
    applyVolumes();
    if (!listening) {
      listening = true;
      // Browsers hold audio until a gesture, and phones suspend it again in the background.
      const wake = () => { if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {}); };
      for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, wake, { passive: true, capture: true });
    }
    return ctx;
  }

  function buildGraph(ac: AudioContext) {
    const gain = (value: number, to?: AudioNode) => {
      const node = ac.createGain();
      node.gain.value = value;
      if (to) node.connect(to);
      return node;
    };
    const filter = (type: BiquadFilterType, hz: number, db = 0, q = .707) => {
      const f = ac.createBiquadFilter();
      f.type = type;
      f.frequency.value = Math.min(hz, ac.sampleRate * .46);
      f.gain.value = db;
      // Web Audio uses dB for high/low-pass Q, linear Q for peaking filters.
      f.Q.value = type === "peaking" ? q : 20 * Math.log10(q);
      return f;
    };
    const compressor = (threshold: number, knee: number, ratio: number, attack: number, release: number) => {
      const c = ac.createDynamicsCompressor();
      c.threshold.value = threshold; c.knee.value = knee; c.ratio.value = ratio;
      c.attack.value = attack; c.release.value = release;
      return c;
    };
    const master = gain(masterVolume, ac.destination);
    const limiter = compressor(-4, 1, 20, .001, .095);
    const glue = compressor(-14, 10, 1.75, .018, .19);
    // Leave isolated transients alone. Catch overs that escape the compressor
    // during dense bursts with a smooth knee and a bounded output.
    const safety = ac.createWaveShaper();
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = 2 * i / (curve.length - 1) - 1;
      const excess = Math.abs(x) - .78;
      curve[i] = excess <= 0 ? x : Math.sign(x) * (.78 + .15 * Math.tanh(excess / .15));
    }
    safety.curve = curve;
    glue.connect(gain(.70)).connect(limiter).connect(gain(.81)).connect(safety).connect(master);
    const muffle = filter("lowpass", 20000);
    muffle.connect(glue);
    const probe = ac.createAnalyser(); // read by keepAlive
    probe.fftSize = 256;
    muffle.connect(probe);

    // Keep room wash out of the bass and soften reflected transients. The two
    // original impulse responses are shared by every emitter.
    const send = filter("highpass", 160);
    const roomTone = filter("lowpass", 7400);
    roomTone.connect(muffle);
    const room = { hall: gain(0, roomTone), street: gain(0, roomTone) };
    const convolvers = {} as Record<"hall" | "street", ConvolverNode>;
    for (const kind of ["hall", "street"] as const) {
      convolvers[kind] = ac.createConvolver();
      convolvers[kind].connect(room[kind]);
    }

    // Broad, small cuts leave space for movement and speech under sustained fire.
    // Only shared buses get EQ. No compressors or analysers per emitter.
    // Two fixed early paths off the existing room send. Vary energy instead
    // of moving delay taps, so turning near a wall cannot bend the pitch.
    function earlyPath(pan: number, seconds: number) {
      const delay = ac.createDelay(.04);
      delay.delayTime.value = seconds;
      const side = ac.createStereoPanner();
      side.pan.value = pan;
      const amount = gain(0, muffle);
      send.connect(delay).connect(side).connect(amount);
      return amount.gain;
    }
    const early = lite ? null : {
      left: earlyPath(-.74, .013), right: earlyPath(.74, .019),
    };
    // Keep the first shot intact, then leave room for nearby attack cues.
    const localFire = gain(1);
    const weaponBody = filter("peaking", 310, -1.8);
    const scorePresence = filter("peaking", 2200, -1.4);
    const background = gain(1);
    const backgroundTone = filter("highshelf", 1850, 0);
    background.connect(backgroundTone);
    const bus = {} as Record<SoundBus, GainNode>;
    const duck = {} as Record<SoundBus, GainNode>;
    const roomBus = {} as Record<SoundBus, GainNode>;
    const roomDuck = {} as Record<SoundBus, GainNode>;
    for (const name of BUSES) {
      duck[name] = gain(1);
      bus[name] = gain(1, duck[name]);
      roomDuck[name] = gain(1, send);
      roomBus[name] = gain(1, roomDuck[name]);
      const input = duck[name];
      switch (name) {
        case "weapons":
          input.connect(filter("highpass", 35)).connect(weaponBody)
            .connect(filter("highshelf", 5900, -1)).connect(muffle);
          break;
        case "voices":
          input.connect(filter("highpass", 55)).connect(filter("peaking", 1850, 1.3)).connect(muffle);
          break;
        case "world":
          input.connect(filter("highpass", 42)).connect(filter("peaking", 370, -1.3)).connect(muffle);
          break;
        case "music":
          input.connect(scorePresence).connect(muffle);
          break;
        case "ui": input.connect(glue); break;
        default: input.connect(muffle);
      }
    }
    // Announcer lines retain the UI's immunity to concussion,
    // without applying speech EQ to menu clicks, piano or ambience.
    const speech = filter("highpass", 78);
    speech.connect(filter("peaking", 2700, 1.6, .84)).connect(bus.ui);
    localFire.connect(bus.weapons);
    backgroundTone.connect(bus.world);
    return { probe, early, localFire, background, backgroundTone, weaponBody, scorePresence, master, limiter, glue, muffle, bus, duck, roomBus, roomDuck, send, room, convolvers, speech };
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
    for (const name of BUSES) {
      for (const node of [graph.bus[name], graph.roomBus[name]]) {
        node.gain.setTargetAtTime(busVolume(name), ctx.currentTime, .015);
      }
    }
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
      if (def.onDemand) continue;
      // Phones keep two versions of each enemy sound instead of up to five.
      const urls = lite && def.rate ? def.urls.slice(0, 2) : def.urls;
      const takes: Array<AudioBuffer | null> = urls.map(() => null);
      urls.forEach((url, i) => {
        queue.push(async () => {
          takes[i] = await fetchBuffer(url, def.rate);
          if (takes[i]) buffers.set(name, takes);
        });
      });
    }
    if (!lite) {
      for (const kind of ["hall", "street"] as const) {
        queue.push(async () => {
          const impulse = await fetchBuffer(ROOM_URLS[kind]);
          if (impulse) impulses[kind] = impulse;
          connectRooms();
        });
      }
    }
    const worker = async () => { for (let job = queue.shift(); job; job = queue.shift()) await job(); };
    loading = Promise.all(Array.from({ length: 6 }, worker)).then(() => {
      if (missing.length) console.warn(`Audio: ${missing.length} sound files could not be loaded`, missing.slice(0, 5));
    });
    return loading;
  }

  /** Gets a sound that is not loaded with the rest. Only the last few are kept: spoken lines are long and rarely come again. */
  async function fetchOne(name: string): Promise<number> {
    const def = SOUND_BANK.get(name);
    if (!def) return 0;
    if (!buffers.has(name)) {
      const buffer = await fetchBuffer(def.urls[0]);
      if (!buffer) return 0;
      buffers.set(name, [buffer]);
      if (def.onDemand && fetched.push(name) > 4) buffers.delete(fetched.shift()!);
    }
    return buffers.get(name)?.[0]?.duration ?? 0;
  }
  const fetched: string[] = [];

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

  function makeRoomFor(name: string, priority: number, placed: boolean, loop: boolean): boolean {
    const budget = BUDGET[strain];
    let weakest: LiveVoice | null = null, weakestPlaced: LiveVoice | null = null, weakestSame: LiveVoice | null = null;
    let crowd = 0, same = 0;
    const weaker = (v: LiveVoice, than: LiveVoice | null) => !than || v.rank() < than.rank() || (v.rank() === than.rank() && v.startedAt < than.startedAt);
    for (const v of live) {
      if (weaker(v, weakest)) weakest = v;
      if (!v.placed) continue;
      crowd++;
      if (weaker(v, weakestPlaced)) weakestPlaced = v;
      if (loop || v.loop || v.name !== name) continue;
      same++;
      if (weaker(v, weakestSame)) weakestSame = v;
    }
    const out = placed && same >= SAME_SOUND ? weakestSame
      : placed && !lite && crowd >= budget.placed ? weakestPlaced
      : live.size >= (lite ? Math.min(LITE_VOICES, budget.all) : budget.all) ? weakest : null;
    if (!out) return true;
    if (out.rank() > priority) return false;
    out.stop(.04);
    return true;
  }

  /** Air absorption and walls: how bright a sound still is when it reaches the listener. */
  function brightness(at: Point, carry = false, inSight = false) {
    const distance = Math.hypot(at.x - listener.x, at.y - listener.y, at.z - listener.z);
    const blocked = occlusion && !inSight ? Math.max(0, Math.min(1, occlusion(at))) : 0;
    return { distance, blocked, cutoff: carry
      ? Math.max(1500, 18000 * Math.exp(-distance / 60) * (1 - .7 * blocked))
      : Math.max(500, 18000 * Math.exp(-distance / 32) * (1 - .82 * blocked)) };
  }

  // Preserve the caller's priority while breaking crowded fights in favour of
  // nearby threats. Compare incoming and playing voices on the same scale.
  function rank(priority: number, distance: number, carry?: boolean) {
    return priority - Math.min(.22, Math.max(0, distance - 6) * (carry ? .0016 : .003));
  }

  function play(name: string, options: PlayOptions = {}): Voice | null {
    const def = SOUND_BANK.get(name);
    if (!ctx || !graph || !def || ctx.state === "closed") return null;
    // Until the first gesture nothing is audible; queued one-shots would all fire at once.
    if (ctx.state !== "running" && !options.loop) return null;
    const now = ctx.currentTime;
    if (options.gap && now - (lastStart.get(name) ?? -1e9) < options.gap) return null;
    const { at, volume = 1, priority = .5, delay = 0, loop = false, carry = false } = options;
    // Web Audio throws on a number that is not one, and that would take the rest of the frame's sounds with it.
    if (!Number.isFinite(volume + delay + (options.rate ?? 1) + (at ? at.x + at.y + at.z : 0))) return null;
    const heard = at ? brightness(at, carry, options.inSight) : null;
    if (heard && !loop && heard.distance > (carry ? CARRY_RANGE : HEARING_RANGE)) return null;
    const buffer = pickTake(name);
    if (!buffer || !makeRoomFor(name, rank(priority, heard?.distance ?? 0, carry), !!at, loop)) return null;
    lastStart.set(name, now);

    const jitter = options.jitter ?? (loop ? 0 : .025);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = (options.rate ?? 1) * (1 + (Math.random() * 2 - 1) * jitter) * (ofTheArena(options, options.bus ?? def.bus) ? tempo : 1);
    const level = ctx.createGain();
    level.gain.value = volume * (jitter ? .94 + Math.random() * .12 : 1);
    source.connect(level);
    const bus = options.bus ?? def.bus;
    // Explicit timelines (including impactDelay), local controls and threat
    // warnings take precedence over propagation. Keep gun bodies and tails aligned.
    const distant = heard && !loop && options.delay == null && !options.inSight &&
      (/^(gun_|far_|site_|city_|thunder_|explosion)/.test(name));
    const travel = distant ? Math.min(.24, Math.max(0, heard.distance - 5) / 343) : 0;
    const start = now + delay + travel;
    const voice = connectVoice(name, source, level, options, bus, heard, start);
    if (!loop && (bus === "weapons" || bus === "world" || bus === "voices") &&
        /^(gun_|far_|explosion|pw_|.+_(attack|fire|charge)(_in|_out)?$)/.test(name)) {
      // Short decaying energy estimate, independent of frame rate. A distant
      // exchange must not suppress the listener's whole environment.
      const strength = Math.min(1, volume * busVolume(bus)) *
        Math.min(1, (options.near ?? 5) / Math.max(1, heard?.distance ?? 1));
      if (strength > .02 && delay < .1) {
        activity = Math.min(1, activity * Math.exp((lastEvent - now) / .42) + .34 * strength);
        lastEvent = now;
      }
    }
    return voice;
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

  function connectVoice(name: string, source: AudioBufferSourceNode, level: GainNode, options: PlayOptions, bus: SoundBus,
    heard: ReturnType<typeof brightness> | null, start: number): Voice {
    const ac = ctx!, g = graph!;
    let out: AudioNode = level;
    let panner: PannerNode | null = null;
    let air: BiquadFilterNode | null = null;
    let hrtf = false;
    if (options.at && heard) {
      air = ac.createBiquadFilter();
      air.type = "lowpass"; air.frequency.value = heard.cutoff; air.Q.value = -3;
      panner = ac.createPanner();
      let dear = 0;
      for (const v of live) if (v.hrtf) dear++;
      hrtf = !lite && dear < BUDGET[strain].hrtf && (heard.distance <= 45 || !!options.loop);
      panner.panningModel = hrtf ? "HRTF" : "equalpower";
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
    // The game reuses a mutable point for many emitters. Own the coordinates,
    // including for stationary voices when only the listener moves.
    const point = options.at ? { x: options.at.x, y: options.at.y, z: options.at.z } : null;
    const transmission = (blocked: number) => 1 - blocked * (options.carry ? .24 : .48);
    const roomLevel = (distance: number, blocked: number) => options.room ??
      Math.min(.64, .14 + .46 * distance / (distance + 19) + .12 * blocked);
    const wet = heard ? roomLevel(heard.distance, heard.blocked) : (options.room ?? 0);
    let send: GainNode | null = null;
    if (wet > 0 && !lite) {
      send = ac.createGain();
      send.gain.value = wet;
      out.connect(send).connect(g.roomBus[bus]);
    }
    let path: GainNode | null = null;
    if (heard) {
      path = ac.createGain();
      path.gain.value = transmission(heard.blocked);
      out.connect(path).connect(g.bus[bus]);
    } else {
      const bed = bus === "world" && name.startsWith("amb_");
      if (bed) out.connect(g.background);
      else if (bus === "weapons" && name.startsWith("gun_")) out.connect(g.localFire);
      else if (bus === "ui" && name.startsWith("vey_")) out.connect(g.speech);
      else out.connect(g.bus[bus]);
    }
    let distance = heard?.distance ?? 0;
    let nextCheck = start + .04 + (spatialSerial++ % 11) * .006;
    let lastX = listener.x, lastY = listener.y, lastZ = listener.z;
    let moved = false;
    function refresh(t: number) {
      if (!point || !air || !path || t < nextCheck) return;
      nextCheck = t + (lite ? .16 : distance > 35 ? .12 : .065);
      if (!moved && lastX === listener.x && lastY === listener.y && lastZ === listener.z) return;
      moved = false;
      lastX = listener.x; lastY = listener.y; lastZ = listener.z;
      const next = brightness(point, options.carry, options.inSight);
      distance = next.distance;
      air.frequency.setTargetAtTime(next.cutoff, t, .065);
      path.gain.setTargetAtTime(transmission(next.blocked), t, .045);
      if (send && options.room == null) send.gain.setTargetAtTime(roomLevel(distance, next.blocked), t, .09);
    }

    let ended = false, stopping = false;
    const speed = source.playbackRate;
    const arena = ofTheArena(options, bus);
    let ownRate = speed.value / (arena ? tempo : 1);
    const follow = () => speed.setTargetAtTime(ownRate * tempo, ac.currentTime, tempoGlide);
    if (arena) slowed.add(follow);
    const voice: LiveVoice = {
      name, bus, priority: options.priority ?? .5, startedAt: ac.currentTime,
      placed: !!options.at, hrtf, loop: !!options.loop,
      refresh,
      kill() {
        ended = true;
        live.delete(voice);
        slowed.delete(follow);
        try { source.stop(); } catch { /* its context is gone */ }
      },
      rank: () => rank(options.priority ?? .5, distance, options.carry),
      get ended() { return ended; },
      stop(fade = .06) {
        if (ended || stopping) return;
        stopping = true;
        const t = ac.currentTime;
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(0, t, Math.max(.002, fade / 3));
        try { source.stop(t + fade + .02); } catch { /* already stopped */ }
        live.delete(voice);
        slowed.delete(follow);
      },
      setVolume(volume, glide = .05) { if (!ended && !stopping && Number.isFinite(volume)) level.gain.setTargetAtTime(volume, ac.currentTime, glide); },
      setRate(rate, glide = .05) {
        if (ended || !Number.isFinite(rate)) return;
        ownRate = rate;
        speed.setTargetAtTime(rate * (arena ? tempo : 1), ac.currentTime, glide);
      },
      move(at) {
        if (ended || stopping || !panner || !point || !Number.isFinite(at.x + at.y + at.z)) return;
        if (point.x === at.x && point.y === at.y && point.z === at.z) return;
        point.x = at.x; point.y = at.y; point.z = at.z;
        moved = true;
        // Set, never glided: see `update`.
        panner.positionX.value = at.x; panner.positionY.value = at.y; panner.positionZ.value = at.z;
      },
    };
    source.onended = () => {
      ended = true;
      live.delete(voice);
      slowed.delete(follow);
      source.disconnect(); level.disconnect(); air?.disconnect(); panner?.disconnect(); path?.disconnect(); send?.disconnect();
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

  // Keep only non-dominated holds: a short shot cannot cancel a longer callout,
  // and a quieter event cannot prolong the deepest part of a blast.
  type Hold = { depth: number; until: number; release: number };
  const holds = new Map<SoundBus, Hold[]>();
  function duck(buses: SoundBus[], amount: number, hold = .05, release = .25) {
    if (!ctx || !graph) return;
    const t = ctx.currentTime;
    const clear = amount === 0 && hold === 0; // explicit end of a story scene
    if (!clear && amount <= 0) return;
    for (const name of buses) {
      const depth = Math.min(1, amount);
      const until = t + .02 + Math.max(0, hold);
      const list = holds.get(name) ?? [];
      if (clear) list.length = 0;
      else {
        if (list.some(h => h.depth >= depth && h.until >= until)) continue;
        for (let i = list.length - 1; i >= 0; i--) {
          const h = list[i];
          if (h.until <= t || (h.depth <= depth && h.until <= until)) list.splice(i, 1);
        }
        list.push({ depth, until, release: Math.max(.01, release) });
        list.sort((a, b) => a.until - b.until);
        holds.set(name, list);
      }
      for (const node of [graph.duck[name], graph.roomDuck[name]]) {
        const p = node.gain;
        p.cancelScheduledValues(t);
        p.setTargetAtTime(list.length ? 1 - list[0].depth : 1, t, clear ? Math.max(.01, release) : .008);
        for (let i = 0; i < list.length; i++) {
          p.setTargetAtTime(1 - (list[i + 1]?.depth ?? 0), list[i].until, list[i].release);
        }
      }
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
    concussedUntil = Math.max(concussedUntil, ctx.currentTime + .4 + strength * 1.6);
    applyMuffle(.015);
    play("cine_tinnitus", { volume: .3 * strength, bus: "ui", jitter: 0, gap: 2 });
  }

  // ── Staying alive ──
  let strain = 0;            // index into BUDGET
  let wallMark = 0, audioMark = 0, calmSince = 0, lostSince = 0, rebuilds = 0;
  const samples = new Float32Array(256);

  /** Start the mixer again: every voice is dropped and whoever wants a loop asks for it anew. `fresh` also replaces the context. */
  function rebuild(fresh: boolean) {
    if (!ctx || !graph) return;
    rebuilds++;
    console.warn(`Audio: restarting the ${fresh ? "audio context" : "mixer"}`);
    for (const v of [...live]) v.kill();
    slowed.clear(); holds.clear(); lastStart.clear();
    music.reset();
    graph.master.disconnect();
    activity = lastEvent = mixPressure = concussedUntil = wallMark = lostSince = 0;
    if (fresh) {
      if (ctx.state !== "closed") ctx.close().catch(() => {});
      ctx = graph = null;
      context();
      ctx!.resume().catch(() => {});
      return;
    }
    graph = buildGraph(ctx);
    connectRooms();
    setMono(mono);
    applyVolumes();
  }

  /** Twice a second: is the sound still coming out, and in time? */
  function keepAlive() {
    // An offline render (the tests) has no clock to keep up with.
    if (!ctx || !graph || !("close" in ctx) || document.hidden) { wallMark = 0; return; }
    const wall = performance.now() / 1000;
    if (!wallMark || wall - wallMark > 3) { wallMark = wall; audioMark = ctx.currentTime; return; }
    const passed = wall - wallMark;
    if (passed < .5) return;
    const kept = (ctx.currentTime - audioMark) / passed;
    wallMark = wall; audioMark = ctx.currentTime;

    // Stopped after it had been running: ask it back, then stop asking and open a new one.
    if (ctx.state !== "running" || kept < .02) {
      if (ctx.currentTime === 0 && ctx.state !== "closed") return; // still waiting for the first click
      lostSince ||= wall;
      if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {});
      if (wall - lostSince > 3) rebuild(true);
      return;
    }
    lostSince = 0;

    // A single bad number stays in a filter for good and silences everything after it.
    graph.probe.getFloatTimeDomainData(samples);
    if (!samples.every(Number.isFinite) || !Number.isFinite(graph.limiter.reduction)) return rebuild(false);

    // The clock lags: less is played until it has kept up for ten seconds.
    if (kept < .94) {
      calmSince = wall;
      if (strain < BUDGET.length - 1) {
        strain++;
        const over = [...live].filter(v => v.placed).sort((a, b) => a.rank() - b.rank());
        for (const v of over.slice(0, Math.max(0, over.length - BUDGET[strain].placed))) v.stop(.08);
      }
    } else if (strain && wall - calmSince > 10) { strain--; calmSince = wall; }
  }

  /** Per frame. `indoors` 0..1 crossfades the rooms; `health` 0..1 dulls the world near death. */
  function update(state: { position: Point; forward: Point; indoors: number; health: number; roomShape?: { left: number; right: number; enclosure: number } }) {
    keepAlive();
    if (!ctx || !graph || ctx.state !== "running") return;
    const { position: at, forward: ahead } = state;
    if (!Number.isFinite(at.x + at.y + at.z + ahead.x + ahead.z)) return;
    const t = ctx.currentTime, l = ctx.listener;
    Object.assign(listener, state.position);
    if (l.positionX) {
      // Set, never glided. A moving parameter here makes the browser place every voice again for every single
      // sample: with a crowd that took longer than real time, and the sound dropped out. Panners smooth steps.
      const p = state.position, f = state.forward;
      if (l.positionX.value !== p.x) l.positionX.value = p.x;
      if (l.positionY.value !== p.y) l.positionY.value = p.y;
      if (l.positionZ.value !== p.z) l.positionZ.value = p.z;
      if (l.forwardX.value !== f.x) l.forwardX.value = f.x;
      if (l.forwardY.value !== 0) l.forwardY.value = 0;
      if (l.forwardZ.value !== f.z) l.forwardZ.value = f.z;
    } else { // Firefox
      (l as any).setPosition(state.position.x, state.position.y, state.position.z);
      (l as any).setOrientation(state.forward.x, 0, state.forward.z, 0, 1, 0);
    }
    for (const voice of live) voice.refresh(t);
    const shape = state.roomShape;
    if (graph.early && shape) {
      graph.early.left.setTargetAtTime(.16 * shape.left, t, .085);
      graph.early.right.setTargetAtTime(.16 * shape.right, t, .085);
    }
    // Keep the spatial bed audible, but clear low mids and articulation
    // frequencies for rapid fire and enemy cues. Leave VO and footsteps alone.
    const pressure = activity * Math.exp((lastEvent - t) / .42);
    if (Math.abs(pressure - mixPressure) > .025 || (pressure < .01 && mixPressure > 0)) {
      const glide = pressure > mixPressure ? .035 : .22;
      mixPressure = pressure < .01 ? 0 : pressure;
      const sustained = Math.max(0, (mixPressure - .4) / .6);
      graph.localFire.gain.setTargetAtTime(1 - .23 * sustained, t, glide);
      graph.background.gain.setTargetAtTime(1 - .32 * mixPressure, t, glide);
      graph.backgroundTone.gain.setTargetAtTime(-2.6 * mixPressure, t, glide);
      graph.weaponBody.gain.setTargetAtTime(-1.8 - 1.9 * mixPressure, t, glide);
      graph.scorePresence.gain.setTargetAtTime(-1.4 - 2.2 * mixPressure, t, glide);
    }
    const inside = Math.max(0, Math.min(1, state.indoors));
    const mix = (inside + (1 - inside) * .48 * (shape?.enclosure ?? 0)) * Math.PI / 2;
    graph.room.hall.gain.setTargetAtTime(.51 * Math.sin(mix), t, .16);
    graph.room.street.gain.setTargetAtTime(.35 * Math.cos(mix), t, .16);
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
    load, play, sequence, duck, concuss, setTime, update, fadeBus, music,
    get context() { return context(); },
    get running() { return ctx?.state === "running"; },
    has: (name: string) => !!buffers.get(name)?.length,
    /** Loads one sound and says how many seconds it lasts, 0 if it cannot be had. */
    fetch: fetchOne,
    setOcclusion(fn: (at: Point) => number) { occlusion = fn; },
    setMono,
    setMasterVolume(v: number) { masterVolume = Math.max(0, Math.min(1, v)); applyVolumes(); },
    setCategoryVolume(category: VolumeCategory, v: number) { volumes[category] = Math.max(0, Math.min(1, v)); applyVolumes(); },
    stats: () => ({
      state: ctx?.state ?? "off", loaded: buffers.size, total: SOUND_BANK.size, missing: [...missing],
      localFireGain: graph?.localFire.gain.value ?? 1, combatPressure: mixPressure, reflectionL: graph?.early?.left.value ?? 0, reflectionR: graph?.early?.right.value ?? 0,
      mixReductionDb: graph?.glue.reduction ?? 0, peakReductionDb: graph?.limiter.reduction ?? 0,
      strain, rebuilds, crowd: [...live].filter(v => v.placed).length, voices: [...live].map(v => v.name), muffleHz: Math.round(graph?.muffle.frequency.value ?? 0), music: music.stats(),
    }),
  };
}

export const audio = createAudioEngine();
