/** The five blackouts of a year: why the lights go out, how the sky looks without them, who comes, and the film that opens
 *  each. The first (wave 10) is an accident and its opening lives in three_fps_game.ts. The later four each have their own
 *  reason: the show does it on purpose, a storm does it, the drones do it, and at last the player does.
 *  The dark travels differently every time (away, all at once, towards you, up into the sky): that is what tells them apart.
 *  Everything here is numbers; the game carries out the marks and points the camera. No text and no voices in the films.
 *  Shot times are also in CUTS (scripts/audio/build-score.py): change both, then render the cue again. */

export interface NightSky {
  /** What is left overhead, 0..1: the black sun, the fire on the horizon, the dome's panels, real stars. */
  eclipse: number; fire: number; grid: number; stars: number;
  cloud: [number, number, number];
  /** The only light left: from above, from below, how strong. */
  above: number; below: number; fill: number;
  fog: number; haze: number;
  /** The arena's light lines, rain, lightning, and whether the searchlights stay on. */
  lines: number; rain: number; storm: number; beams: boolean;
}

/** A place in a shot: on the site (x, y, z), or from the player: [metres ahead, metres to their right, height]. */
export type Spot = [number, number, number];
export interface View { eye: Spot; look: Spot; fov: number; roll?: number; site?: boolean; still?: boolean }
export type Mark = [at: number, what: "ring" | "lamps" | "level" | "dark" | "bolt" | "flash" | "lower" | "pilot" | "shot" | "unveil", value?: number | number[]];
export type FilmSound = [at: number, sound: string, volume: number, pan?: number, rate?: number];

export interface Film {
  cue: string;
  /** The weather it opens in, and what is different about it. */
  opens: number; air?: { stars?: number; haze?: number; mist?: number };
  /** Metres of free ground it needs ahead of the player and behind them. */
  room: [number, number];
  /** When each shot starts, when the picture fades to black, when it is gone. */
  cuts: number[]; fade: number; out: number;
  view(shot: number, t: number, roofed: boolean): View;
  marks: Mark[];
  sounds: FilmSound[];
  /** Where the drones are: [metres ahead, metres right] of the player or, with `site`, on the map. Null hides one. */
  drones?(t: number): { site?: boolean; at: Array<[number, number] | null> };
}

export interface Blackout {
  feed: string; goal: string;
  /** Do they know where you are from the start, and hunt faster for it? */
  hunted: boolean;
  /** Do they start in a circle round you? */
  ringed: boolean;
  /** Enemy types in turn; left out, the usual mix of the wave. */
  squad?: string[];
  sky: NightSky;
  film?: Film;
}

export const BLACK = .5, WAKE = 1.4;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const cine = (x: number) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const out = (x: number) => 1 - (1 - x) * (1 - x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const move = (a: Spot, b: Spot, k: number): Spot => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

const WARDEN = "Siege Drone", SERAPH = "Blink Seraph", CHERUB = "Null Cherub", CLONE = "Cloned Ghost", ZOMBIE = "Zombie";

const FIRST: Blackout = {
  feed: "BLACKOUT — THEY HUNT FASTER. ×2 XP.", goal: "Power lost. Survive the hunt.", hunted: true, ringed: false,
  sky: { eclipse: 1, fire: 1, grid: 0, stars: 0, cloud: [.08, .14, .18], above: 0x91b6c5, below: 0x627480, fill: 2.4, fog: 0x273b49, haze: .014, lines: 0, rain: 0, storm: 0, beams: false },
};

/** Wave 20. Too tidy to be an accident: somebody is running this. The dark walks away from you, in step. */
const STAGED: Blackout = {
  feed: "THE SHOW SWITCHED THE LIGHTS OFF. ×2 XP.", goal: "The show switched the lights off. Burn everyone it sends.", hunted: true, ringed: false,
  squad: [ZOMBIE, CLONE, ZOMBIE, WARDEN],
  sky: { eclipse: 0, fire: 0, grid: 1, stars: 0, cloud: [.012, .024, .036], above: 0x8fb4cc, below: 0x5c7382, fill: 2.3, fog: 0x10202b, haze: .010, lines: 1.1, rain: 0, storm: 0, beams: true },
  film: {
    cue: "cue_blackout_20", opens: 6, air: { stars: 0 }, room: [5, 5], cuts: [BLACK, 5.8, 8.5, 10.5], fade: 12.7, out: 13.4,
    view(shot, t) {
      if (shot === 0) return { site: true, eye: move([-3, 9, 117], [-3, 9.6, 114], cine(span(t, .5, 5.8))), look: move([0, 46, 20], [0, 9, 30], cine(span(t, 1.5, 3.7))), fov: 58 };
      if (shot === 1) return { site: true, eye: move([-12, 2, 30], [-11.4, 2, 28.6], span(t, 5.8, 8.5)), look: move([0, 15.5, 2], [0, 20, 2], cine(span(t, 7.6, 8.5))), fov: mix(26, 30, span(t, 5.8, 8.5)) };
      if (shot === 2) return { eye: move([-5, 1.2, .5], [-4.6, 1.1, .5], span(t, 8.5, 10.5)), look: [6, 0, 5.5], fov: 62 };
      const k = out(span(t, 10.5, 13.4));
      return { eye: move([4.6, .9, 1.25], [4.1, .8, 1.27], k), look: [.4, 0, 1.35], fov: mix(38, 36, k) };
    },
    marks: [[1, "ring", 2.5], [4, "lamps", [9, 10]], [4, "level", .74], [4.7, "lamps", [7, 8]], [4.7, "level", .54], [5.4, "lamps", [4, 5, 6]], [5.4, "level", .38],
      [6.1, "lamps", [1, 3]], [6.1, "level", .30], [6.8, "lamps", [2]], [6.8, "level", .22], [7.5, "dark"],
      [10.9, "lower", 1.7], [11.4, "pilot", 9]],
    sounds: [[4, "breaker", .5], [4.7, "breaker", .42, -.1], [5.4, "breaker", .36, .1], [6.1, "breaker", .5], [6.8, "breaker", .62], [7.5, "breaker", .9],
      [10.2, "site_crane", .5, .1], [11.5, "site_chain", .35, .2], [11.4, "flame_pilot", .45, .15]],
  },
};

/** Wave 30. Nobody planned this one, and something uses it. Everything goes at once. */
const STORM: Blackout = {
  feed: "LIGHTNING TOOK THE POWER. ×2 XP.", goal: "The storm took the power. Look for them in the flashes.", hunted: true, ringed: false,
  squad: [WARDEN, SERAPH, CLONE, SERAPH, CHERUB],
  sky: { eclipse: 0, fire: 0, grid: 0, stars: 0, cloud: [.07, .095, .13], above: 0x86a2b8, below: 0x55646f, fill: 2, fog: 0x1b2833, haze: .015, lines: 0, rain: .8, storm: 1, beams: false },
  film: {
    cue: "cue_blackout_30", opens: 7, room: [20, 4.2], cuts: [BLACK, 4.4, 9.8], fade: 12, out: 12.7,
    view(shot, t) {
      const k = span(t, .5, 4.4), u = span(t, 9.8, 12.7);
      if (shot === 0) return { site: true, eye: move([-12, 2, 30], [-10.8, 2.1, 27.2], k), look: move([0, 17, 2], [0, 18, 2], k), fov: mix(58, 56, k) };
      if (shot === 1) return { eye: [-4.2, 1, 1.7], look: [12, -.3, 1.5], fov: 44, still: true };
      return { eye: move([11.8, .5, 2.4], [11.3, .5, 2.3], u), look: [0, .1, 1.5], fov: 40 };
    },
    marks: [[2.9, "bolt"], [3, "dark"], [5.4, "flash"], [7.2, "flash"], [9, "flash"], [10.7, "pilot", 13]],
    sounds: [[0, "amb_rain", .5], [2.95, "thunder_near", 1], [3, "breaker", .6], [6.7, "thunder_far", .6, -.2], [8.5, "thunder_far", .45, .3],
      [8, "cine_hover", .5], [10.6, "flame_ignite", .3], [10.7, "flame_pilot", .7]],
    // The last shot looks out between the two of them, so they stand wider for it: the cut hides the step.
    drones: t => t >= 9.8 ? { at: [[7.4, -2.5], [7.4, 3.5]] } : t < 5.75 ? { at: [] } : t < 8 ? { at: t > 7.1 ? [[20, -1.2], [20, 3.6]] : [] } : { at: t > 8.9 ? [[7, -.9], [7, 3]] : [] },
  },
};

const ring = (t: number): Array<[number, number]> => {
  const k = out(span(t, 6.9, 9.4)), r = mix(13, 5.5, k), turn = k * .44;
  return Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 + .35 + turn) * r, Math.sin(i * Math.PI / 3 + .35 + turn) * r]);
};
/** Wave 40. The dark is their weapon and fire is the answer to it. It comes towards you, then closes round you. */
const BROUGHT: Blackout = {
  feed: "THE DRONES TOOK THE LIGHT. ×2 XP.", goal: "They brought the dark with them. Burn your way out of the circle.", hunted: true, ringed: true,
  squad: [WARDEN, SERAPH, CHERUB],
  sky: { eclipse: 0, fire: 0, grid: 0, stars: 0, cloud: [.030, .034, .038], above: 0x9aa4ab, below: 0x5e666c, fill: 2.1, fog: 0x24292d, haze: .020, lines: 0, rain: 0, storm: 0, beams: false },
  film: {
    cue: "cue_blackout_40", opens: 9, air: { haze: .019 }, room: [5.5, 5.5], cuts: [BLACK, 6.9, 9.9], fade: 12.2, out: 12.9,
    view(shot, t, roofed) {
      if (shot === 0) return { site: true, eye: [0, 1.5, 112], look: [0, 2.4, 60], fov: 38, still: true };
      if (shot === 1) {
        const k = span(t, 6.9, 9.9);
        return roofed ? { eye: move([-5, 0, 3.9], [-4.4, 0, 3.6], k), look: [1, 0, 1], fov: 62 }
          : { eye: move([-3.2, 0, 16], [-2.2, 0, 14], k), look: [.3, 0, .8], fov: 56, roll: .07 * k };
      }
      const k = out(span(t, 9.9, 12.9));
      return { eye: move([2.3, 2, 1.42], [1.9, 1.7, 1.46], k), look: [.3, 0, 1.8], fov: mix(50, 47, k) }; // from the side, or the weapon hides the face
    },
    marks: [[1.5, "lamps", [0, 1, 2, 3]], [1.5, "level", .76], [2.4, "lamps", [4, 5, 6]], [2.4, "level", .56], [3.3, "lamps", [7]], [3.3, "level", .42], [3.7, "lamps", [8]], [5.6, "lamps", [9, 10]], [5.6, "level", .3],
      [6.9, "level", .22], [9.4, "dark"], [10.9, "pilot", 7]],
    sounds: [[2.6, "cine_hover", .7], [6.2, "warden_move", .6], [7, "cine_hover", .6, -.2], [8.2, "seraph_loop", .3, .3], [10.8, "flame_ignite", .3], [10.9, "flame_pilot", .7], [11.4, "warden_notice", .4, -.3, .8]],
    drones(t) {
      if (t < 6.9) {
        const a = span(t, 3, 4.6), b = span(t, 4.6, 6.85), k = b * b, w = (from: number) => mix(78, 100, span(t, from, 6.9) ** 1.4);
        return { site: true, at: [t < 3 ? null : b > 0 ? [mix(2.6, .2, out(b)), mix(92, 110.9, k * .55 + b * .45)] : [2.6, mix(84, 92, a)], t < 3.6 ? null : [-5.6, w(3.6)], t < 3.9 ? null : [5.9, w(3.9)]] };
      }
      if (t < 9.9) return { at: ring(t) };
      const back = 5.5 + .9 * cine(span(t, 11.3, 12.2)); // the fire is what they give way to
      return { at: [-2.3, 2.3].map(side => [-.68 * back - .73 * side, -.73 * back + .68 * side] as [number, number]) };
    },
  },
};

/** Wave 50. You switch the show off. The dark climbs from the ground into the sky, and there is a real sky behind it. */
const YOURS: Blackout = {
  feed: "YOU CUT THE POWER — THEY CAN'T SEE YOU. ×2 XP.", goal: "You cut the power, so they can't see you. Hunt them.", hunted: false, ringed: false,
  squad: [CLONE, ZOMBIE, WARDEN, ZOMBIE, CLONE],
  sky: { eclipse: 0, fire: 0, grid: 0, stars: 1, cloud: [.010, .015, .028], above: 0xa9bfe6, below: 0x5c6a86, fill: 2.6, fog: 0x10182a, haze: .007, lines: 0, rain: 0, storm: 0, beams: false },
  film: {
    cue: "cue_blackout_50", opens: 2, air: { stars: 0 }, room: [5.6, 5], cuts: [BLACK, 4.9, 9.8], fade: 12.3, out: 13,
    view(shot, t) {
      if (shot === 0) return { eye: move([-3.2, 1.1, 1.5], [-2.7, 1, 1.48], cine(span(t, .5, 2.8))), look: [5, -.2, 1.15], fov: 40, still: t > 2.8 };
      if (shot === 1) return { site: true, eye: [-12, 2, 30], look: move([0, 12, 2], [0, 38, 2], cine(span(t, 6.4, 8.4))), fov: 62 };
      return { eye: move([-5, 1.2, .5], [-4.4, 1.1, .55], span(t, 9.8, 13)), look: [6, 0, 5.5], fov: 62 };
    },
    marks: [[3.4, "shot"], [5.3, "lamps", [3, 4, 5, 6, 7, 8, 9, 10]], [5.3, "level", .72], [5.5, "lamps", [1]], [5.5, "level", .54], [5.9, "lamps", [2]], [5.9, "level", .36], [6.4, "dark"], [6.8, "unveil", 1.8], [11.2, "pilot", 9]],
    sounds: [[3.45, "hit_metal", .7, .1], [3.5, "power_down", .55], [5.3, "breaker", .32], [5.5, "breaker", .28, .2], [5.9, "breaker", .32, -.2], [6.4, "breaker", .45], [8.6, "amb_wind", .3], [11.2, "flame_pilot", .4]],
  },
};

const LATER = [STAGED, STORM, BROUGHT, YOURS];
/** The blackout of a wave (10, 20, 30...). Past the end of the year the later four go round again. */
export const blackoutFor = (wave: number): Blackout => wave < 20 ? FIRST : LATER[(Math.floor(wave / 10) - 2) % LATER.length];
export const LATER_FILMS = LATER.map(b => b.film!);

/** The three flashes: up, held, gone (seconds since it struck). */
export const flashAt = (s: number) => s < 0 || s > .55 ? 0 : s < .08 ? s / .08 : s < .2 ? 1 : 1 - (s - .2) / .35;
