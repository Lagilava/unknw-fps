// UNKNW: the sound of the place when nobody is making any. Loops are mixed by zone, weather and time
// of day; on top of them single things happen by themselves, each somewhere in particular: the
// crane turns, the scaffold rings in a gust, a train goes under the street, somebody sings behind a door.
//
// Weather comes from the arena (`window.__rbWeather`, all 0..1 plus a `lightning` counter). Without it,
// each wave still gets a plausible sky of its own.

import type { PlayOptions, Point, Voice } from "./audio_engine";
import { LOST_WEEK } from "./juno";

export interface Weather { wind: number; rain: number; dust: number; night: number; storm: number; lightning: number }
export interface Surroundings {
  /** Seconds, any steady clock. */
  now: number;
  mode: "off" | "menu" | "day" | "blackout";
  /** 0 on the street .. 1 inside the building. */
  indoors: number;
  /** A deck overhead. */
  roofed: boolean;
  wave: number;
  /** Everything at this level (cutscenes hold it down). */
  level: number;
  /** Fighting hard, 0..1: small things keep quiet. */
  intensity: number;
  listener: Point;
}
type Play = (name: string, options?: PlayOptions) => Voice | null;

/** What the sky does on each of the ten waves when the arena does not say. */
const SKIES: Array<Partial<Weather>> = [
  { wind: .3 }, { wind: .2, night: .4 }, { wind: .35, rain: .9 }, { wind: .25, rain: .15 }, { wind: .9, dust: 1 },
  { wind: .15, night: 1 }, { wind: .8, rain: 1, storm: 1, night: .5 }, { wind: .4, dust: .3 }, { wind: .1 }, { wind: .5, night: 1 },
];

const HOIST: Point = { x: 30, y: 7, z: 90 }, CRANE: Point = { x: 0, y: 24, z: 2 };
const SCAFFOLDS: Point[] = [{ x: -47, y: 5, z: 30 }, { x: 47, y: 5, z: 46 }, { x: -18, y: 6, z: 66 }, { x: -30, y: 7, z: 90 }];
/** Number 12, Union Street: a front door with no house behind it. */
const DOOR: Point = { x: 44.5, y: 1.4, z: 172 };

interface Happening {
  sound: string;
  /** Shortest and longest wait between two, in seconds. */
  every: [number, number];
  /** 0 never .. 1 as often as `every` says. */
  chance(s: Surroundings, w: Weather, gust: number): number;
  /** Fixed places (the nearest few are used), or a distance to put it at, all around. */
  at: Point[] | [near: number, far: number];
  height?: number;
  volume: number;
  near: number;
}
const day = (s: Surroundings) => s.mode === "day" ? 1 : 0;
const dark = (s: Surroundings) => s.mode === "blackout" ? 1 : 0;
const HAPPENINGS: Happening[] = [
  { sound: "site_crane", every: [16, 38], chance: (s, _w, g) => (day(s) + dark(s)) * (.35 + g), at: [CRANE], volume: .8, near: 26 },
  { sound: "site_tube", every: [5, 14], chance: (s, _w, g) => (day(s) + .4 * dark(s)) * (g > .35 ? 1 : .25), at: SCAFFOLDS, volume: .5, near: 14 },
  { sound: "site_tarp", every: [4, 11], chance: (s, w, g) => (day(s) + dark(s)) * (g > .4 ? 1 : 0) * (1 - .4 * w.rain), at: SCAFFOLDS, volume: .75, near: 12 },
  { sound: "site_chain", every: [14, 34], chance: (s, _w, g) => (day(s) + dark(s)) * (.2 + g), at: [HOIST], volume: .6, near: 14 },
  { sound: "site_drip", every: [1.2, 4.5], chance: (s, w) => (day(s) + dark(s)) * s.indoors * (s.roofed ? 1 : .35) * (.5 + .5 * w.rain), at: [4, 12], height: .1, volume: .5, near: 4 },
  { sound: "site_grit", every: [18, 45], chance: s => (day(s) + dark(s)) * s.indoors, at: [7, 18], height: 3, volume: .55, near: 6 },
  { sound: "city_train", every: [55, 120], chance: s => day(s), at: [10, 20], height: -8, volume: .8, near: 25 },
  { sound: "city_dog", every: [30, 80], chance: (s, w) => day(s) * (1 - w.rain) * (.4 + .6 * w.night), at: [55, 80], height: 2, volume: .8, near: 28 },
  { sound: "city_siren", every: [70, 160], chance: s => day(s), at: [60, 85], height: 10, volume: .7, near: 30 },
  { sound: "city_chime", every: [80, 170], chance: s => day(s) * (1 - s.intensity), at: [45, 70], height: 12, volume: .8, near: 28 },
  { sound: "dark_mop", every: [40, 85], chance: s => dark(s), at: [14, 24], height: 9, volume: .8, near: 12 },
];
const LOOPS = ["amb_interior", "amb_exterior", "amb_day", "amb_night", "amb_wind", "amb_rain", "amb_rain_roof", "amb_dust", "amb_blackout"] as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v || 0));
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
/** Wind never holds still: three slow waves that do not line up. */
export const gusting = (now: number) => clamp01(.5 + .28 * Math.sin(now * .37) + .2 * Math.sin(now * .83 + 1.7) + .14 * Math.sin(now * 1.9 + .4));

export function createAmbience(play: Play) {
  const voices: Partial<Record<string, Voice | null>> = {};
  const due = new Map<string, number>();
  let door: Voice | null = null;
  let flashes: number | null = null, stormAt = 0, lastTick = -1;
  let weather: Weather = { wind: .3, rain: 0, dust: 0, night: 0, storm: 0, lightning: 0 }, gust = 0;

  function readSky(wave: number) {
    const given = (window as any).__rbWeather as Partial<Weather> | undefined;
    const sky = given ?? SKIES[(Math.max(1, wave) - 1) % SKIES.length];
    for (const key of ["wind", "rain", "dust", "night", "storm"] as const) {
      // The arena sweeps its own changes; the stand-in needs a moment to blow over.
      weather[key] = given ? clamp01(sky[key]!) : weather[key] + (clamp01(sky[key]!) - weather[key]) * .04;
    }
    return given?.lightning;
  }
  function thunder(s: Surroundings) {
    const a = Math.random() * Math.PI * 2, distance = 25 + Math.random() * 50;
    // Close enough to hear it lag behind the flash, not so far that the two come apart.
    play("thunder_near", { at: { x: s.listener.x + Math.cos(a) * distance, y: 30, z: s.listener.z + Math.sin(a) * distance },
      delay: distance / 90, volume: (1.1 - distance / 150) * s.level, near: 40, inSight: true, jitter: .12, priority: .6, gap: .8 });
  }

  function mix(s: Surroundings) {
    const live = s.mode === "day" ? 1 : 0, black = s.mode === "blackout" ? 1 : 0, menu = s.mode === "menu" ? 1 : 0;
    const outdoors = 1 - s.indoors, w = weather, lull = 1 - .25 * s.intensity;
    const clear = (1 - w.rain) * (1 - w.dust);
    const levels: Record<typeof LOOPS[number], number> = {
      amb_interior: live * .55 * s.indoors,
      amb_exterior: menu * .3 + live * (.16 + .5 * outdoors),
      amb_day: menu * .16 + live * clear * (1 - w.night) * (.1 + .3 * outdoors),
      amb_night: live * clear * w.night * (.25 + .3 * outdoors),
      amb_wind: menu * .3 * gust + (live + .7 * black) * (.08 + .85 * gust) * (.75 + .25 * outdoors),
      // The building has no roof yet: rain is everywhere, but under a deck it is on the deck.
      amb_rain: (live + menu * .5) * w.rain * (s.roofed ? .28 : .75),
      amb_rain_roof: live * w.rain * (s.roofed ? .7 : 0),
      amb_dust: live * w.dust * (.35 + .55 * gust),
      amb_blackout: black * .8,
    };
    for (const name of LOOPS) {
      const volume = levels[name] * s.level * lull;
      const voice = voices[name];
      if (volume > .01 && (!voice || voice.ended)) voices[name] = play(name, { loop: true, volume: .001, priority: .9 });
      else if (volume <= .001 && voice) { voice.stop(2); voices[name] = null; continue; }
      voices[name]?.setVolume(volume, .5);
    }
    voices.amb_wind?.setRate(.86 + .3 * gust, .5);
    voices.amb_dust?.setRate(.9 + .2 * gust, .5);
  }

  function happen(s: Surroundings) {
    for (const h of HAPPENINGS) {
      const at = due.get(h.sound);
      if (at === undefined) { due.set(h.sound, s.now + between(h.every) * Math.random()); continue; }
      if (s.now < at) continue;
      const chance = Math.min(1, h.chance(s, weather, gust)) * (1 - .5 * s.intensity);
      // Not now: ask again soon, so a gust is answered while it blows.
      if (Math.random() >= chance) { due.set(h.sound, s.now + 1.5 + Math.random() * 2); continue; }
      due.set(h.sound, s.now + between(h.every));
      let where: Point;
      if (typeof h.at[0] === "number") {
        const a = Math.random() * Math.PI * 2, r = between(h.at as [number, number]);
        where = { x: s.listener.x + Math.cos(a) * r, y: h.height ?? 1, z: s.listener.z + Math.sin(a) * r };
      } else {
        const places = [...h.at as Point[]].sort((p, q) => Math.hypot(p.x - s.listener.x, p.z - s.listener.z) - Math.hypot(q.x - s.listener.x, q.z - s.listener.z));
        where = places[Math.floor(Math.random() * Math.min(2, places.length))];
      }
      // High up or far off: walls do not come into it, distance does.
      play(h.sound, { at: where, volume: h.volume * s.level, near: h.near, inSight: h.near > 20, jitter: .07, priority: .2 });
    }
  }

  /** Ten times a second is plenty. */
  function update(s: Surroundings) {
    if (s.now - lastTick < .1) return;
    lastTick = s.now;
    const flash = readSky(s.wave);
    gust += (weather.wind * (.45 + .75 * gusting(s.now)) - gust) * .12;
    gust = clamp01(gust);
    mix(s);
    const outside = s.mode === "day" || s.mode === "blackout";
    if (outside) happen(s);
    // Thunder belongs to a flash if there is one to see; otherwise the storm keeps its own time.
    if (flash !== undefined) {
      if (flashes !== null && flash > flashes && outside) thunder(s);
      flashes = flash;
    } else if (outside && weather.storm > .5 && s.now > stormAt) {
      if (stormAt) thunder(s);
      stormAt = s.now + 9 + Math.random() * 14;
    }
    // You have to go and stand by it. After the week Juno dies there is nobody behind it, and nothing says so.
    const toDoor = Math.hypot(s.listener.x - DOOR.x, s.listener.z - DOOR.z);
    if (outside && s.wave <= LOST_WEEK && toDoor < 24 && (!door || door.ended)) door = play("door_song", { at: DOOR, loop: true, volume: .001, near: 3, inSight: true, room: .2, priority: .7 });
    else if (door && (!outside || toDoor > 28 || s.wave > LOST_WEEK)) { door.stop(1); door = null; }
    door?.move(DOOR); // which is also how it clears up as you come closer
    door?.setVolume(.8 * (1 - .6 * s.intensity) * s.level, .5);
  }

  return { update, get rain() { return weather.rain; }, stats: () => ({ weather: { ...weather }, gust: +gust.toFixed(2), loops: LOOPS.filter(n => voices[n]) }) };
}
