// modules/flame_jet.ts — the blackout incinerator's fire: stream, impact,
// residue, burning enemies, pilot light, and the one shared fire light.
// ─────────────────────────────────────────────────────────────────────────────
// WHY THIS IS A MODULE
// The jet is the one effect in the game that cannot be judged from a still: it
// only reads as a stream because many frames of particles coexist, and the game
// takes ~40 s to boot to a blackout wave. So the fire lives here, and
// `src/fx_lab.html` drives the exact same code against the exact same particle
// system. Tune in the lab, in seconds, from any angle; the game gets the result
// for free because there is only one copy. EVERY fire number is in
// FLAMETHROWER_CONFIG below — particle_fx.ts holds no flame presets.
//
// HOW THE STREAM IS BUILT
// Particles are real projectiles: born AT the muzzle, thrown along the aim at
// ~25 m/s, slowed by drag. Everything that makes it read as a flamethrower
// falls out of that one decision:
//   • young particles are near the nozzle, small, fast and hot → a narrow core;
//   • old particles are far out, slow, big, cooler and churned by turbulence
//     that grows with age → the stream widens and breaks up downstream;
//   • drag bunches the slow tail up → billowing at the end, not at the gun;
//   • swinging the gun bends the stream like a hose, because fuel already in
//     the air keeps its heading. The nozzle stays attached because every frame
//     spawns at the CURRENT muzzle, spread across the frame (see `emit`).
// The previous version SEEDED particles at their final positions along the ray,
// barely moving. Nothing travelled, so it read as a cloud boiling in place, and
// from a camera 2 m behind the nozzle the whole depth stacked into a white ball.
//
// One emitter, several visibility windows. Smoke and embers are launched from
// the nozzle WITH the flame but stay invisible (`fadeInAt`) until they are
// downstream. So smoke only ever appears where the flame is cooling, and it
// stays consistent however the gun moves — no second emitter guessing where
// "downstream" currently is.
//
// Surfaces cost nothing per particle: at spawn, each particle gets the age at
// which it will have covered the distance to the surface the jet is aimed at
// (closed-form under linear drag). At that age it stalls and gutters out
// against the surface, and the separate impact emitter supplies the splash.
//
// Draw calls: 0 of its own. Everything renders in particle_fx's two layers.
// Lights: 0 of its own. The game re-purposes its permanent gunFlash light with
// `lightSample()` (see the light-count invariant in CLAUDE.md).

import { BURN_SIDES, createBurnMarks, type BurnMark } from "./burn_marks";

export interface Vec3 { x: number; y: number; z: number; }

export interface FlameJetFrame {
  /** Muzzle position in world space (read from the weapon's world transform). */
  origin: Vec3;
  /** Unit vector from the muzzle toward the aim point. */
  dir: Vec3;
  /** Metres from the muzzle to the aim point / first surface. */
  reach: number;
  /** True when `reach` ends on a surface (the stream stalls there); false when
   *  the throw ends in open air. */
  surface?: boolean;
  /** Trigger output, 0..1. Drives rate, throw pressure and light. */
  throttle: number;
  /** Real seconds since the last emit. */
  dt: number;
  /** Monotonic seconds — drives the pressure throb and light flicker. */
  time: number;
}

/** Where to put the single shared fire light this frame, and how bright. */
export interface FlameLightSample {
  x: number; y: number; z: number;
  intensity: number;
  /** 0..1 flicker value, for anything that wants to follow the same pulse. */
  flicker: number;
}

export type FireQuality = "low" | "medium" | "high";

/** Particle tags, for live-count diagnostics (particleFX.tagCount). */
export const FLAME_TAG = { core: 1, flame: 2, smoke: 3, ember: 4, impact: 5, residue: 6, burn: 7 } as const;

// ─────────────────────────────────────────────────────────────────────────────
// FLAMETHROWER_CONFIG — the only place fire is tuned. World units are metres.
// Live-tune in the lab with __fxLab.set({ flame: { speed: [20, 26] } }).
//
// Stream geometry is DERIVED, not set:
//   length ≈ speed / drag × (1 − e^(−drag × life))       (linear drag)
//   width  ≈ spread × length + particle size at death + turbulence
// So: longer throw → raise `speed` or lower `drag`; wider → `spread` or
// `size[1]`; more ragged downstream → `turbulence`.
// ─────────────────────────────────────────────────────────────────────────────
export const FLAMETHROWER_CONFIG = {
  /** Metres of usable throw: the aim ray-cast and damage cone reach this far. */
  range: 17,

  /** Live-particle budgets per quality tier. Spawn rates are derived as
   *  budget / mean life, so these ARE the steady-state counts in open air
   *  (fewer when the stream is cut short by a wall). */
  quality: {
    low:    { flames: 54, core: 16, smoke: 6,  embers: 12, residuePatches: 8,  impactRate: 6 },
    medium: { flames: 76, core: 20, smoke: 10, embers: 30, residuePatches: 14, impactRate: 8 },
    high:   { flames: 115, core: 34, smoke: 16, embers: 60, residuePatches: 22, impactRate: 10 },
  } as Record<FireQuality, { flames: number; core: number; smoke: number; embers: number; residuePatches: number; impactRate: number }>,

  /** Shared stream behaviour. */
  stream: {
    /** Share of the flame budget spent on billows (the rest is stream). */
    billowShare: 0.34,
    /** Fraction of the muzzle's own velocity the fuel inherits, and its cap
     *  (m/s). Walking forward then does not outrun your own fire. */
    inherit: 0.6,
    inheritMax: 8,
    /** A muzzle jump larger than this (m) between frames is a teleport/respawn,
     *  not motion: no interpolation and no inherited velocity. */
    teleport: 1.5,
    /** Fuel-pressure throb on throw speed, ± fraction. */
    pressure: 0.05,
    /** Throw speed at zero throttle, as a fraction (the stream shortens as the
     *  trigger is released instead of cutting off at full length). */
    minPressure: 0.55,
    /** Stall this far short of a surface, so sprites are not half inside it. */
    wallGap: 0.35,
    /** Per-frame cap per component, so one long frame cannot dump a burst. */
    maxPerFrame: 24,
  },

  /** A. Hot core: short, narrow, near white, fastest. Ends ~15–20% out. */
  core: {
    speed: [27, 31] as [number, number],
    /** Direction jitter, radians (≈ gaussian, so this is a soft half-angle). */
    spread: 0.018,
    rise: 0,
    /** Nozzle radius, metres. */
    radius: 0.015,
    particle: {
      layer: "add" as const, shape: 12, life: [0.09, 0.14] as [number, number],
      size: [0.2, 0.62] as [number, number], clip: [0.02, 0.2] as [number, number],
      heat: [1.25, 1.0] as [number, number], gain: 1.7, stretch: 2.6,
      color: [0xffc850, 0xff6a18] as [number, number],
      alpha: 0.8, gravity: 0, drag: 1.0, attack: 0,
      occlusion: 0.5, cutKeep: 0, cutLife: 0.3, tag: FLAME_TAG.core,
    },
  },

  /** B. Main stream: burning fuel drawn out along its flight, the dominant layer. */
  flame: {
    speed: [25, 31] as [number, number],
    spread: 0.12,
    /** Upward bias on the throw direction. 0: pressurised fuel flies flat;
     *  any lift reads as a campfire column from the over-shoulder camera. */
    rise: 0,
    radius: 0.03,
    particle: {
      layer: "add" as const, shape: 12, life: [0.7, 1.0] as [number, number],
      size: [0.42, 3.4] as [number, number],
      /** Ease-out growth: the stream opens up within a few metres of the
       *  nozzle, then settles. */
      sizePow: 0.62,
      /** The part of the simulation where fuel is burning; the soot it turns
       *  into belongs to the billows. */
      clip: [0.04, 0.56] as [number, number],
      heat: [1.18, 1.06] as [number, number], gain: 1.25, stretch: 1.7,
      color: [0xffa030, 0x640e03] as [number, number], colorMid: 0xff5a10,
      // Barely buoyant: the jet stays on its line and only the dying tail
      // (billows, smoke) rises.
      alpha: 0.95, gravity: -1.4, drag: 1.35, attack: 0.03,
      // Near-full occlusion keeps the colour in the game's HDR composer, where
      // additive flames sum past 1 and wash to peach-white. See Preset.occlusion.
      occlusion: 0.85, cutKeep: 0.12, cutLife: 0.5, tag: FLAME_TAG.flame,
    },
  },

  /** B'. Billows: slower rolling fireballs that appear once the stream has opened
   *  up, and burn out into soot. They fill the turbulent body and its top edge. */
  billow: {
    speed: [21, 28] as [number, number],
    spread: 0.15,
    rise: 0.01,
    radius: 0.05,
    particle: {
      layer: "add" as const, shape: 12, life: [0.75, 1.15] as [number, number],
      size: [0.5, 4.4] as [number, number], sizePow: 0.75, clip: [0.04, 0.86] as [number, number],
      heat: [1.16, 1.06] as [number, number], gain: 1.1,
      color: [0xffa020, 0x4a0e03] as [number, number], colorMid: 0xe73a0c,
      alpha: 0.85, gravity: -3.4, drag: 1.6, attack: 0.1, fadeInAt: 0.09,
      occlusion: 0.9, cutKeep: 0.12, cutLife: 0.6, tag: FLAME_TAG.flame,
    },
  },

  /** Turbulence acceleration (m/s²) per component, scaled by each particle's
   *  life fraction — smooth at the nozzle, churning downstream. */
  turbulence: { core: 0, flame: 34, billow: 42, smoke: 10, embers: 22 },

  /** C. Smoke: slower than flame, so it lags; invisible until ~6 m out; rises. */
  smoke: {
    speed: [15, 21] as [number, number],
    spread: 0.16,
    rise: 0.04,
    radius: 0.05,
    particle: {
      layer: "alpha" as const, shape: 14, life: [1.3, 2.0] as [number, number],
      size: [0.6, 3.8] as [number, number], clip: [0.5, 0.96] as [number, number],
      // Warm grey, as if lit by the fire under it: true soot black is
      // invisible against a blackout sky.
      color: [0x5c4c42, 0x1c1816] as [number, number], colorMid: 0x3a302a,
      alpha: 0.5, gravity: -1.8, drag: 1.9, attack: 0.18, fadeInAt: 0.36,
      cutKeep: 0.1, cutLife: 1, tag: FLAME_TAG.smoke,
    },
  },

  /** D. Embers: cheap bright points that break away, drift up and linger. */
  embers: {
    speed: [16, 26] as [number, number],
    spread: 0.2,
    rise: 0.05,
    radius: 0.05,
    particle: {
      // Streaks, not dots: a glowing fleck in fast gas smears along its path.
      layer: "add" as const, shape: 1, life: [0.7, 1.5] as [number, number],
      size: [0.26, 0.1] as [number, number],
      color: [0xffe2a6, 0xff3a06] as [number, number], colorMid: 0xffa040,
      alpha: 1, gravity: -1.6, drag: 1.7, attack: 0.05, fadeInAt: 0.1,
      cutKeep: -0.25, cutLife: 0.7, tag: FLAME_TAG.ember,
    },
  },

  /** The one fire light (the game's permanent gunFlash, re-purposed). */
  lighting: {
    color: 0xff7a26,
    distance: 28,
    /** Peak intensity at full throttle. Never casts shadows. Cutscenes and the lab use this. */
    intensity: 55,
    /** In play the light must carry past the stream itself: the blackout's fill (hemisphere 2.4)
     *  out-lit the bare 55 beyond about 5 m, so the fire lit only the gun. */
    playGain: 2.1,
    /** Highest intensity in play (the shared light's bullet-flash cap is lower). */
    playMax: 150,
    /** Metres down the stream the light sits (clamped to 45% of reach). */
    along: 3.0,
    lift: 0.2,
    /** ± flicker fraction. Slow and irregular (about 2 to 8 times a second), as a real
     *  flame breathes; fast swings read as strobing, a fast small one as nothing. */
    flicker: 0.24,
    /** How far (m) the light wanders with the flicker, so lit ground moves softly. */
    sway: 0.14,
    /** Tone-mapping exposure lift at full throttle (game only). Keep small:
     *  exposure lifts the fire itself too, and that is what whites it out. */
    exposureBump: 0.07,
  },

  /** The light thrown by fire that is already out of the jet: burning fuel on the ground and
   *  walls, and burning bodies. No real lights (see the light-count invariant): ArenaPost adds
   *  it in its last pass from up to FIRE_LIGHTS points, read off the scene's depth. */
  aftermath: {
    color: 0xff7a2c,
    /** Strength of a fully burning patch, and of a burning body. */
    patch: 3.0,
    body: 2.4,
    /** Patches closer than this (m) are one light. */
    merge: 2.6,
    /** Metres above the surface the light sits: the middle of the flames standing on it. */
    lift: 0.55,
    /** How fast it falls off (1 / (1 + d² · fall)) and where it is gone (m). */
    fall: 0.32,
    reach: 7.5,
    /** ± flicker, slow and uneven, each fire on its own. */
    flicker: 0.28,
  },

  /** Where the stream hits a surface: a splash thrown along the reflected jet,
   *  distinct from the stream itself. Bursts/second come from `quality`. */
  impact: {
    /** Fade the splash in over this many metres so point-blank fire is not
     *  a screen-filling flash. */
    nearFade: 4,
    effect: [["flameSplash", 1], ["flameCrawl", 1], ["flameImpactEmber", 1], ["flameImpactSmoke", 0.35]] as Array<[string, number]>,
    presets: {
      // The fireball rolling back off the surface.
      flameSplash: {
        layer: "add" as const, shape: 12, signature: true, count: 1,
        speed: [0.5, 1.4] as [number, number], life: [0.45, 0.7] as [number, number],
        size: [0.9, 3.0] as [number, number], sizePow: 0.5, clip: [0.02, 0.8] as [number, number],
        heat: [1.1, 0.95] as [number, number], gain: 1.1, color: [0xffbe44, 0xc93407] as [number, number],
        alpha: 0.85, gravity: -2.2, drag: 3, attack: 0.05, jitter: 0.2, rise: 0.1, occlusion: 0.85, tag: FLAME_TAG.impact,
      },
      // Burning fuel running outward across it.
      flameCrawl: {
        layer: "add" as const, shape: 12, count: 2,
        speed: [3, 7] as [number, number], spread: 1, life: [0.35, 0.65] as [number, number],
        size: [0.35, 1.5] as [number, number], sizePow: 0.6, clip: [0.04, 0.6] as [number, number], stretch: 1.5,
        heat: [1.1, 0.9] as [number, number], color: [0xffae32, 0xba2b08] as [number, number],
        alpha: 0.85, gravity: -2.2, drag: 3.2, attack: 0.06, jitter: 0.06, rise: 0.2, occlusion: 0.85, tag: FLAME_TAG.impact,
      },
      flameImpactEmber: {
        layer: "add" as const, shape: 1, count: 3, speed: [2, 7] as [number, number],
        spread: 0.8, life: [0.5, 1.2] as [number, number], size: [0.24, 0.08] as [number, number],
        color: [0xffd28a, 0xff3205] as [number, number], alpha: 1,
        gravity: 1.5, drag: 1.4, hard: 2.4, attack: 0.03, jitter: 0.06, rise: 0.4, bounce: 0.3, tag: FLAME_TAG.impact,
      },
      flameImpactSmoke: {
        layer: "alpha" as const, shape: 14, count: 1, speed: [0.5, 1.4] as [number, number],
        spread: 0.9, life: [1.0, 1.9] as [number, number], size: [0.9, 3.6] as [number, number], clip: [0.45, 0.96] as [number, number],
        color: [0x4a3e39, 0x1c1715] as [number, number], alpha: 0.45,
        gravity: -2.1, drag: 2.8, attack: 0.3, jitter: 0.26, rise: 1.15, tag: FLAME_TAG.impact,
      },
    },
  },

  /** Burning fuel left where the jet lands: a mark on the surface itself
   *  (burn_marks.ts: crawling fire, glow, soot, embers) with flames standing in
   *  it. Pooled patches, no lights; the number burning at once per tier is
   *  quality.residuePatches. Never on ceilings. */
  residue: {
    /** [min,max] seconds a patch keeps burning after the jet last touched it. */
    life: [4, 6.5] as [number, number],
    /** Seconds the soot stays, and the embers in it glow, once the fire is out. */
    soot: 22,
    ember: 5,
    /** Seconds a new patch takes to spread to its full size. */
    grow: 0.5,
    /** Radius of a patch, metres. */
    size: [1.05, 1.5] as [number, number],
    /** Hits closer than this (m) feed an existing patch instead of starting one. */
    merge: 0.95,
    /** New flames per second per patch at full strength. */
    rate: 6,
    /** Patches share the flames of this many: a lone one burns up to twice as
     *  thick, a floor full of them thinner each. */
    fullRatePatches: 20,
    /** What each new flame brings along, as a chance. */
    emberChance: 0.45,
    smokeChance: 0.16,
    presets: {
      // Ground: wide, ragged lines of fire that overlap into one another.
      flameBed: {
        layer: "add" as const, shape: 15, life: [0.8, 1.5] as [number, number], size: [2.1, 2.7] as [number, number],
        heat: [1.12, 0.98] as [number, number], gain: 1.05,
        color: [0xffb44a, 0xb82606] as [number, number], alpha: 0.95,
        gravity: 0, drag: 3, attack: 0.22, occlusion: 0.75, tag: FLAME_TAG.residue,
      },
      // Walls and props: fire clinging to the face, with no base line.
      flameWallLick: {
        layer: "add" as const, shape: 16, life: [0.6, 1.1] as [number, number], size: [2.3, 3.0] as [number, number],
        heat: [1.1, 0.92] as [number, number],
        color: [0xffb44a, 0xb82606] as [number, number], alpha: 0.9,
        gravity: -0.5, drag: 2, attack: 0.25, occlusion: 0.7, tag: FLAME_TAG.residue,
      },
      flameResidueEmber: {
        layer: "add" as const, shape: 1, life: [0.7, 1.6] as [number, number], size: [0.16, 0.05] as [number, number],
        color: [0xffd28a, 0xff3205] as [number, number], alpha: 1,
        gravity: -1.3, drag: 1.2, attack: 0.06, turb: 9, tag: FLAME_TAG.residue,
      },
      flameResidueSmoke: {
        layer: "alpha" as const, shape: 14, life: [1.6, 2.6] as [number, number],
        size: [0.9, 3.4] as [number, number], clip: [0.45, 0.96] as [number, number],
        color: [0x4a3e39, 0x1c1715] as [number, number], alpha: 0.32,
        gravity: -1.6, drag: 1.6, attack: 0.3, tag: FLAME_TAG.residue,
      },
    },
  },

  /** Something on fire: an enemy (the game picks points along its limbs) or the
   *  lab's dummy. Flames are born on the body and carried along with it. */
  burn: {
    /** Flames per second on a man-sized body. */
    rate: 44,
    /** Share of the body's own velocity a flame keeps. */
    follow: 0.95,
    emberChance: 0.3,
    smokeChance: 0.14,
    /** For small fires that are not a body (the cutscene's smouldering nozzle). */
    effect: [["flameBody", 0.55], ["flameBodyEmber", 0.5], ["flameBodySmoke", 0.2]] as Array<[string, number]>,
    presets: {
      flameBody: {
        layer: "add" as const, shape: 16, count: 1, speed: [0.2, 0.5] as [number, number],
        life: [0.5, 0.9] as [number, number], size: [1.15, 1.6] as [number, number],
        heat: [1.12, 0.92] as [number, number], color: [0xff9a24, 0xa81603] as [number, number], alpha: 0.9,
        // Barely rises: the simulation inside the sprite does the climbing.
        gravity: 0, drag: 0.15, attack: 0.22, occlusion: 0.65, tag: FLAME_TAG.burn,
      },
      // The light the fire throws on the body: a soft halo, not a real light.
      flameBodyGlow: {
        layer: "add" as const, shape: 0, life: [0.25, 0.4] as [number, number], size: [1.6, 2.1] as [number, number],
        color: [0xff7a26, 0xc93407] as [number, number], alpha: 0.12,
        gravity: 0, drag: 0.4, hard: 2, attack: 0.4, tag: FLAME_TAG.burn,
      },
      flameBodyEmber: {
        layer: "add" as const, shape: 1, count: 1, speed: [1.8, 4.2] as [number, number], spread: 0.5,
        life: [0.5, 1.2] as [number, number], size: [0.18, 0.05] as [number, number],
        color: [0xffd28a, 0xff3205] as [number, number], alpha: 1,
        gravity: -1.3, drag: 1.3, attack: 0.06, jitter: 0.3, rise: 0.4, turb: 9, tag: FLAME_TAG.burn,
      },
      flameBodySmoke: {
        layer: "alpha" as const, shape: 14, count: 1, speed: [0.5, 1.4] as [number, number], spread: 0.9,
        life: [1.0, 1.9] as [number, number], size: [0.7, 2.7] as [number, number], clip: [0.45, 0.96] as [number, number],
        color: [0x4a3e39, 0x1c1715] as [number, number], alpha: 0.4,
        gravity: -2.1, drag: 2.2, attack: 0.3, jitter: 0.26, rise: 1.15, tag: FLAME_TAG.burn,
      },
    },
  },

  /** The idle pilot light at the nozzle while the incinerator is out. */
  pilot: {
    effect: [["flamePilot", 1]] as Array<[string, number]>,
    presets: {
      flamePilot: {
        layer: "add" as const, shape: 6, count: 1, speed: [1.2, 2.6] as [number, number], spread: 0.3,
        life: [0.05, 0.1] as [number, number], size: [0.09, 0.02] as [number, number],
        color: [0xdff2ff, 0x59a8ff] as [number, number], alpha: 0.85,
        gravity: -0.4, drag: 5, hard: 2.2, attack: 0, jitter: 0.012, rise: 0,
      },
    },
  },
};

type StreamPart = "core" | "flame" | "billow" | "smoke" | "embers";
/** Preset names the stream spawns, one per component. */
const STREAM_PRESET: Record<StreamPart, string> = {
  core: "flameStreamCore", flame: "flameStream", billow: "flameStreamBillow",
  smoke: "flameStreamSmoke", embers: "flameStreamEmber",
};
const STREAM_PARTS: StreamPart[] = ["core", "flame", "billow", "smoke", "embers"];

/** Closed-form age at which a particle launched at `v` under linear drag `k`
 *  has covered `d` metres; 0 when it never gets that far. */
function ageAtDistance(v: number, k: number, d: number): number {
  if (d <= 0) return 1e-4;
  if (k <= 1e-4) return d / v;
  const x = (d * k) / v;
  return x >= 0.999 ? 0 : -Math.log(1 - x) / k;
}

export interface FlameJetOptions {
  quality?: FireQuality;
  /** Scene for the marks fire leaves on surfaces; without it there are none
   *  (the WebGPU backend cannot compile their shader). */
  scene?: any;
  /** Is there surface at this point, facing along the normal? Keeps a patch from
   *  hanging past the edge of a crate. Asked a few times per new patch. */
  hasSurface?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => boolean;
}

/** Distances along each side at which a patch asks for surface, far to near. */
const REACH_STEPS = [1.3, 0.65];
const REACH_FULL = 9;       // nothing cuts it off
const REACH_NONE = 0.35;
/** hasSurface calls allowed per frame, across all patches. */
const PROBES_PER_FRAME = 2;

/**
 * Build the fire bound to one particle system. `THREE` is passed in (this
 * module is loaded by both entry points and by the lab, which must all share
 * one THREE instance).
 */
export function createFlameJet(THREE: any, particleFX: any, opts: FlameJetOptions = {}) {
  const C = FLAMETHROWER_CONFIG;
  let quality: FireQuality = opts.quality && C.quality[opts.quality] ? opts.quality : "high";

  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const emitDir = new THREE.Vector3();

  // Emitter state. All scalars / preallocated: emit() allocates nothing.
  const last = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1, valid: false };
  const acc: Record<StreamPart, number> = { core: 0, flame: 0, billow: 0, smoke: 0, embers: 0 };
  const rate: Record<StreamPart, number> = { core: 0, flame: 0, billow: 0, smoke: 0, embers: 0 };
  let lastDt = 1 / 60;
  let impactAcc = 0;
  const lastFrame = { reach: 0, surface: false, speed: 0 };

  /** (Re-)register every fire preset and effect, and derive spawn rates. Call
   *  after editing FLAMETHROWER_CONFIG at runtime (the lab's set() does). */
  function applyConfig(): void {
    if (!particleFX?.definePreset) return;
    for (const part of STREAM_PARTS) {
      particleFX.definePreset(STREAM_PRESET[part], {
        ...C[part].particle,
        turb: C.turbulence[part] ?? 0,
        // spawn() supplies velocity and position; these only matter to emit().
        count: 1, spread: 0, jitter: 0, rise: 0,
      });
    }
    for (const group of [C.impact, C.residue, C.burn, C.pilot]) {
      for (const [name, preset] of Object.entries(group.presets)) particleFX.definePreset(name, preset);
    }
    particleFX.defineEffect("flameWall", C.impact.effect);
    particleFX.defineEffect("flameBurn", C.burn.effect);
    particleFX.defineEffect("flamePilotLight", C.pilot.effect);
    deriveRates();
  }

  function deriveRates(): void {
    const q = C.quality[quality];
    const meanLife = (p: StreamPart) => (C[p].particle.life[0] + C[p].particle.life[1]) / 2;
    const share = C.stream.billowShare;
    rate.core = q.core / meanLife("core");
    rate.flame = (q.flames * (1 - share)) / meanLife("flame");
    rate.billow = (q.flames * share) / meanLife("billow");
    rate.smoke = q.smoke / meanLife("smoke");
    rate.embers = q.embers / meanLife("embers");
  }

  function setQuality(q: FireQuality): FireQuality {
    if (C.quality[q]) { quality = q; deriveRates(); }
    return quality;
  }

  // ── Residue patches: fuel that keeps burning where the jet landed ──────────
  // Flat pool of plain objects, allocated once. A patch burns (life > 0), then
  // stays as cooling soot until that has faded or the slot is needed.
  interface Patch extends BurnMark {
    bx: number; by: number; bz: number;
    life: number; maxLife: number;
    strength: number; accum: number;
    /** Full radius; `size` grows towards it. */
    fullSize: number;
    /** Where each side's reach is heading, and how many probes are done. */
    target: Float32Array; probed: number;
  }
  const burningCap = Math.max(...Object.values(C.quality).map((q) => q.residuePatches));
  const patches: Patch[] = [];
  for (let i = 0; i < burningCap * 2; i++) patches.push({
    x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, ax: 1, ay: 0, az: 0, bx: 0, by: 0, bz: 1,
    life: 0, maxLife: 1, strength: 0, accum: 0, size: 0, fullSize: 1, level: 0, ember: 0, soot: 0,
    reach: new Float32Array(BURN_SIDES), target: new Float32Array(BURN_SIDES), probed: 0,
  });
  const visible = (p: Patch) => p.life > 0 || p.soot > 0;
  const marks = opts.scene ? createBurnMarks(THREE, opts.scene, patches.length) : null;

  function deposit(point: Vec3, normal: Vec3, strength: number): void {
    // Fuel does not stay on a ceiling.
    if (normal.y < -0.5) return;
    const cap = C.quality[quality].residuePatches;
    if (cap <= 0) return;
    const [lo, hi] = C.residue.life;
    const life = lo + Math.random() * (hi - lo);
    const merge2 = C.residue.merge * C.residue.merge;
    let slot: Patch = patches[0];
    let slotScore = Infinity;
    let dying: Patch | null = null;
    let burning = 0;
    for (const p of patches) {
      if (visible(p)) {
        const dx = p.x - point.x, dy = p.y - point.y, dz = p.z - point.z;
        if (dx * dx + dy * dy + dz * dz < merge2 && p.nx * normal.x + p.ny * normal.y + p.nz * normal.z > 0.7) {
          // Still being hosed (or relit): keep it burning and let it build up.
          p.life = Math.max(p.life, life);
          p.maxLife = p.life;
          p.strength = Math.min(1, Math.max(p.strength, strength) + 0.04);
          return;
        }
      }
      if (p.life > 0) {
        burning++;
        if (!dying || p.life < dying.life) dying = p;
      }
      // Take an empty slot, else the most faded soot, else the weakest fire.
      const score = p.life > 0 ? 100 + p.life : p.soot;
      if (score < slotScore) { slotScore = score; slot = p; }
    }
    // Over budget: the oldest fire goes out early, but it still cools down.
    if (burning >= cap && dying && dying !== slot) dying.life = 1e-3;
    const p = slot;
    p.x = point.x; p.y = point.y; p.z = point.z;
    p.nx = normal.x; p.ny = normal.y; p.nz = normal.z;
    // Tangent basis: anything not parallel to the normal, crossed twice. On a
    // wall this makes `a` horizontal and `b` straight up.
    const rx = Math.abs(normal.y) < 0.9 ? 0 : 1, ry = Math.abs(normal.y) < 0.9 ? 1 : 0;
    let ax = ry * normal.z, ay = -rx * normal.z, az = rx * normal.y - ry * normal.x;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    p.ax = ax; p.ay = ay; p.az = az;
    p.bx = normal.y * az - normal.z * ay;
    p.by = normal.z * ax - normal.x * az;
    p.bz = normal.x * ay - normal.y * ax;
    p.life = life; p.maxLife = life;
    p.strength = strength; p.accum = Math.random();
    p.fullSize = C.residue.size[0] + Math.random() * (C.residue.size[1] - C.residue.size[0]);
    p.size = 0.3; p.level = 0; p.ember = 0; p.soot = 0;
    p.probed = opts.hasSurface ? 0 : BURN_SIDES;
    p.target.fill(opts.hasSurface ? REACH_NONE : REACH_FULL);
    p.reach.set(p.target);
  }

  /** Measure one more side of a patch. */
  function probe(p: Patch): void {
    const side = p.probed++;
    const turn = (side / BURN_SIDES) * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
    for (let k = 0; k < REACH_STEPS.length; k++) {
      const d = REACH_STEPS[k];
      if (opts.hasSurface!(p.x + (p.ax * c + p.bx * s) * d, p.y + (p.ay * c + p.by * s) * d, p.z + (p.az * c + p.bz * s) * d, p.nx, p.ny, p.nz)) {
        p.target[side] = k === 0 ? REACH_FULL : d + 0.1;
        return;
      }
    }
  }

  /** One new flame on a patch, big in the middle and small at the edge. */
  function growFlame(p: Patch, level: number): void {
    const R = C.residue;
    const side = Math.random() * BURN_SIDES, turn = (side / BURN_SIDES) * Math.PI * 2;
    const c = Math.cos(turn), s = Math.sin(turn);
    const lo = Math.floor(side) % BURN_SIDES, hi = (lo + 1) % BURN_SIDES;
    const out = Math.sqrt(Math.random());
    const d = out * Math.min(p.size * 0.85, Math.min(p.reach[lo], p.reach[hi]) * 0.8);
    const ground = p.ny > 0.5;
    // Flames face the camera, so on a wall they need room or half of each one is
    // buried in it. On the ground they stand right on it.
    const lift = ground ? 0 : 0.2 + Math.random() * 0.12;
    const x = p.x + (p.ax * c + p.bx * s) * d + p.nx * lift;
    const y = p.y + (p.ay * c + p.by * s) * d + p.ny * lift;
    const z = p.z + (p.az * c + p.bz * s) * d + p.nz * lift;
    // Mostly low fire with a tall tongue now and then: even heights read as a hedge.
    const tall = Math.random();
    const size = (1.25 - 0.6 * out) * (0.6 + 0.4 * tall + 0.75 * tall ** 5) * (0.45 + 0.55 * level) * (0.6 + 0.4 * p.size / p.fullSize);
    particleFX.spawn(ground ? "flameBed" : "flameWallLick", x, y, z, p.nx * 0.05, 0.02, p.nz * 0.05, 0, 0, size);
    if (Math.random() < R.emberChance) {
      particleFX.spawn("flameResidueEmber", x, y + 0.2, z,
        (Math.random() - 0.5) * 1.2 + p.nx * 0.4, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 1.2 + p.nz * 0.4);
    }
    if (Math.random() < R.smokeChance) {
      particleFX.spawn("flameResidueSmoke", x + p.nx * 0.3, y + 0.9 * size, z + p.nz * 0.3, p.nx * 0.3, 0.9, p.nz * 0.3);
    }
  }

  /**
   * Keep every residue patch burning, dying down over its remaining life. Call
   * every frame whether or not the trigger is held — that is the point of it.
   */
  function updateResidue(dt: number): void {
    if (!particleFX) return;
    const R = C.residue;
    const burning = residueCount();
    const rate = R.rate * Math.min(2, R.fullRatePatches / Math.max(1, burning));
    let probes = PROBES_PER_FRAME;
    for (const p of patches) {
      if (!visible(p)) continue;
      while (probes > 0 && p.probed < BURN_SIDES) { probe(p); probes--; }
      const ease = Math.min(1, dt * 7);
      for (let i = 0; i < BURN_SIDES; i++) p.reach[i] += (Math.min(p.target[i], 3) - p.reach[i]) * ease;
      if (p.life > 0) {
        p.life = Math.max(0, p.life - dt);
        // Burns steadily, then gutters out over the last part of its life.
        const want = p.strength * Math.min(1, p.life / p.maxLife / 0.6);
        p.level += (want - p.level) * Math.min(1, dt / R.grow * 2);
        p.size += (p.fullSize - p.size) * Math.min(1, dt / R.grow);
        p.soot = Math.min(1, p.soot + dt * 0.9);
        p.ember = Math.max(p.ember, p.level);
        // At most a few flames after a hitch, not a second's worth at once.
        p.accum = Math.min(3, p.accum + dt * rate * (0.35 + 0.65 * p.level));
        while (p.accum >= 1) { p.accum -= 1; growFlame(p, p.level); }
      } else {
        p.level = Math.max(0, p.level - dt * 1.5);
        p.ember = Math.max(0, p.ember - dt / R.ember);
        p.soot = Math.max(0, p.soot - dt / R.soot);
      }
    }
    marks?.update(patches, visible as any, dt);
  }

  /**
   * One new flame on a burning body, at a point on it. `size` is 1 for a torso
   * and smaller for limbs; the velocity is the body's own.
   */
  function emitBody(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 1): void {
    if (!particleFX) return;
    const B = C.burn;
    const k = B.follow;
    const s = size * (0.7 + Math.random() * 0.55);
    particleFX.spawn("flameBody", x, y, z, vx * k, vy * k + 0.12, vz * k, 0, 0, s);
    if (Math.random() < 0.3) particleFX.spawn("flameBodyGlow", x, y, z, vx * k, vy * k, vz * k, 0, 0, size);
    if (Math.random() < B.emberChance) {
      particleFX.spawn("flameBodyEmber", x, y + 0.2, z,
        vx * 0.4 + (Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 2, vz * 0.4 + (Math.random() - 0.5) * 1.6);
    }
    if (Math.random() < B.smokeChance) particleFX.spawn("flameBodySmoke", x, y + 0.6 * size, z, vx * 0.4, 1.1, vz * 0.4);
  }

  function clearResidue(): void {
    for (const p of patches) p.life = p.level = p.ember = p.soot = 0;
    marks?.update(patches, visible as any, 0);
  }

  /**
   * Burning patches gathered into at most `max` lights, strongest first: x, y, z and
   * strength in `out` (4 floats each). Returns how many. Soft, slow, uneven flicker per fire.
   */
  const fireIds = new Int32Array(64), firePow = new Float32Array(64);
  function fires(out: Float32Array, max: number, time: number): number {
    const A = C.aftermath, merge2 = A.merge * A.merge;
    let n = 0;
    for (let i = 0; i < patches.length; i++) {
      const p = patches[i];
      if (!(p.life > 0) || p.level < 0.02) continue;
      const power = p.level * (0.45 + 0.55 * p.size / Math.max(0.1, p.fullSize));
      const x = p.x + p.nx * A.lift, y = p.y + p.ny * A.lift + (p.ny > 0.5 ? 0 : 0.1), z = p.z + p.nz * A.lift;
      let joined = false;
      for (let k = 0; k < n; k++) {
        const o = k * 4, dx = out[o] - x, dy = out[o + 1] - y, dz = out[o + 2] - z;
        if (dx * dx + dy * dy + dz * dz < merge2) {
          const w = out[o + 3], t = w + power;
          out[o] = (out[o] * w + x * power) / t; out[o + 1] = (out[o + 1] * w + y * power) / t; out[o + 2] = (out[o + 2] * w + z * power) / t;
          // Two patches side by side are a bigger fire, not twice as bright a lamp.
          out[o + 3] = Math.max(w, power) + 0.45 * Math.min(w, power);
          fireIds[k] = Math.min(fireIds[k], i);
          joined = true; break;
        }
      }
      if (joined) continue;
      if (n < max) { const o = n * 4; out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = power; fireIds[n] = i; n++; continue; }
      // Full: replace the weakest if this one is stronger.
      let weak = 0;
      for (let k = 1; k < n; k++) if (out[k * 4 + 3] < out[weak * 4 + 3]) weak = k;
      if (out[weak * 4 + 3] < power) { const o = weak * 4; out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = power; fireIds[weak] = i; }
    }
    for (let k = 0; k < n; k++) {
      const ph = fireIds[k] * 2.17, t = time;
      const f = .5 * Math.sin(t * 12.3 + ph) + .3 * Math.sin(t * 21.1 + ph * 1.9) + .2 * Math.sin(t * 43.7 + ph * 3.1);
      firePow[k] = out[k * 4 + 3];
      out[k * 4 + 3] = firePow[k] * A.patch * (1 + A.flicker * f);
    }
    return n;
  }

  /** Patches still burning. */
  function residueCount(): number {
    let n = 0;
    for (const p of patches) if (p.life > 0) n++;
    return n;
  }

  // ── The stream ─────────────────────────────────────────────────────────────

  /** Trigger released / weapon gone: the next emit starts a fresh stream
   *  instead of interpolating from wherever the muzzle was last time. */
  function stop(): void {
    last.valid = false;
    for (const p of STREAM_PARTS) acc[p] = 0;
  }

  function emit(f: FlameJetFrame): void {
    if (!particleFX || f.throttle <= 0.001) { stop(); return; }
    const { origin, dir, throttle, time } = f;
    const S = C.stream;
    const dtRaw = Math.max(0, f.dt);
    // Rate integration is clamped so a hitch cannot dump a second of fuel.
    const dt = Math.min(dtRaw, 0.05);
    lastDt = dt;
    lastFrame.reach = f.reach;
    lastFrame.surface = !!f.surface;

    // Continuity with last frame: interpolate the nozzle across the frame, and
    // inherit the muzzle's own motion — unless it jumped (teleport/respawn).
    let prev = last.valid;
    let mvx = 0, mvy = 0, mvz = 0;
    if (prev) {
      const jx = origin.x - last.x, jy = origin.y - last.y, jz = origin.z - last.z;
      const jump = Math.hypot(jx, jy, jz);
      if (jump > S.teleport) prev = false;
      else if (dtRaw > 1e-4) {
        const sp = jump / dtRaw;
        const k = sp > S.inheritMax ? S.inheritMax / sp : 1;
        mvx = (jx / dtRaw) * k * S.inherit;
        mvy = (jy / dtRaw) * k * S.inherit;
        mvz = (jz / dtRaw) * k * S.inherit;
      }
    }

    // Orthonormal basis around the jet axis for spread and nozzle offsets.
    right.set(dir.z, 0, -dir.x);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, dir as any).normalize();

    // Fuel pressure throbs rather than running flat, and drops with throttle
    // so a released trigger shortens the throw instead of just thinning it.
    const pressure = 1 + S.pressure * (Math.sin(time * 17) + 0.6 * Math.sin(time * 6.3));
    const speedMul = pressure * (S.minPressure + (1 - S.minPressure) * throttle);
    const wallDist = f.surface ? f.reach - S.wallGap : -1;
    let fastest = 0;

    for (const part of STREAM_PARTS) {
      acc[part] += rate[part] * throttle * dt;
      let n = Math.floor(acc[part]);
      acc[part] -= n;
      if (n > S.maxPerFrame) n = S.maxPerFrame;
      if (n <= 0) continue;
      const comp = C[part];
      const name = STREAM_PRESET[part];
      const drag = comp.particle.drag;
      const [s0, s1] = comp.speed;
      for (let k = 0; k < n; k++) {
        // Stratified birth time within the frame: u = how long ago, as a
        // fraction of the frame. Positions and aim are interpolated to that
        // moment, so the stream is a continuous ribbon at any frame rate and
        // a fast swing leaves a smooth arc instead of stepped clumps.
        const u = (k + Math.random()) / n;
        const age = u * dtRaw;
        const ox = prev ? origin.x + (last.x - origin.x) * u : origin.x;
        const oy = prev ? origin.y + (last.y - origin.y) * u : origin.y;
        const oz = prev ? origin.z + (last.z - origin.z) * u : origin.z;
        // Soft (≈ gaussian) cone: the sum of two uniforms concentrates the
        // fuel on the axis and leaves a ragged fringe, unlike a hard cone.
        const jr = (Math.random() + Math.random() - 1) * comp.spread;
        const ju = (Math.random() + Math.random() - 1) * comp.spread + comp.rise;
        emitDir.set(
          (prev ? dir.x + (last.dx - dir.x) * u : dir.x) + right.x * jr + up.x * ju,
          (prev ? dir.y + (last.dy - dir.y) * u : dir.y) + right.y * jr + up.y * ju,
          (prev ? dir.z + (last.dz - dir.z) * u : dir.z) + right.z * jr + up.z * ju,
        ).normalize();
        const speed = (s0 + Math.random() * (s1 - s0)) * speedMul;
        if (speed > fastest) fastest = speed;
        const a = Math.random() * 6.2832, r = comp.radius * Math.sqrt(Math.random());
        const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
        const cut = wallDist > -1 ? ageAtDistance(speed, drag, wallDist) : 0;
        particleFX.spawn(name,
          ox + right.x * ca + up.x * sa,
          oy + right.y * ca + up.y * sa,
          oz + right.z * ca + up.z * sa,
          emitDir.x * speed + mvx, emitDir.y * speed + mvy, emitDir.z * speed + mvz,
          age, cut, 1);
      }
    }
    lastFrame.speed = fastest;

    last.x = origin.x; last.y = origin.y; last.z = origin.z;
    last.dx = dir.x; last.dy = dir.y; last.dz = dir.z;
    last.valid = true;
  }

  /**
   * Fire hitting a surface. Lives here rather than at the call site so the lab
   * shows exactly what the game shows. This is the IMPACT, separate from the
   * stream: the stream stalls against the surface on its own (spawn cutoff);
   * this adds a splash and leaves burning residue.
   *
   * The spray direction is the jet REFLECTED off the surface, not the surface
   * normal: burning fuel runs forward across the ground it lands on, and
   * emitting along the raw normal fountains it straight up, which turns the
   * whole weapon into a bonfire someone is standing behind.
   */
  function emitSurface(point: Vec3, normal: Vec3, dir: Vec3, throttle: number, distance = 99): void {
    if (!particleFX || throttle <= 0.001) return;
    // Aiming at your own feet puts the whole splash a metre from the camera,
    // where additively it whites out the screen. Fade it in over the first few
    // metres so point-blank fire is bright, not blinding.
    const near = Math.min(1, Math.max(0.15, distance / C.impact.nearFade));
    // Every contact leaves fuel burning there (see updateResidue) — before the
    // rate limit, so a sweep lays an unbroken trail instead of dotted patches.
    deposit(point, normal, throttle * near);
    impactAcc += C.quality[quality].impactRate * throttle * lastDt;
    if (impactAcc < 1) return;
    impactAcc -= Math.floor(impactAcc);
    const d = 2 * (dir.x * normal.x + dir.y * normal.y + dir.z * normal.z);
    emitDir.set(dir.x - normal.x * d, dir.y - normal.y * d, dir.z - normal.z * d)
      .normalize()
      .addScaledVector(normal as any, 0.35)
      .normalize();
    particleFX.emit("flameWall", point, emitDir, { intensity: throttle * 0.7 * near, scale: 0.8 + near * 0.35 });
  }

  /** Fire clinging to a surface the stream touches that is NOT the aim point (fan probes). */
  function stick(point: Vec3, normal: Vec3, strength: number): void {
    deposit(point, normal, Math.min(1, strength));
  }

  /**
   * Where the shared fire light goes this frame. It sits a few metres down the
   * stream — lighting the ground and whatever stands in the fire — rather than
   * in the muzzle, where it would mostly light the player's own back.
   *
   * This returns a sample rather than owning a light, because the game must
   * REUSE an existing permanent light (see the light-count invariant in
   * CLAUDE.md — creating one at runtime relinks every shader in the scene).
   */
  function lightSample(f: FlameJetFrame, out: FlameLightSample): FlameLightSample {
    const L = C.lighting;
    const along = Math.min(f.reach * 0.45, L.along);
    out.x = f.origin.x + f.dir.x * along;
    out.y = f.origin.y + f.dir.y * along + L.lift;
    out.z = f.origin.z + f.dir.z * along;
    // Three incommensurate slow rates so it never reads as a loop: the soft breathing of a
    // real flame, not a shimmer. The light wanders a little with it, so lit ground moves.
    const t = f.time;
    const n = .5 * Math.sin(t * 13.1) + .3 * Math.sin(t * 23.7 + 1.3) + .2 * Math.sin(t * 49.3 + 2.9);
    out.flicker = 1 + L.flicker * n;
    const sway = (L.sway ?? 0) * f.throttle;
    out.x += sway * Math.sin(t * 9.1 + .7);
    out.y += sway * .6 * Math.sin(t * 17.3 + 2.1);
    out.z += sway * Math.sin(t * 11.9 + 4.2);
    out.intensity = L.intensity * f.throttle * out.flicker;
    return out;
  }

  /** Live counts and the last frame's geometry, for __rbFlame / the lab HUD. */
  function stats() {
    const n = (tag: number) => particleFX?.tagCount?.(tag) ?? 0;
    return {
      quality,
      core: n(FLAME_TAG.core),
      flames: n(FLAME_TAG.flame),
      smoke: n(FLAME_TAG.smoke),
      embers: n(FLAME_TAG.ember),
      impact: n(FLAME_TAG.impact),
      residue: n(FLAME_TAG.residue),
      burn: n(FLAME_TAG.burn),
      residuePatches: residueCount(),
      reach: +lastFrame.reach.toFixed(2),
      surface: lastFrame.surface,
      /** Fastest throw speed last frame (m/s) — the stream's forward momentum. */
      throwSpeed: +lastFrame.speed.toFixed(1),
      /** Budgeted spawns per second at full throttle. */
      rates: Object.fromEntries(STREAM_PARTS.map((p) => [p, Math.round(rate[p])])),
    };
  }

  applyConfig();

  return {
    emit, stop, emitSurface, emitBody, stick, lightSample, fires, updateResidue, clearResidue, residueCount,
    stats, setQuality, applyConfig, getQuality: () => quality,
  };
}
