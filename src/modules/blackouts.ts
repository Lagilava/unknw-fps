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
export interface View { eye: Spot; look: Spot; fov: number; roll?: number; site?: boolean; still?: boolean; shake?: number }
/** The dark as a thing that moves (arena_post.ts): a wall of smoke travelling south over the site, or a ring round the player. */
export interface MovingDark { ring?: boolean; reach: number; height: number; shadow: number; day: Spot }
export type Mark = [at: number, what: "ring" | "lamps" | "level" | "dark" | "strike" | "glimmer" | "flash" | "burst" | "lower" | "pilot" | "shot" | "unveil", value?: number | number[]];
export type FilmSound = [at: number, sound: string, volume: number, pan?: number, rate?: number];

export interface Film {
  cue: string;
  /** The weather it opens in, and what is different about it. */
  opens: number; air?: { stars?: number; haze?: number; mist?: number; shaft?: number };
  /** Metres of free ground it needs ahead of the player and behind them. */
  room: [number, number];
  /** When each shot starts, when the picture fades to black, when it is gone. */
  cuts: number[]; fade: number; out: number;
  view(shot: number, t: number, roofed: boolean): View;
  marks: Mark[];
  sounds: FilmSound[];
  /** Where the drones are: [metres ahead, metres right] of the player or, with `site`, on the map. Null hides one. */
  drones?(t: number): { site?: boolean; at: Array<[number, number] | null> };
  /** How far the player has turned from where they first faced, in radians. */
  turn?(t: number): number;
  /** The flamethrower working: how hard, and how far below level it is aimed. */
  fire?(t: number): { throttle: number; down: number } | null;
  dark?(t: number): MovingDark | null;
  /** The current from the strike: how far down the crane, how far over the ground (0..1). */
  current?(t: number): [number, number];
  /** A little light on a face: where it hangs, its colour, how strong. */
  key?(t: number): { site?: boolean; at: Spot; color: number; power: number } | null;
  /** How much a flash lights the front of things. Low leaves them black against the sky. */
  fill?: number;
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

/** Wave 30. Nobody planned this one, and something uses it. We follow the stroke: down the sky, down the crane, over the wet
 *  ground, out. Then only the flashes show anything, and they come from behind, so what you see is shapes. */
const STORM: Blackout = {
  feed: "LIGHTNING TOOK THE POWER. ×2 XP.", goal: "The storm took the power. Look for them in the flashes.", hunted: true, ringed: false,
  squad: [WARDEN, SERAPH, CLONE, SERAPH, CHERUB],
  sky: { eclipse: 0, fire: 0, grid: 0, stars: 0, cloud: [.07, .095, .13], above: 0x86a2b8, below: 0x55646f, fill: 2, fog: 0x1b2833, haze: .015, lines: 0, rain: .8, storm: 1, beams: false },
  film: {
    cue: "cue_blackout_30", opens: 7, air: { haze: .0055, mist: .012 }, room: [6, 12], cuts: [BLACK, 2.7, 4.8, 7.6, 10, 11.7], fade: 14, out: 14.7, fill: 1.1,
    view(shot, t) {
      if (shot === 0) { const k = span(t, .5, 2.7); return { site: true, eye: move([4.4, .9, 11.4], [3.7, 1, 10], k), look: move([0, 20, 2], [0, 27, 2], cine(k)), fov: mix(66, 60, k), roll: mix(-.10, -.04, k) }; }
      if (shot === 1) return { site: true, eye: move([-22, 9, 58], [-21.4, 9.2, 57], span(t, 2.7, 4.8)), look: [-3, 34, 2], fov: 58, still: true, shake: .5 * Math.exp(-Math.max(0, t - 3.5) * 5) * +(t > 3.5) };
      if (shot === 2) { const y = Math.max(2.4, 34 * (1 - down(t)) - 1.5); return { site: true, eye: [mix(5.5, 8.5, down(t)), Math.max(1.3, y + mix(3, -.6, down(t))), mix(11, 14.5, down(t))], look: [0, y + 2.6 * (1 - down(t)), 2.4], fov: mix(46, 58, down(t)), roll: .05, shake: .05 + .25 * Math.exp(-Math.max(0, t - 6.55) * 5) * +(t > 6.55) }; }
      if (shot === 3) { const k = span(t, 7.6, 10); return { eye: move([2.7, .75, 1.35], [2.2, .6, 1.42], k), look: [-.5, -.35, 1.62], fov: 40 }; }
      if (shot === 4) { const k = span(t, 10, 11.7); return { eye: move([-2.6, 8.6, .32], [-3.4, 8.2, .32], k), look: move([-2.6, 0, 1.75], [-3.4, 0, 1.75], k), fov: 47, still: true }; }
      const k = out(span(t, 11.7, 14.2));
      return { eye: move([2.7, -1.5, .75], [2.1, -1.35, .85], k), look: [-6, .5, 2.1], fov: mix(56, 52, k), shake: .025 * +(t > 12.4) };
    },
    marks: [[1.1, "glimmer", 2.4], [2, "glimmer", 1.2], [3.2, "strike"], [5.1, "burst", [0, 1, 2, 3]], [5.1, "level", .8], [5.7, "burst", [4, 7, 8]], [5.7, "level", .6], [6.3, "burst", [5, 6, 9, 10]], [6.3, "level", .42], [6.95, "dark"],
      [8.4, "flash", [-46, 4, .8]], [9.3, "flash", [-40, -7, .9]], [10.35, "flash", [-9, -52, 1]], [11.05, "flash", [2, -58, .8]], [12, "pilot", 13], [13.2, "flash", [-48, 9, .9]]],
    sounds: [[0, "amb_rain", .5], [1.25, "thunder_far", .4, -.2], [3.5, "thunder_near", 1], [4.8, "pw_beamLoop", .45], [5.1, "lamp_flicker", .5, -.2], [5.1, "hit_glass", .7, -.1], [5.7, "hit_glass", .6, .25], [6.3, "hit_glass", .6, -.3], [6.55, "blast_metal", .55], [6.95, "breaker", .6],
      [8.55, "thunder_far", .55, -.1], [9.2, "cine_hover", .5], [9.45, "thunder_far", .6, .2], [9.6, "cloth", .5], [10.4, "thunder_near", .55, .1], [11.2, "thunder_far", .5], [11.8, "flame_ignite", .4], [12, "flame_pilot", .5], [12.4, "flame_roar", .9], [13.3, "warden_reel", .5, .2], [13.35, "thunder_near", .5]],
    key: t => t > 7.6 && t < 9.7 ? { at: [2, 1.7, 2.3], color: 0x9db9d8, power: 9 } : null,
    current: t => [down(t) * 1.02 + span(t, 6.55, 6.9) * .25, span(t, 6.5, 7.3) * 1.5],
    // They are behind the player, nearer each time there is light to see them by.
    drones: t => ({ at: t < 7.6 ? [] : t < 9 ? [[-11, 3.1], [-12.5, -2.2]] : t < 10 ? [[-7.4, 2.8], [-8, -2.3]] : t < 11.7 ? [[-6.6, .6]] : [[-6.8 - 1.7 * cine(span(t, 12.8, 14)), 1.9], [-7.6 - 1.4 * cine(span(t, 13, 14.2)), -1.6]] }),
    turn: t => Math.PI * cine(span(t, 9.45, 9.95)),
    fire: t => t < 12.35 ? null : { throttle: span(t, 12.35, 12.6), down: -.05 },
  },
};
/** The current's way down the crane: it hesitates, then drops. */
function down(t: number) { const k = span(t, 4.75, 6.55); return .4 * k + .6 * k * k; }

const ring = (r: number, turn: number): Array<[number, number]> => Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3 + .35 + turn) * r, Math.sin(i * Math.PI / 3 + .35 + turn) * r]);
const front = (t: number) => t < 3.5 ? mix(-150, -26, cine(span(t, -.6, 3.9))) : t < 5.9 ? mix(18, 101, span(t, 3.5, 5.75) ** 1.5) : mix(57.5, 63.8, span(t, 5.9, 7.9));
/** Wave 40. The dark comes off them like smoke. It rolls over the city, over the ground, and closes round you; then you push
 *  the same circle open again with fire. */
const BROUGHT: Blackout = {
  feed: "THE DRONES TOOK THE LIGHT. ×2 XP.", goal: "They brought the dark with them. Burn your way out of the circle.", hunted: true, ringed: true,
  squad: [WARDEN, SERAPH, CHERUB],
  sky: { eclipse: 0, fire: 0, grid: 0, stars: 0, cloud: [.030, .034, .038], above: 0x9aa4ab, below: 0x5e666c, fill: 2.1, fog: 0x24292d, haze: .020, lines: 0, rain: 0, storm: 0, beams: false },
  film: {
    cue: "cue_blackout_40", opens: 9, air: { haze: .0034, mist: .006, shaft: .1 }, room: [6, 6], cuts: [BLACK, 3.5, 5.9, 7.9, 10.4, 11.3, 12.2], fade: 14.5, out: 15.2,
    view(shot, t, roofed) {
      if (shot === 0) { const k = span(t, .5, 3.5); return { site: true, eye: move([20, 30, 116], [17, 26, 110], k), look: move([-6, 17, 20], [-5, 20, 20], k), fov: 54 }; }
      if (shot === 1) { const k = span(t, 3.5, 5.9); return { site: true, eye: move([1.4, 1.05, 99], [1, 1.25, 105], k * k), look: move([.4, 4.4, 60], [.2, 3.6, 70], k), fov: 50, roll: .03 * k, shake: .02 + .13 * k * k }; }
      if (shot === 2) { const k = span(t, 5.9, 7.9); return { site: true, eye: [-4.4, 3.1, mix(58.9, 65, k)], look: [1.5, 3.1, mix(58.6, 64.4, k)], fov: 47 }; }
      if (shot === 3) {
        const k = cine(span(t, 7.9, 10.4));
        return roofed ? { eye: move([-5, 0, 3.9], [-4.4, 0, 3.6], k), look: [1, 0, 1], fov: 62 } : { eye: move([-13, 2.3, 13.5], [-7.2, -2.4, 8.6], k), look: move([1.5, 0, 0], [.4, 0, .9], k), fov: 46 };
      }
      if (shot === 4) { const k = span(t, 10.4, 11.3); return { eye: move([2.5, 1.35, 1.35], [2, 1.15, 1.45], k), look: [-.4, -.1, 1.72], fov: 44 }; }
      // The gun is lit between two pictures, close on its mouth: seen from further off it was suddenly just there.
      if (shot === 5) { const k = out(span(t, 11.3, 12.2)); return { eye: move([2.1, -.85, 1.5], [1.85, -.6, 1.5], k), look: [.45, .12, 1.46], fov: 38 }; }
      const k = out(span(t, 12.2, 14.9));
      return roofed ? { eye: move([-3.6, 1.6, 3.7], [-4.4, 1.6, 3.9], k), look: [1.5, 0, 1], fov: 64, shake: .02 } : { eye: move([-5.2, -1.7, 6.6], [-12.5, -3, 14], k), look: move([.8, 0, .9], [.6, 0, 0], k), fov: 50, shake: .02 };
    },
    marks: [[3.9, "burst", [9, 10]], [4.4, "level", .85], [4.6, "burst", [7, 8]], [4.6, "level", .74], [5.2, "level", .6], [5.9, "level", .8], [6.7, "burst", [5, 6]], [10.4, "dark"], [11.3, "pilot", 8]],
    sounds: [[.5, "amb_wind", .6], [1.4, "cine_hover", .4], [3.5, "amb_dust", .6], [3.9, "hit_glass", .5, -.3], [4.6, "hit_glass", .6, .3], [4.7, "warden_move", .7], [5.9, "warden_loop", .6], [6.7, "hit_glass", .4, .4], [7, "cloth", .3], [8, "cine_hover", .6, -.2], [9, "seraph_loop", .35, .3], [10.4, "slow_in", .3],
      [11.2, "flame_ignite", .4], [11.3, "flame_pilot", .6], [12.3, "flame_roar", 1], [13, "warden_reel", .5, -.4], [13.5, "warden_reel", .4, .4, .85]],
    drones(t) {
      if (t < 3.5) return { at: [] };
      if (t < 5.9) { const r = front(t), lead = Math.min(100.4, r + mix(-7, 5, span(t, 4.4, 5.6))); return { site: true, at: [[1.5, lead], [-5.6, Math.min(97, r + mix(-9, 1.5, span(t, 4.4, 5.8)))], [7, Math.min(95.5, r + mix(-10, .5, span(t, 4.5, 5.8)))]] }; }
      if (t < 7.9) return { site: true, at: [[1.5, mix(58.4, 64.7, span(t, 5.9, 7.9))]] };
      if (t < 12.2) { const k = cine(span(t, 7.9, 10.4)); return { at: ring(mix(14.5, 5.4, k), k * .5) }; }
      return { at: ring(mix(5.4, 10.5, out(span(t, 12.5, 14.3))), .5) }; // the fire is what they give way to
    },
    dark(t) {
      if (t < 3.5) return { reach: front(t), height: 62, shadow: 60, day: [.95, 1, 1.05] };
      if (t < 5.9) return { reach: front(t), height: 24, shadow: 26, day: [.62, .67, .72] };
      if (t < 7.9) return { reach: front(t), height: 7.5, shadow: 1, day: [.7, .76, .82] };
      if (t < 10.4) return { ring: true, reach: mix(15, 2.1, cine(span(t, 7.9, 10.4))), height: 4.6, shadow: 3.5, day: [.6, .66, .72] };
      if (t < 12.2) return { ring: true, reach: 4.4, height: 7, shadow: 2.5, day: [.16, .2, .26] }; // night now: what is in it lights it
      return { ring: true, reach: mix(3.4, 11.5, out(span(t, 12.4, 14.4))), height: 4.2, shadow: 1.5, day: [1.5, .52, .13].map(x => x * span(t, 12.3, 12.7)) as Spot };
    },
    key: t => t > 5.9 && t < 7.9 ? { site: true, at: [-1.6, 4.4, mix(62.2, 68.4, span(t, 5.9, 7.9))], color: 0xb9cbe0, power: 75 } : t > 10.4 && t < 11.3 ? { at: [2, 1.6, 2.2], color: 0x8fb4e0, power: 9 } : null,
    turn: t => 2.15 * Math.PI * (1 - (1 - span(t, 12.45, 14.7)) ** 1.35),
    fire: t => t < 12.25 ? null : { throttle: span(t, 12.25, 12.5), down: .2 },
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

/** A flash as the eye gets it: a stroke, a dip, a second stroke that dies slowly (seconds since it struck). */
export const flashAt = (s: number) => s < 0 || s > .8 ? 0 : s < .05 ? s / .05 : s < .12 ? 1 : s < .18 ? .25 : s < .3 ? .9 : .9 * (1 - (s - .3) / .5) ** 1.6;
