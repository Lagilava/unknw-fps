// modules/particle_fx.ts — pooled GPU particle system (replaces the 36-mesh impact pool).
// ─────────────────────────────────────────────────────────────────────────────
// WHY THIS EXISTS
// The old impact FX allocated one THREE.Mesh per particle, so the effect budget
// was capped at 36 *draw calls* on a frame already issuing ~760 and CPU-bound on
// draw issue. Everything — wall hits, flesh hits, headshots, Judgment Lance,
// Sanctuary Collapse — shared a single 0.02 sphere with a linear opacity fade.
//
// Here the entire budget is TWO draw calls: one additive layer (sparks, embers,
// energy, fire) and one alpha layer (smoke, dust, blood). Particles live in flat
// SoA typed arrays that double as the GPU attribute buffers, so a frame update is
// a straight numeric loop with no per-particle object churn and no allocation.
//
// LIGHT-COUNT INVARIANT: this system adds NO lights, ever. Bursts fake their
// flash with a bright additive core (see `flash` presets). See CLAUDE.md — a
// changing visible-light count relinks every shader in the scene (~400 ms each).
//
// BACKEND SPLIT: three r166's WebGPU backend cannot compile a ShaderMaterial
// (three_fps_game.ts sanitizes them to fallback materials). So:
//   • webgl  → ShaderMaterial on instanced quads: per-particle size, alpha and
//              falloff hardness, all animated over the particle's life, drawn far
//              to near. Quads, not GL points: points are square, capped in size by
//              the driver and vanish when their CENTRE leaves the screen, so big
//              close fire was impossible with them.
//   • webgpu → PointsMaterial with vertexColors and a textured fallback. Shapes
//              and sizes are shared per layer; the alpha layer loses per-particle
//              opacity and fades by color instead. WebGPU is the mobile/low-tier path, which already
//              runs a reduced particle budget, so the degradation lands where the
//              headroom is thinnest anyway.
//
// THREE is passed in rather than imported so this module stays usable from both
// entry points (Vite bare import + the legacy importmap) with one THREE instance.

import { FIRE_FLIPBOOK_URL, FIRE_GLSL, loadFireTexture } from "./fire_shading";
import { WATER_FLIPBOOK_URL, WATER_GLSL } from "./water_shading";

type Vec3Like = { x: number; y: number; z: number };

/** Layer a preset renders into. Determines blending, not behaviour. */
type LayerName = "add" | "alpha";

export interface Preset {
  layer: LayerName;
  /** Atlas tile: puff, streak, ring, arc, smoke, spray, flare, shard (0-7).
   *  12-14 play the simulated flipbook (fire_shading.ts) instead of a mask:
   *  12 burning fuel, 13 standing flame (upright, `pos` is its base), 14 smoke,
   *  15 a wide line of ground fire (upright, 1.7x as wide as `size`),
   *  16 fire wrapped round something (upright, `pos` is low inside it).
   *  17 a rope of water torn apart in flight, along its way; 18 water thrown up where it lands (upright, `pos` is the floor).
   *  Those two play the water flipbook (water_shading.ts), tinted by `color`; `gain` is the strength of their glints.
   *  All but 14 get their colour from temperature; `color` is only their WebGPU
   *  stand-in. 14 is `color` shaded by the simulation. */
  shape: number;
  /** Optional second mask; each particle picks between the two at birth. One
   *  silhouette repeated hundreds of times is legible as a repeat however it is
   *  rotated, which is what makes a big additive effect look stamped. */
  shapeAlt: number;
  delay: number;
  /** Single signature sprites survive density scaling; budget zero still disables them. */
  signature: boolean;
  /** Particles per unit intensity. Scaled by the emit() intensity argument. */
  count: number;
  /** [min,max] initial speed along the emission cone, world units/sec. */
  speed: [number, number];
  /** 0 = perfectly along the normal, 1 = full hemisphere scatter. */
  spread: number;
  /** [min,max] lifetime in seconds. */
  life: [number, number];
  /** World-unit diameter at birth → at death. */
  size: [number, number];
  /** Size growth curve: size = birth + (death − birth) × t^sizePow. 1 =
   *  linear. Below 1 grows early and settles (a jet that opens up soon after
   *  the nozzle, then stops growing instead of ballooning at the tip). */
  sizePow: number;
  /** Colour at birth → at death (hex). */
  color: [number, number];
  /** Peak opacity. */
  alpha: number;
  /** Downward accel (units/s²). Negative = buoyant, for smoke and embers. */
  gravity: number;
  /** Velocity damping per second. Higher = stops faster (air resistance). */
  drag: number;
  /** Radial falloff exponent. 1 = soft puff, 8 = tight bright core. */
  hard: number;
  /** Restitution when the particle hits the floor plane. 0 = pass through. */
  bounce: number;
  /** Fraction of life spent fading IN. 0 = pops on instantly (sparks). */
  attack: number;
  /** Random offset from the emission point, world units. */
  jitter: number;
  /** Extra upward bias added to the emission direction. */
  rise: number;
  /** Optional middle colour stop at half-life (hex); -1 = straight birth→death
   *  lerp. Fire needs three stops (hot → orange → dark red): a two-stop lerp
   *  from yellow to red spends its whole life a muddy salmon. */
  colorMid: number;
  /** Life fraction before which the particle is fully invisible; `attack`
   *  ramps it in from there. This is how one emitter at the nozzle puts smoke
   *  and embers only DOWNSTREAM: they fly with the stream, unseen, and appear
   *  where the flame is already cooling. Invisible particles are parked by the
   *  vertex shader, so they cost no fill. */
  fadeInAt: number;
  /** Turbulence acceleration (units/s²), scaled by life fraction so a particle
   *  leaves smooth and churns more the further it has travelled. It is a
   *  zero-mean spatial field, so neighbours move together (coherent tongues)
   *  and the stream keeps its overall heading. 0 = none, costs nothing. */
  turb: number;
  /** When a spawn() cutoff age is reached (the particle got to the surface the
   *  jet was aimed at): velocity is multiplied by `cutKeep` and the REMAINING
   *  life by `cutLife`. 0/0.35 = stall and gutter out against the wall. */
  cutKeep: number;
  cutLife: number;
  /** Small integer for live-count diagnostics (see ParticleFX.tagCount). */
  tag: number;
  /** Additive layer only: how much the particle also DARKENS what is behind
   *  it, 0..1. 0 is pure additive (sparks, energy — unchanged). Fire needs
   *  some: pure additive over a lit scene sums toward white and washes out,
   *  and seen down its own axis a stream stacks into one bright blob. With
   *  occlusion, near flame covers far flame and the colour stays saturated.
   *  Same draw call: the layer blends premultiplied (One, OneMinusSrcAlpha),
   *  which at occlusion 0 is exactly the old additive result.
   *  Alpha layer: how much the particle follows the scene's light level (see
   *  setAmbient). 0 keeps its colour in a blackout, 1 goes dark with the walls. */
  occlusion: number;
  /** Flipbook shapes: part of the clip played over the particle's life, 0..1.
   *  Shapes 13, 15 and 16 loop the whole clip in real time and ignores this. */
  clip: [number, number];
  /** Fire shapes: temperature multiplier at birth → at death. */
  heat: [number, number];
  /** Fire shapes: brightness multiplier (light is HDR; 1 is ordinary flame). */
  gain: number;
  /** Length over width. Above 1 the particle also points along its velocity. */
  stretch: number;
}

const P = (o: Partial<Preset> & Pick<Preset, "layer">): Preset => ({
  shape: 0, shapeAlt: -1, delay: 0, signature: false, count: 6, speed: [2, 5], spread: 0.6, life: [0.3, 0.6], size: [0.08, 0.02],
  color: [0xffffff, 0xffffff], alpha: 1, gravity: 9, drag: 1.5, hard: 3,
  bounce: 0, attack: 0, jitter: 0.02, rise: 0.2,
  sizePow: 1, colorMid: -1, fadeInAt: 0, turb: 0, cutKeep: 1, cutLife: 1, tag: 0, occlusion: 0,
  clip: [0, 1], heat: [1, 1], gain: 1, stretch: 1, ...o,
});

/** Tags are indices into a small shared counter array. */
const MAX_TAGS = 16;

/**
 * Emitter archetypes. These are the vocabulary; `EFFECTS` below composes them
 * into the things the game actually fires.
 */
const PRESETS: Record<string, Preset> = {
  // Hot metal spall off a hard surface. Fast, gravity-heavy, skitters on landing.
  spark: P({
    layer: "add", shape: 1, count: 7, speed: [5, 11], spread: 0.75, life: [0.16, 0.42],
    size: [0.65, 0.12], color: [0xfff6cf, 0xff5a12], alpha: 1,
    gravity: 16, drag: 1.9, hard: 2.5, bounce: 0.35, attack: 0, rise: 0.35,
  }),
  // The bright instant core of an impact — this is what replaces a flash light.
  flash: P({
    layer: "add", count: 1, speed: [0, 0.4], spread: 1, life: [0.07, 0.1],
    size: [0.9, 0.08], color: [0xfff3d0, 0xff9030], alpha: 0.95,
    gravity: 0, drag: 6, hard: 1.1, attack: 0, jitter: 0,
  }),
  // Slow buoyant motes that linger after the sparks are gone.
  ember: P({
    layer: "add", count: 3, speed: [0.6, 2.2], spread: 1, life: [0.7, 1.5],
    size: [0.065, 0.014], color: [0xffb257, 0xd8330a], alpha: 0.85,
    gravity: -1.1, drag: 1.1, hard: 2.2, attack: 0.08, rise: 0.5,
  }),
  // Pulverised surface kicked out of the hole. Expands and stalls.
  dust: P({
    layer: "alpha", count: 4, speed: [0.8, 2.6], spread: 0.95, life: [0.4, 0.9],
    size: [0.16, 0.62], color: [0xb9ae9c, 0x6e675d], alpha: 0.5,
    gravity: 0.9, drag: 3.6, hard: 0.85, attack: 0.14, jitter: 0.05, rise: 0.45,
  }),
  // Heavier, darker, slower than dust — for explosions and deaths.
  smoke: P({
    layer: "alpha", shape: 4, count: 5, speed: [0.5, 1.8], spread: 1, life: [0.9, 1.8],
    size: [0.36, 1.5], color: [0x5b5651, 0x2a2724],
    alpha: 0.5, gravity: -0.55, drag: 2.4, hard: 0.8, attack: 0.2,
    jitter: 0.12, rise: 0.7,
  }),
  // Solid chunks. Barely expand, bounce, fall out of the air fast.
  debris: P({
    layer: "alpha", shape: 7, count: 3, speed: [2.5, 6], spread: 0.85, life: [0.5, 1.1],
    size: [0.08, 0.058], color: [0x8c8378, 0x554e46], alpha: 0.95,
    gravity: 20, drag: 0.8, hard: 3, bounce: 0.32, attack: 0, rise: 0.5,
  }),
  // Fine aerosol at the moment of penetration — the readable "you hit it" cue.
  bloodMist: P({
    layer: "alpha", shape: 4, count: 3, speed: [1.5, 3.5], spread: 0.9, life: [0.28, 0.55],
    size: [0.38, 0.95], color: [0xb52330, 0x500b19], alpha: 0.65,
    gravity: 3.5, drag: 3.2, hard: 1.0, attack: 0.06, rise: 0.3,
  }),
  // Discrete droplets that arc and hit the ground.
  blood: P({
    layer: "alpha", shape: 1, count: 5, speed: [2.5, 6.5], spread: 0.8, life: [0.35, 0.8],
    size: [0.19, 0.07], color: [0x8e0f16, 0x3d060b], alpha: 0.9,
    gravity: 15, drag: 0.9, hard: 2.6, bounce: 0.1, attack: 0, rise: 0.45,
  }),
  bloodSpray: P({
    layer: "alpha", shape: 5, signature: true, count: 1, speed: [0.5, 1.2],
    life: [0.22, 0.32], size: [0.65, 1.4], color: [0xca2739, 0x690c20],
    alpha: 0.95, gravity: 1, drag: 4, jitter: 0, rise: 0,
  }),
  deathSpray: P({
    layer: "alpha", shape: 5, signature: true, count: 1, speed: [0.5, 1.2],
    life: [0.32, 0.42], size: [1.1, 2.1], color: [0xd33148, 0x610b20],
    alpha: 1, gravity: 2, drag: 3, jitter: 0, rise: 0,
  }),
  // CE-inspired short, saturated armor discharge, without dynamic lights.
  shieldCore: P({
    layer: "add", shape: 6, signature: true, count: 1, speed: [0, 0.1], life: [0.12, 0.16],
    size: [1.3, 0.4], color: [0xd9faff, 0x278bff], gravity: 0,
    hard: 1.5, jitter: 0, rise: 0,
  }),
  shieldSpark: P({
    layer: "add", shape: 1, count: 7, speed: [3, 7], spread: 1,
    life: [0.25, 0.5], size: [0.8, 0.16], color: [0xbcefff, 0x315cff],
    gravity: 2, drag: 3, hard: 1.8,
  }),
  shieldRing: P({
    layer: "add", shape: 2, signature: true, delay: 0.035, count: 1, speed: [0, 0], life: [0.3, 0.35],
    size: [0.5, 2.8], color: [0xadefff, 0x316dff], alpha: 0.75,
    gravity: 0, jitter: 0, rise: 0,
  }),
  shieldArc: P({
    layer: "add", shape: 3, signature: true, count: 1, speed: [0, 0.1],
    life: [0.24, 0.3], size: [1.15, 1.65], color: [0x9feaff, 0x4267ff],
    alpha: 1, gravity: 0, jitter: 0, rise: 0,
  }),
  deathArc: P({
    layer: "add", shape: 3, signature: true, delay: 0.065, count: 1, speed: [0, 0.2],
    life: [0.32, 0.4], size: [1.8, 2.6], color: [0xc9f6ff, 0x7654ff],
    alpha: 1, gravity: 0, jitter: 0, rise: 0,
  }),
  plasmaVapor: P({
    layer: "add", shape: 4, delay: 0.09, count: 2, speed: [0.4, 1.1],
    life: [0.4, 0.65], size: [0.6, 1.6], color: [0x327cc9, 0x25255d],
    alpha: 0.32, gravity: -0.6, drag: 3, attack: 0.12, jitter: 0.2,
  }),
  // Bullets into the world: modules/surface_hits.ts. Drone strikes: modules/strike_fx.ts.
  // Flamethrower vocabulary (the jet, its impact, residue, burning enemies,
  // pilot light) is NOT defined here: modules/flame_jet.ts owns it in
  // FLAMETHROWER_CONFIG and registers it through definePreset/defineEffect,
  // so every fire number lives in one place. Tune it in src/fx_lab.html.
  // Ability/energy hits. Tinted at the call site via opts.color.
  energy: P({
    layer: "add", count: 8, speed: [3, 8], spread: 1, life: [0.25, 0.6],
    size: [0.16, 0.028], color: [0xcfe6ff, 0x2b6cff], alpha: 1,
    gravity: 3.5, drag: 2.1, hard: 2.4, attack: 0, rise: 0.4,
  }),
  energyCore: P({
    layer: "add", count: 1, speed: [0, 0.3], spread: 1, life: [0.12, 0.18],
    size: [1.3, 0.12], color: [0xe8f2ff, 0x3a7bff], alpha: 0.9,
    gravity: 0, drag: 5, hard: 1.1, attack: 0, jitter: 0,
  }),
};

/** The Pack-a-Punch press and the mystery box (their "pressRing" is sparks off the collar, not a ring). */
Object.assign(PRESETS, {
  pressSpark: P({ layer: "add", shape: 1, count: 13, speed: [2.5, 7.5], spread: .7, life: [.22, .6], size: [.34, .07], color: [0xfff0c0, 0xff5a12], gravity: 13, drag: 1.4, hard: 2.4, bounce: .38, rise: .25, jitter: .06 }),
  pressFlash: P({ layer: "add", count: 1, speed: [0, .1], life: [.06, .09], size: [.62, .2], color: [0xffe6b4, 0xff8a30], alpha: .75, gravity: 0, hard: 1.2, jitter: 0 }),
  pressDust: P({ layer: "alpha", shape: 4, count: 3, speed: [.5, 1.6], spread: 1, life: [.5, 1.1], size: [.14, .6], color: [0x9c948a, 0x6e675d], alpha: .3, gravity: -.1, drag: 3, hard: .9, attack: .1, rise: .2, occlusion: 1 }),
  pressSteam: P({ layer: "alpha", shape: 14, count: 2, speed: [.35, .9], spread: .5, life: [.55, 1.1], size: [.12, .55], color: [0xe4e2de, 0xc9c8c6], alpha: .2, gravity: -.9, drag: 1.6, hard: .8, attack: .2, jitter: .05, occlusion: 1 }),
  boxGlint: P({ layer: "add", shape: 1, count: 12, speed: [1.6, 4.2], spread: 1, life: [.25, .6], size: [.24, .05], color: [0xeaffff, 0x4fb8e8], gravity: 4, drag: 2.6, hard: 2.2, jitter: .12 }),
  boxStar: P({ layer: "add", count: 7, speed: [.4, 1.3], spread: 1, life: [.5, 1.2], size: [.05, .012], color: [0xffffff, 0x7fd6ff], gravity: -.4, drag: 1.8, hard: 2, jitter: .3 }),
  boxFluff: P({ layer: "alpha", shape: 4, count: 16, speed: [.8, 2.4], spread: 1, life: [.7, 1.5], size: [.05, .075], color: [0xe8dcc4, 0xcbbb9c], alpha: .85, gravity: 1.7, drag: 3, hard: 1.4, attack: .04, jitter: .1, rise: .6, occlusion: 1 }),
});

/**
 * Composite effects — what gameplay code names. Each entry is a list of
 * [presetName, countMultiplier] layered into one burst.
 */
const EFFECTS: Record<string, Array<[string, number]>> = {
  bulletWall: [["flash", 1], ["spark", 1], ["dust", 1], ["debris", 0.7]],
  bulletFlesh: [["bloodSpray", 1], ["bloodMist", 0.7], ["blood", 0.8]],
  headshot: [["deathSpray", 1], ["bloodMist", 1.5], ["blood", 1.6]],
  enemyDeath: [["deathSpray", 1], ["bloodMist", 1.2], ["blood", 1.6]],
  enemyArmorHit: [["shieldCore", 1], ["shieldArc", 1], ["shieldSpark", 0.7], ["spark", 0.3]],
  // Angel head hit: the body-hit discharge plus a ring and a heavier spark
  // shower, so a crit reads at a glance without a damage number.
  enemyArmorHeadshot: [["shieldCore", 1], ["shieldRing", 1], ["shieldArc", 1], ["shieldSpark", 1.3], ["spark", 0.7]],
  // Metal enemy (angel) death: shower of sparks + shrapnel + a puff of smoke and
  // hot embers — the mechanical equivalent of enemyDeath, no gore.
  enemyDeathMetal: [["shieldCore", 1], ["shieldRing", 1], ["deathArc", 1], ["shieldSpark", 1.4], ["spark", 0.7], ["debris", 0.7], ["plasmaVapor", 1]],
  pressBlow: [["pressFlash", 1], ["pressSpark", 1], ["ember", .8], ["pressDust", .7]],
  pressRing: [["pressSpark", 1.2], ["pressDust", 1.2]],
  pressArc: [["shieldArc", .8]],
  boxPick: [["boxGlint", 1], ["boxStar", 1]],
  energyImpact: [["energyCore", 1], ["energy", 1], ["dust", 0.6]],
  explosion: [["flash", 2], ["spark", 2], ["smoke", 1.4], ["ember", 1.2], ["debris", 1.2]],
};

/** Eight small authored masks, generated once. One texture lookup per fragment,
 * rather than procedural noise / branching lightning maths on every pixel. */
function createParticleAtlas(THREE: any): any {
  const tile = 96, width = tile * 4, height = tile * 2;
  const pixels = new Uint8Array(width * height * 4);
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const segment = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  const arcs = [
    [-.78, -.28, -.48, -.14], [-.48, -.14, -.57, .08], [-.57, .08, -.2, -.03],
    [-.2, -.03, -.06, .24], [-.06, .24, .17, .09], [.17, .09, .38, .4], [.38, .4, .74, .49],
    [-.2, -.03, -.12, -.34], [-.12, -.34, .16, -.46], [.16, -.46, .1, -.7],
    [.17, .09, .47, -.08], [.47, -.08, .56, -.36], [-.48, -.14, -.62, .44],
  ];
  const lobes = [[0, 0, .52], [-.3, .13, .37], [.22, .28, .38], [.32, -.19, .4], [-.18, -.33, .35]];
  for (let shape = 0; shape < 8; shape++) {
    for (let iy = 0; iy < tile; iy++) for (let ix = 0; ix < tile; ix++) {
      const x = (ix + .5) / tile * 2 - 1, y = (iy + .5) / tile * 2 - 1;
      const r = Math.hypot(x, y);
      let a = 0;
      if (shape === 0) a = Math.pow(clamp(1 - r * r), 2);
      if (shape === 1) a = Math.pow(clamp(1 - Math.abs(x) * 12), 1.3) * clamp((.92 - Math.abs(y)) * 1.6);
      if (shape === 2) {
        const angle = Math.atan2(y, x);
        const radius = .77 + .035 * Math.sin(angle * 9);
        a = Math.exp(-Math.pow((r - radius) * 26, 2)) * (.65 + .35 * Math.sin(angle * 5 + 1));
      }
      if (shape === 3) {
        let d = 2;
        for (const s of arcs) d = Math.min(d, segment(x, y, s[0], s[1], s[2], s[3]));
        a = Math.exp(-d * d * 4400) + .24 * Math.exp(-d * d * 220);
      }
      if (shape === 4) {
        for (const l of lobes) a = Math.max(a, clamp(1 - Math.hypot(x - l[0], y - l[1]) / l[2]));
        const grain = .72 + .13 * Math.sin(x * 31 + Math.sin(y * 17)) + .1 * Math.sin(y * 39 + x * 13);
        a = Math.pow(a, .75) * grain;
      }
      if (shape === 5) {
        // A ragged central splash and asymmetric satellite droplets, not a disc.
        const angle = Math.atan2(y, x);
        const edge = .24 + .05 * Math.sin(angle * 7) + .045 * Math.sin(angle * 11 + 2);
        const grain = .76 + .15 * Math.sin(x * 57 + Math.sin(y * 29)) + .08 * Math.sin(y * 63);
        a = clamp((edge - r) * 15) * grain;
        for (let k = 0; k < 11; k++) {
          const theta = k * 2.399, radius = .32 + (k % 4) * .14;
          const dx = Math.cos(theta), dy = Math.sin(theta);
          const along = x * dx + y * dy - radius, across = -x * dy + y * dx;
          a = Math.max(a, clamp(1 - (along * along / (.006 + (k % 3) * .006) + across * across / .0016)) * grain);
        }
      }
      if (shape === 6) {
        a = Math.exp(-r * r * 32) + .65 * Math.exp(-Math.abs(x) * 65 - Math.abs(y) * 3)
          + .65 * Math.exp(-Math.abs(y) * 65 - Math.abs(x) * 3);
      }
      if (shape === 7) a = clamp((.65 - Math.abs(x * 1.5 + y * .4) - Math.abs(y) * .7) * 30);
      const i = (((shape >> 2) * tile + iy) * width + (shape % 4) * tile + ix) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
      pixels[i + 3] = Math.round(clamp(a) * clamp((.98 - Math.max(Math.abs(x), Math.abs(y))) * 30) * 255);
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

const VERT = /* glsl */ `
attribute vec4 aPosSize;
attribute vec4 aColorAlpha;
attribute vec4 aStyle;    // shape, rotation, occlusion, hard
attribute vec4 aMotion;   // velocity, life fraction
attribute vec4 aFire;     // flipbook frame, heat, gain, stretch
uniform float uViewportHeight;
varying vec4 vColor;
varying vec4 vStyle;
varying vec4 vFire;
varying vec2 vUv;
varying float vAge;
varying float vAboveFloor;
void main() {
  float shape = aStyle.x, size = aPosSize.w;
  vColor = aColorAlpha;
  vStyle = aStyle;
  vFire = aFire;
  // Water uses the heat slot for how far it moves while the eye sees one picture, as a share of its own length.
  if (shape > 16.5) vFire.y = shape < 17.5 ? clamp(length(aMotion.xyz) * 0.028 / max(size, 0.1), 0.0, 0.3) : 0.05;
  vAge = aMotion.w;
  bool flipbook = shape > 11.5;
  vec4 mv = viewMatrix * vec4(aPosSize.xyz, 1.0);
  float depth = max(0.0001, -mv.z);
  // The hand-drawn masks were authored against a 190 px point-size cap: past that
  // the viewer reads the drawing instead of the effect. Simulated frames hold up.
  // Above 1440p the cap grows with the screen, or effects would shrink there.
  float pxPerMetre = projectionMatrix[1][1] * 0.5 * uViewportHeight / depth;
  size = min(size, (flipbook ? uViewportHeight * 1.2 : 190.0 * max(1.0, uViewportHeight / 1440.0)) / pxPerMetre);

  // up = the sprite's long axis on screen.
  vec2 up = vec2(-sin(aStyle.y), cos(aStyle.y));
  float len = 1.0;
  vec2 corner = position.xy;
  if (shape > 16.5) {
    // Water. A rope lies along its path; at the top of it, where there is no speed left, it stands up instead of spinning round.
    vec3 way = shape < 17.5 ? vec3(aMotion.x * aMotion.y, aMotion.y * aMotion.y + 1.5 + abs(aMotion.y) * 0.6, aMotion.z * aMotion.y) : vec3(0.0, 1.0, 0.0);
    vec3 w = mat3(viewMatrix) * normalize(way);
    float along = max(0.45, length(w.xy));
    up = normalize(w.xy + vec2(0.0, 1e-4));
    if (shape < 17.5) len = along * (1.0 + (aFire.w - 1.0) * min(1.0, abs(aMotion.y) / 6.0));
    else { len = along; corner.y += 0.5; }
  } else if (shape > 12.5 && (shape < 13.5 || shape > 14.5)) {
    // Standing flames: rooted at their position, always upright in the WORLD,
    // shorter when seen from above, and blown back when what they burn on moves.
    vec3 w = mat3(viewMatrix) * normalize(vec3(-aMotion.x * 0.12, 1.0, -aMotion.z * 0.12));
    len = max(0.5, length(w.xy)) * aFire.w;
    up = normalize(w.xy + vec2(0.0, 1e-4));
    corner.y += shape > 15.5 ? 0.3 : 0.42;
    // Ground fire sits wholly above its base, or the floor cuts it in a straight line.
    if (shape > 14.5 && shape < 15.5) { corner.x *= 1.7; corner.y += 0.07; }
  } else if (aFire.w > 1.001 || (shape > 0.5 && shape < 1.5)) {
    vec3 v = mat3(viewMatrix) * aMotion.xyz;
    float flat2 = dot(v.xy, v.xy);
    if (flat2 > 0.001) {
      up = v.xy / sqrt(flat2);
      // Flying at the camera there is no length to see.
      len = 1.0 + (aFire.w - 1.0) * sqrt(flat2 / max(0.001, dot(v, v)));
    }
  }
  vec2 side = vec2(up.y, -up.x);
  // Mirror half the sprites, so one simulation reads as many different fires.
  float mirror = flipbook && fract(aStyle.y * 7.31) > 0.5 ? -1.0 : 1.0;
  mv.xy += (side * corner.x * mirror + up * corner.y * len) * size;
  gl_Position = projectionMatrix * mv;
  vUv = position.xy + 0.5;
  // Soft contact with the ground plane instead of a hard line where a sprite
  // cuts through it.
  vec3 world = (vec4(mv.xyz - viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
  vAboveFloor = flipbook && (shape < 12.5 || (shape > 13.5 && shape < 14.5) || (shape > 16.5 && shape < 17.5))
    ? (aPosSize.y > 0.0 ? world.y / max(0.05, size * 0.22) : 1.0) : 1.0;
  // Near-camera fade. Close up a particle fills a huge patch of screen and the
  // viewer starts reading the SPRITE instead of the effect. Fading the nearest
  // ones out keeps the effect volumetric from inside it, which matters here
  // because the third-person camera sits only a few metres behind the muzzle.
  vColor.a *= flipbook ? smoothstep(0.25, 1.25, depth) : smoothstep(0.30, 1.90, depth);
  if (size <= 0.0 || aColorAlpha.a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec4 vColor;
varying vec4 vStyle;
varying vec4 vFire;
varying vec2 vUv;
varying float vAge;
varying float vAboveFloor;
uniform sampler2D uAtlas;
uniform sampler2D uFire;
uniform sampler2D uWater;
uniform float uPremultiplied;
uniform vec3 uAmbient;
${FIRE_GLSL}
${WATER_GLSL}
// One frame of the simulation. Clips are 32 frames, 8 to a row, 4 rows each.
vec4 fireFrame(float clip, float f, vec2 uv) {
  vec2 cell = vec2(mod(f, 8.0), clip * 4.0 + floor(f / 8.0));
  return texture2D(uFire, (cell + vec2(uv.x, 1.0 - uv.y)) / vec2(8.0, 16.0));
}
// NOTE: do NOT include <tonemapping_pars_fragment> / <colorspace_pars_fragment>
// here — three's WebGLProgram already prepends both to every ShaderMaterial's
// fragment prefix, and re-including them is a "function already has a body"
// compile error. Only the call-site chunks below belong in the body.
void main() {
  float shape = vStyle.x;
  vec3 col;
  float a, cover = vStyle.z;
  if (shape > 16.5) {
    float f = floor(vFire.x);
    float clip = shape > 17.5 ? 1.0 : 0.0;
    // Fast water is never seen sharp: it is drawn out along its way, or the drops read as solid beads.
    vec4 d = vec4(0.0);
    float shade = 0.0, jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    for (int i = 0; i < 5; i++) {
      vec4 one = waterFrame(clip, mod(float(i), 2.0) < vFire.x - f ? min(f + 1.0, 31.0) : f, vUv + vec2(0.0, (float(i) - 2.0 + jitter - 0.5) * 0.2 * vFire.y));
      d += vec4(one.r * one.g, one.g, one.b, 0.0); shade += one.g;
    }
    d = vec4(d.r / max(shade, 0.001), d.g * 0.2, d.b * 0.2, 0.0);
    // Standing on the ground a card must not show where it ends.
    if (clip > 0.5) d.g *= smoothstep(0.02, 0.16, vUv.y);
    a = waterCover(d) * vColor.a * clamp(vAboveFloor, 0.0, 1.0);
    col = waterLight(d, vColor.rgb, vFire.z);
  } else if (shape > 11.5) {
    // Simulated fire and smoke: blend neighbouring frames so 32 of them play
    // smoothly however long the particle lives.
    float clip = shape > 15.5 ? 3.0 : shape > 14.5 ? 2.0 : shape > 12.5 && shape < 13.5 ? 1.0 : 0.0;
    float f = floor(vFire.x), next = clip > 0.5 ? mod(f + 1.0, 32.0) : min(f + 1.0, 31.0);
    vec2 uv = clamp(vUv, 0.004, 0.996);
    vec4 d = mix(fireFrame(clip, f, uv), fireFrame(clip, next, uv), vFire.x - f);
    a = d.g * vColor.a * clamp(vAboveFloor, 0.0, 1.0);
    // Melt the burner end of a standing flame, which is a flat cut in the bake.
    if (clip > 0.5 && clip < 2.5) a *= smoothstep(0.02, 0.17, uv.y - 0.03 * sin(uv.x * 19.0 + vStyle.y * 9.0));
    if (shape > 13.5 && shape < 14.5) {
      col = vColor.rgb * (0.35 + 0.8 * d.b);
    } else {
      // Glowing gas plus the dark soot it is turning into. The soot matters as
      // much as the glow: it is what gives a flame its dark folds.
      col = fireLight(d.r * vFire.y) * vFire.z + vec3(0.030, 0.024, 0.020) * d.b;
    }
  } else {
    vec2 p = clamp(vUv - 0.5, vec2(-0.49), vec2(0.49));
    vec2 tile = vec2(mod(shape, 4.0), floor(shape / 4.0));
    a = texture2D(uAtlas, (tile + p + 0.5) / vec2(4.0, 2.0)).a;
    // The hard falloff exponent applies to the plain puff only; the authored masks
    // (ring, arc, spray...) own their own edge. NOTE: no backticks in this shader
    // source, it lives in a template literal.
    if (shape < 0.5) a = pow(a, vStyle.w * 0.5);
    // A short stutter reads as electricity without needing extra particles.
    if (shape > 2.5 && shape < 3.5) a *= 0.65 + 0.35 * step(0.4, fract(vAge * 6.0));
    a *= vColor.a;
    col = vColor.rgb;
  }
  if (uPremultiplied < 0.5) col *= mix(vec3(1.0), uAmbient, cover);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Additive layer: premultiplied output for (One, OneMinusSrcAlpha) blending.
  // rgb*a is exactly what additive (SrcAlpha, One) added; the alpha channel
  // now carries how much of the background this particle also covers.
  if (uPremultiplied > 0.5) gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * cover);
}
`;

/** Floats per instance in the packed GPU buffer (5 vec4s, see VERT). */
const STRIDE = 20;
const FLIPBOOK_FRAMES = 32;
/** Playback rate of the looping standing flame. */
const FLAME_FPS = 24;

interface LayerOpts {
  capacity: number;
  additive: boolean;
  backend: "webgl" | "webgpu";
  renderOrder: number;
  atlas: any;
  /** Uniform object holding the simulated fire flipbook. */
  fire: { value: any };
  /** And the simulated water. */
  water: { value: any };
}

/** One drawable + its SoA particle store. Exactly one draw call. */
class Layer {
  capacity: number;
  count = 0;
  points: any;
  geo: any;
  mat: any;
  additive: boolean;
  shaded: boolean;

  // GPU-visible attributes (index-aligned with the sim arrays below).
  aPos: Float32Array;
  aCol: Float32Array;
  aSize: Float32Array;
  aAlpha: Float32Array;
  aHard: Float32Array;
  aStyle: Float32Array;
  aMotion: Float32Array;

  // CPU-only simulation state.
  vx: Float32Array; vy: Float32Array; vz: Float32Array;
  life: Float32Array; maxLife: Float32Array;
  delay: Float32Array;
  size0: Float32Array; size1: Float32Array; sizePow: Float32Array;
  c0: Float32Array; c1: Float32Array; cm: Float32Array;   // 3 floats each
  alpha0: Float32Array;
  grav: Float32Array; drag: Float32Array; bounce: Float32Array; attack: Float32Array;
  fadeIn: Float32Array; turb: Float32Array; seed: Float32Array;
  cut: Float32Array; cutKeep: Float32Array; cutLife: Float32Array;
  tag: Uint8Array;
  /** Set by spawn(): the particle is already where it belongs at render time,
   *  so its first update must not advance or age it. */
  fresh: Uint8Array;
  /** Shared across layers: live particles per preset tag. */
  tagCounts: Int32Array;
  /** Flipbook constants, 7 per particle: clip start/end, heat birth/death, gain,
   *  stretch, start phase of the looping flame. */
  fire: Float32Array;
  /** Shaded path only: what the GPU reads, packed far-to-near each frame. */
  packed: any = null;
  private order: Uint16Array;
  private depth: Float32Array;
  /** Seconds of simulated time; drives the turbulence field. */
  clock = 0;

  constructor(THREE: any, opts: LayerOpts, tagCounts: Int32Array) {
    const n = opts.capacity;
    this.capacity = n;
    this.tagCounts = tagCounts;
    this.additive = opts.additive;
    this.shaded = opts.backend === "webgl";

    this.aPos = new Float32Array(n * 3);
    this.aCol = new Float32Array(n * 3);
    this.aSize = new Float32Array(n);
    this.aAlpha = new Float32Array(n);
    this.aHard = new Float32Array(n);
    this.aStyle = new Float32Array(n * 3);
    this.aMotion = new Float32Array(n * 4);
    this.delay = new Float32Array(n);

    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.vz = new Float32Array(n);
    this.life = new Float32Array(n); this.maxLife = new Float32Array(n);
    this.size0 = new Float32Array(n); this.size1 = new Float32Array(n); this.sizePow = new Float32Array(n);
    this.c0 = new Float32Array(n * 3); this.c1 = new Float32Array(n * 3); this.cm = new Float32Array(n * 3);
    this.alpha0 = new Float32Array(n);
    this.fadeIn = new Float32Array(n); this.turb = new Float32Array(n); this.seed = new Float32Array(n);
    this.cut = new Float32Array(n); this.cutKeep = new Float32Array(n); this.cutLife = new Float32Array(n);
    this.tag = new Uint8Array(n);
    this.fire = new Float32Array(n * 7);
    this.order = new Uint16Array(n); this.depth = new Float32Array(n);
    this.fresh = new Uint8Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    this.bounce = new Float32Array(n); this.attack = new Float32Array(n);

    if (this.shaded) {
      this.geo = new THREE.InstancedBufferGeometry();
      this.geo.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
      this.geo.setIndex([0, 1, 2, 0, 2, 3]);
      this.packed = new THREE.InstancedInterleavedBuffer(new Float32Array(n * STRIDE), STRIDE);
      this.packed.setUsage(THREE.DynamicDrawUsage);
      ["aPosSize", "aColorAlpha", "aStyle", "aMotion", "aFire"].forEach((name, k) =>
        this.geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.packed, 4, k * 4)));
      this.geo.instanceCount = 0;
    } else {
      this.geo = new THREE.BufferGeometry();
      this.geo.setAttribute("position", new THREE.BufferAttribute(this.aPos, 3));
      this.geo.setAttribute("color", new THREE.BufferAttribute(this.aCol, 3));
      for (const attr of Object.values(this.geo.attributes) as any[]) attr.setUsage(THREE.DynamicDrawUsage);
      this.geo.setDrawRange(0, 0);
    }
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    if (this.shaded) {
      this.mat = new THREE.ShaderMaterial({
        uniforms: {
          uViewportHeight: { value: 1080 }, uAtlas: { value: opts.atlas }, uFire: opts.fire, uWater: opts.water,
          uPremultiplied: { value: opts.additive ? 1 : 0 }, uAmbient: { value: new THREE.Color(1, 1, 1) },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        // The additive layer is really premultiplied: the fragment shader
        // writes (rgb*a, a*occlusion), so occlusion 0 is plain additive and
        // fire can also cover what is behind it — see Preset.occlusion.
        ...(opts.additive
          ? {
            blending: THREE.CustomBlending,
            blendEquation: THREE.AddEquation,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
          }
          : { blending: THREE.NormalBlending }),
      });
    } else {
      // WebGPU path: no custom shader. Size is per-material, so pick the preset
      // midpoint; alpha rides on the vertex colour (exact under additive).
      const map = opts.atlas.clone();
      // One fixed tile out of the 4x2 atlas (additive -> flare, alpha -> smoke).
      map.repeat.set(0.25, 0.5);
      map.offset.set(opts.additive ? 0.5 : 0, 0.5);
      map.needsUpdate = true;
      this.mat = new THREE.PointsMaterial({
        map,
        size: opts.additive ? 0.16 : 0.4,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        opacity: opts.additive ? 1 : 0.55,
        blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
    }

    this.points = this.shaded ? new THREE.Mesh(this.geo, this.mat) : new THREE.Points(this.geo, this.mat);
    this.points.raycast = () => {};      // effects never block a shot or the camera
    this.points.frustumCulled = false;   // bounds are stale by design
    this.points.renderOrder = opts.renderOrder;
    this.points.matrixAutoUpdate = false;
    this.points.name = opts.additive ? "particleFX:add" : "particleFX:alpha";
  }

  /** Free the slot at `i` by swapping the last live particle into it. */
  private kill(i: number): void {
    this.tagCounts[this.tag[i]]--;
    const last = --this.count;
    if (i !== last) this.copySlot(last, i);
    this.aSize[last] = 0;
    this.aAlpha[last] = 0;
  }

  private copySlot(from: number, to: number): void {
    const f3 = from * 3, t3 = to * 3;
    for (let k = 0; k < 3; k++) {
      this.aPos[t3 + k] = this.aPos[f3 + k];
      this.aCol[t3 + k] = this.aCol[f3 + k];
      this.c0[t3 + k] = this.c0[f3 + k];
      this.c1[t3 + k] = this.c1[f3 + k];
      this.cm[t3 + k] = this.cm[f3 + k];
    }
    this.aSize[to] = this.aSize[from];
    this.aAlpha[to] = this.aAlpha[from];
    this.aHard[to] = this.aHard[from];
    this.aStyle[to * 3] = this.aStyle[from * 3];
    this.aStyle[to * 3 + 1] = this.aStyle[from * 3 + 1];
    this.aStyle[to * 3 + 2] = this.aStyle[from * 3 + 2];
    for (let k = 0; k < 4; k++) this.aMotion[to * 4 + k] = this.aMotion[from * 4 + k];
    this.delay[to] = this.delay[from];
    this.vx[to] = this.vx[from]; this.vy[to] = this.vy[from]; this.vz[to] = this.vz[from];
    this.life[to] = this.life[from]; this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from]; this.size1[to] = this.size1[from]; this.sizePow[to] = this.sizePow[from];
    this.alpha0[to] = this.alpha0[from];
    this.grav[to] = this.grav[from]; this.drag[to] = this.drag[from];
    this.bounce[to] = this.bounce[from]; this.attack[to] = this.attack[from];
    this.fadeIn[to] = this.fadeIn[from]; this.turb[to] = this.turb[from]; this.seed[to] = this.seed[from];
    this.cut[to] = this.cut[from]; this.cutKeep[to] = this.cutKeep[from]; this.cutLife[to] = this.cutLife[from];
    this.tag[to] = this.tag[from];
    for (let k = 0; k < 7; k++) this.fire[to * 7 + k] = this.fire[from * 7 + k];
    this.fresh[to] = this.fresh[from];
  }

  /** @returns the new particle's index, or -1 when the layer is saturated. */
  alloc(): number {
    if (this.count >= this.capacity) return -1;
    return this.count++;
  }

  /**
   * @param dt   real elapsed seconds — ages particles so they expire on wall
   *             clock even when the frame rate collapses.
   * @param step clamped seconds for the motion integration only, so a hitch
   *             cannot teleport a particle across the map.
   *
   * Keeping these separate matters: ageing on the clamped step made a slow frame
   * hold particles alive proportionally longer, so heavy overdraw sustained
   * itself into a death spiral instead of draining.
   */
  update(dt: number, step: number, floorY: number): void {
    this.clock += dt;
    if (this.count === 0) return;
    const clock = this.clock;
    for (let i = this.count - 1; i >= 0; i--) {
      let activeDt = dt;
      if (this.delay[i] > 0) {
        this.delay[i] -= dt;
        if (this.delay[i] > 0) continue;
        activeDt = -this.delay[i];
        this.delay[i] = 0;
      }
      // A spawn() particle was placed at its exact sub-frame position for THIS
      // frame's render. Advancing it now as well would open a speed×dt gap at
      // the emitter (0.5 m at 60 fps, 1 m at 30) — a stream detached from its
      // nozzle. So its first update only refreshes the visuals.
      if (this.fresh[i]) { this.fresh[i] = 0; activeDt = 0; }
      let life = this.life[i] - activeDt;
      if (life <= 0) { this.kill(i); continue; }
      // Cutoff: the particle has reached the surface its emitter was aimed at
      // (an age computed analytically at spawn — no per-particle collision).
      // Scaling life AND maxLife together shortens what is left without
      // jumping the colour/size ramps forward.
      if (this.cut[i] > 0 && this.maxLife[i] - life >= this.cut[i]) {
        this.cut[i] = 0;
        const keep = this.cutKeep[i];
        this.vx[i] *= keep; this.vy[i] *= keep; this.vz[i] *= keep;
        life *= this.cutLife[i];
        this.maxLife[i] *= this.cutLife[i];
      }
      this.life[i] = life;

      const t = 1 - life / this.maxLife[i];          // 0 at birth → 1 at death
      const motionStep = Math.min(step, activeDt);
      const tb = this.turb[i];
      if (tb > 0) {
        // Cheap coherent turbulence: a few sines of POSITION (so neighbours
        // share a gust and form tongues) and time, grown with age. Zero-mean,
        // so it bends and breaks the stream without steering it.
        const s = this.seed[i];
        const i3t = i * 3;
        const px = this.aPos[i3t], py = this.aPos[i3t + 1], pz = this.aPos[i3t + 2];
        const amp = tb * t * motionStep;
        this.vx[i] += amp * (Math.sin(py * 1.9 + clock * 6.1 + s) + 0.6 * Math.sin(pz * 1.3 - clock * 4.3));
        this.vy[i] += amp * (Math.sin(pz * 1.7 + clock * 5.3 + s * 1.7) + 0.6 * Math.sin(px * 1.1 + clock * 3.7));
        this.vz[i] += amp * (Math.sin(px * 1.5 - clock * 5.9 + s * 0.6) + 0.6 * Math.sin(py * 1.2 + clock * 4.9));
      }
      const d = Math.max(0, 1 - this.drag[i] * motionStep);
      this.vx[i] *= d;
      this.vz[i] *= d;
      this.vy[i] = this.vy[i] * d - this.grav[i] * motionStep;

      const i3 = i * 3;
      let x = this.aPos[i3] + this.vx[i] * motionStep;
      let y = this.aPos[i3 + 1] + this.vy[i] * motionStep;
      let z = this.aPos[i3 + 2] + this.vz[i] * motionStep;

      if (this.bounce[i] > 0 && y < floorY) {
        y = floorY;
        this.vy[i] = -this.vy[i] * this.bounce[i];
        this.vx[i] *= 0.55;
        this.vz[i] *= 0.55;
        // Below a threshold it is skittering, not bouncing — let it settle.
        if (Math.abs(this.vy[i]) < 0.35) { this.vy[i] = 0; this.bounce[i] = 0; }
      }

      this.aPos[i3] = x; this.aPos[i3 + 1] = y; this.aPos[i3 + 2] = z;
      const sp = this.sizePow[i];
      this.aSize[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * (sp === 1 ? t : Math.pow(t, sp));
      // Three-stop ramp: birth → mid at half-life → death. Presets without a
      // mid stop get the average, which is exactly the old two-stop lerp.
      if (t < 0.5) {
        const k2 = t * 2;
        for (let k = 0; k < 3; k++) this.aCol[i3 + k] = this.c0[i3 + k] + (this.cm[i3 + k] - this.c0[i3 + k]) * k2;
      } else {
        const k2 = (t - 0.5) * 2;
        for (let k = 0; k < 3; k++) this.aCol[i3 + k] = this.cm[i3 + k] + (this.c1[i3 + k] - this.cm[i3 + k]) * k2;
      }

      // Fade: invisible until `fadeIn`, quick ramp in over `attack`, linear-ish
      // decay out, squared so the tail disappears rather than lingering grey.
      const atk = this.attack[i];
      const fi = this.fadeIn[i];
      const rampIn = t < fi ? 0 : atk > 0 ? Math.min(1, (t - fi) / atk) : 1;
      const shape = this.aStyle[i * 3];
      // Simulated clips burn out on their own; only their last moments need help.
      const fade = shape >= 12 ? Math.min(1, (1 - t) * 3.5) : shape >= 2 ? 1 - t * t : (1 - t) * (1 - t);
      const a = this.alpha0[i] * rampIn * fade;
      this.aAlpha[i] = a;
      this.aMotion[i * 4] = this.vx[i];
      this.aMotion[i * 4 + 1] = this.vy[i];
      this.aMotion[i * 4 + 2] = this.vz[i];
      this.aMotion[i * 4 + 3] = t;
      // Only the PointsMaterial fallback needs the fade baked into the colour —
      // it has no per-particle opacity, and under additive blending fading to
      // black IS fading out. The shaded path must NOT do this: the fragment
      // shader already multiplies by vAlpha, and doing both squares the fade,
      // which is what made every burst render essentially black.
      if (!this.shaded) {
        this.aCol[i3] *= a; this.aCol[i3 + 1] *= a; this.aCol[i3 + 2] *= a;
      }
    }

    if (!this.shaded) this.flush();
  }

  /** Hand the live particles to the GPU. The shaded path sorts them far to near
   *  from `eye` first: fire covers what is behind it, so an unsorted stream shows
   *  its far end through its near end. */
  flush(eye?: Vec3Like): void {
    const n = this.count;
    if (!this.shaded) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
      this.geo.setDrawRange(0, n);
      return;
    }
    this.geo.instanceCount = n;
    if (n === 0) return;
    const { order, depth, aPos, aCol, aStyle, aMotion, fire } = this;
    for (let i = 0; i < n; i++) {
      order[i] = i;
      if (eye) {
        const dx = aPos[i * 3] - eye.x, dy = aPos[i * 3 + 1] - eye.y, dz = aPos[i * 3 + 2] - eye.z;
        depth[i] = dx * dx + dy * dy + dz * dz;
      }
    }
    if (eye) order.subarray(0, n).sort((a, b) => depth[b] - depth[a]);
    const out = this.packed.array as Float32Array;
    for (let k = 0, o = 0; k < n; k++, o += STRIDE) {
      const i = order[k], i3 = i * 3, i4 = i * 4, i7 = i * 7;
      const t = aMotion[i4 + 3], shape = aStyle[i3];
      out[o] = aPos[i3]; out[o + 1] = aPos[i3 + 1]; out[o + 2] = aPos[i3 + 2]; out[o + 3] = this.aSize[i];
      out[o + 4] = aCol[i3]; out[o + 5] = aCol[i3 + 1]; out[o + 6] = aCol[i3 + 2]; out[o + 7] = this.aAlpha[i];
      out[o + 8] = shape; out[o + 9] = aStyle[i3 + 1]; out[o + 10] = aStyle[i3 + 2]; out[o + 11] = this.aHard[i];
      out[o + 12] = aMotion[i4]; out[o + 13] = aMotion[i4 + 1]; out[o + 14] = aMotion[i4 + 2]; out[o + 15] = t;
      out[o + 16] = shape === 13 || shape === 15 || shape === 16
        ? (fire[i7 + 6] + t * this.maxLife[i] * FLAME_FPS) % FLIPBOOK_FRAMES
        : (fire[i7] + (fire[i7 + 1] - fire[i7]) * t) * (FLIPBOOK_FRAMES - 1);
      out[o + 17] = fire[i7 + 2] + (fire[i7 + 3] - fire[i7 + 2]) * t;
      out[o + 18] = fire[i7 + 4]; out[o + 19] = fire[i7 + 5];
    }
    this.packed.clearUpdateRanges();
    this.packed.addUpdateRange(0, n * STRIDE);
    this.packed.needsUpdate = true;
  }

  /** Drop live particles beyond `target`, newest first. O(dropped), not O(n²). */
  truncate(target: number): void {
    if (target >= this.count) return;
    for (let i = Math.max(0, target); i < this.count; i++) {
      this.tagCounts[this.tag[i]]--;
      this.aSize[i] = 0;
      this.aAlpha[i] = 0;
    }
    this.count = Math.max(0, target);
    this.flush();
  }

  clear(): void {
    for (let i = 0; i < this.count; i++) this.tagCounts[this.tag[i]]--;
    this.aSize.fill(0);
    this.aAlpha.fill(0);
    this.count = 0;
    this.flush();
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.map?.dispose();
    this.mat.dispose();
  }
}

export interface EmitOptions {
  /** Multiplies particle counts. 1 = the preset's authored density. */
  intensity?: number;
  /** Multiplies sizes and speeds — makes a burst read as bigger, not denser. */
  scale?: number;
  /** Hex tint override. Applied to the birth colour; death colour follows. */
  color?: number;
  /** Light falling on the spot, 1 = sun. Darkens alpha-layer particles that follow
   *  the scene's light (occlusion > 0). */
  light?: number;
  /** Y of the floor plane used for bounce. Defaults to the emission point. */
  floorY?: number;
}

export interface ParticleFX {
  emit(name: string, pos: Vec3Like, normal?: Vec3Like | null, opts?: EmitOptions): void;
  /**
   * Spawn ONE particle of preset `name` with an explicit world velocity — for
   * continuous emitters (the flamethrower) that own their own direction, rate
   * and placement. Scalars rather than objects so a hot loop allocates nothing.
   * @param age    seconds the particle has already lived (sub-frame spawn
   *               offset): it is advanced along its velocity by that much.
   * @param cut    age at which the preset's cutKeep/cutLife apply (it reached
   *               a surface); 0 = never.
   * @returns false when the layer is saturated or the budget skipped it.
   */
  spawn(name: string, px: number, py: number, pz: number, vx: number, vy: number, vz: number,
    age?: number, cut?: number, sizeMul?: number): boolean;
  /** Register or replace a preset (partial; unspecified fields take defaults). */
  definePreset(name: string, preset: Partial<Preset> & Pick<Preset, "layer">): void;
  /** Register or replace a composite effect: [presetName, countMultiplier][]. */
  defineEffect(name: string, parts: Array<[string, number]>): void;
  /** Live particles carrying preset tag `tag` (diagnostics). */
  tagCount(tag: number): number;
  update(dt: number): void;
  clear(): void;
  /** Live particle count across both layers (for the perf HUD / __rbTest). */
  count(): number;
  capacity(): number;
  /** Drop newest particles when over budget — the adaptive-quality hook. */
  trim(fraction: number): void;
  setBudget(scale: number): void;
  /** Light level for dust, chips and the like (linear RGB, 1 = daylight). */
  setAmbient(r: number, g: number, b: number): void;
  dispose(): void;
  objects: any[];
  /** Resolves once the fire flipbook is loaded (or has failed to). */
  ready: Promise<void>;
  /** The flipbook texture, for uploading it before it is first needed. */
  fireTexture(): any;
  waterTexture(): any;
}

export interface CreateOptions {
  backend?: "webgl" | "webgpu";
  /** Low tier gets a smaller pool and emits fewer particles per burst. */
  lowEnd?: boolean;
  /** Returns the drawing-buffer height in px; re-read each frame because the
   *  adaptive render scale changes it. */
  viewportHeight?: () => number;
  floorY?: number;
  /** World-space viewer position for distance-based burst density. */
  viewerPosition?: () => Vec3Like;
  /** World-space camera position, for drawing particles far to near. Falls back
   *  to viewerPosition. */
  eyePosition?: () => Vec3Like;
}

/**
 * Build the particle system and add its two Points objects to `scene`.
 * They stay in the scene permanently (never toggled visible) so their programs
 * compile once during the boot warm-up and never relink.
 */
export function createParticleFX(THREE: any, scene: any, opts: CreateOptions = {}): ParticleFX {
  const backend = opts.backend === "webgpu" ? "webgpu" : "webgl";
  const low = !!opts.lowEnd;
  const atlas = createParticleAtlas(THREE);
  const fire = backend === "webgl" ? loadFireTexture(THREE, FIRE_FLIPBOOK_URL) : { uniform: { value: null }, ready: Promise.resolve() };
  const water = backend === "webgl" ? loadFireTexture(THREE, WATER_FLIPBOOK_URL) : { uniform: { value: null }, ready: Promise.resolve() };
  const tagCounts = new Int32Array(MAX_TAGS);
  const addLayer = new Layer(THREE, {
    capacity: low ? 520 : 1400, additive: true, backend, renderOrder: 34, atlas, fire: fire.uniform, water: water.uniform,
  }, tagCounts);
  const alphaLayer = new Layer(THREE, {
    capacity: low ? 260 : 700, additive: false, backend, renderOrder: 33, atlas, fire: fire.uniform, water: water.uniform,
  }, tagCounts);
  // Per-instance vocabulary, so definePreset/defineEffect never leak between
  // systems (the lab and a test can each build one).
  const presets: Record<string, Preset> = { ...PRESETS };
  const effects: Record<string, Array<[string, number]>> = { ...EFFECTS };
  scene.add(addLayer.points);
  scene.add(alphaLayer.points);

  const defaultFloorY = opts.floorY ?? 0.02;
  const viewportHeight = opts.viewportHeight ?? (() => 1080);
  let budget = low ? 0.5 : 1;

  const tmpColor = new THREE.Color();
  const nx = { x: 0, y: 1, z: 0 };
  // Linear RGB of each preset's birth/mid/death stops, resolved once.
  const rgbCache = new Map<Preset, Float32Array>();
  function presetRgb(preset: Preset): Float32Array {
    let c = rgbCache.get(preset);
    if (c) return c;
    c = new Float32Array(9);
    tmpColor.setHex(preset.color[0]); c[0] = tmpColor.r; c[1] = tmpColor.g; c[2] = tmpColor.b;
    tmpColor.setHex(preset.color[1]); c[6] = tmpColor.r; c[7] = tmpColor.g; c[8] = tmpColor.b;
    if (preset.colorMid >= 0) {
      tmpColor.setHex(preset.colorMid); c[3] = tmpColor.r; c[4] = tmpColor.g; c[5] = tmpColor.b;
    } else {
      c[3] = (c[0] + c[6]) / 2; c[4] = (c[1] + c[7]) / 2; c[5] = (c[2] + c[8]) / 2;
    }
    rgbCache.set(preset, c);
    return c;
  }
  const tintRgb = new Float32Array(9);

  /** Everything about a new slot except its position and velocity. */
  function initSlot(layer: Layer, idx: number, preset: Preset, sizeMul: number, rgb: Float32Array): void {
    const i3 = idx * 3;
    const life = preset.life[0] + Math.random() * (preset.life[1] - preset.life[0]);
    layer.life[idx] = life;
    layer.maxLife[idx] = life;
    layer.delay[idx] = preset.delay;

    const sv = (0.8 + Math.random() * 0.45) * sizeMul;
    layer.size0[idx] = preset.size[0] * sv;
    layer.size1[idx] = preset.size[1] * sv;
    layer.sizePow[idx] = preset.sizePow;
    layer.aSize[idx] = layer.size0[idx];

    for (let k = 0; k < 3; k++) {
      layer.c0[i3 + k] = rgb[k];
      layer.cm[i3 + k] = rgb[3 + k];
      layer.c1[i3 + k] = rgb[6 + k];
      layer.aCol[i3 + k] = rgb[k];
    }

    layer.alpha0[idx] = preset.alpha * (0.8 + Math.random() * 0.3);
    layer.aAlpha[idx] = preset.delay > 0 || preset.fadeInAt > 0 ? 0
      : preset.attack > 0 ? 0.001 : layer.alpha0[idx];
    layer.aHard[idx] = preset.hard;
    layer.aStyle[idx * 3] = preset.shapeAlt >= 0 && Math.random() < 0.5
      ? preset.shapeAlt : preset.shape;
    layer.aStyle[idx * 3 + 1] = Math.random() * Math.PI * 2;
    layer.aStyle[idx * 3 + 2] = preset.occlusion;
    layer.aMotion[idx * 4] = layer.vx[idx];
    layer.aMotion[idx * 4 + 1] = layer.vy[idx];
    layer.aMotion[idx * 4 + 2] = layer.vz[idx];
    layer.aMotion[idx * 4 + 3] = 0;
    if (!layer.shaded && (preset.delay > 0 || preset.fadeInAt > 0)) {
      layer.aCol[i3] = layer.aCol[i3 + 1] = layer.aCol[i3 + 2] = 0;
    }
    layer.grav[idx] = preset.gravity;
    layer.drag[idx] = preset.drag;
    layer.bounce[idx] = preset.bounce;
    layer.attack[idx] = preset.attack;
    layer.fadeIn[idx] = preset.fadeInAt;
    layer.turb[idx] = preset.turb;
    layer.seed[idx] = Math.random() * 6.283;
    layer.cut[idx] = 0;
    layer.cutKeep[idx] = preset.cutKeep;
    layer.cutLife[idx] = preset.cutLife;
    const i7 = idx * 7;
    layer.fire[i7] = preset.clip[0]; layer.fire[i7 + 1] = preset.clip[1];
    layer.fire[i7 + 2] = preset.heat[0]; layer.fire[i7 + 3] = preset.heat[1];
    layer.fire[i7 + 4] = preset.gain * (0.85 + Math.random() * 0.3);
    layer.fire[i7 + 5] = preset.stretch;
    layer.fire[i7 + 6] = Math.random() * FLIPBOOK_FRAMES;
    const tag = preset.tag | 0;
    layer.tag[idx] = tag;
    layer.fresh[idx] = 0;
    tagCounts[tag]++;
  }

  function emitPreset(preset: Preset, pos: Vec3Like, n: Vec3Like, mult: number, o: EmitOptions): void {
    const layer = preset.layer === "add" ? addLayer : alphaLayer;
    const scale = o.scale ?? 1;
    const viewer = opts.viewerPosition?.();
    const distance = viewer ? Math.hypot(pos.x - viewer.x, pos.y - viewer.y, pos.z - viewer.z) : 0;
    if (distance > 80) return;
    const lod = distance < 18 ? 1 : distance < 38 ? 0.6 : 0.3;
    const want = preset.count * mult * (o.intensity ?? 1) * budget * lod;
    // Fractional counts are resolved stochastically so a 0.4-particle request
    // still fires sometimes instead of always rounding to zero.
    let count = Math.floor(want);
    if (Math.random() < want - count) count++;
    if (preset.signature && want > 0) count = 1;
    if (count <= 0) return;

    let rgb = presetRgb(preset);
    if (o.color != null) {
      // Tint: take the override's hue at each stop's original brightness, so an
      // ability keeps the preset's hot-core → cool-tail shape in its own colour.
      tmpColor.setHex(o.color);
      const tr = tmpColor.r, tg = tmpColor.g, tb = tmpColor.b;
      const base = rgb;
      rgb = tintRgb;
      rgb[0] = (base[0] + tr * 2) / 3; rgb[1] = (base[1] + tg * 2) / 3; rgb[2] = (base[2] + tb * 2) / 3;
      rgb[6] = tr * 0.75; rgb[7] = tg * 0.75; rgb[8] = tb * 0.75;
      rgb[3] = (rgb[0] + rgb[6]) / 2; rgb[4] = (rgb[1] + rgb[7]) / 2; rgb[5] = (rgb[2] + rgb[8]) / 2;
    }

    if (o.light != null && preset.layer === "alpha" && preset.occlusion > 0) {
      const k = 1 + (o.light - 1) * preset.occlusion;
      for (let c = 0; c < 9; c++) tintRgb[c] = rgb[c] * k;
      rgb = tintRgb;
    }

    const floorY = o.floorY ?? Math.min(pos.y, defaultFloorY);

    for (let i = 0; i < count; i++) {
      const idx = layer.alloc();
      if (idx < 0) return;                 // saturated — drop the rest silently
      const i3 = idx * 3;

      const j = preset.jitter * scale;
      layer.aPos[i3] = pos.x + (Math.random() - 0.5) * j;
      layer.aPos[i3 + 1] = pos.y + (Math.random() - 0.5) * j;
      layer.aPos[i3 + 2] = pos.z + (Math.random() - 0.5) * j;

      // Direction: the surface normal, scattered into a cone by `spread`, with a
      // constant upward bias so debris arcs instead of hugging the wall.
      const s = preset.spread;
      let dx = n.x + (Math.random() - 0.5) * 2 * s;
      let dy = n.y + (Math.random() - 0.5) * 2 * s + preset.rise;
      let dz = n.z + (Math.random() - 0.5) * 2 * s;
      const len = Math.hypot(dx, dy, dz) || 1;
      const speed = (preset.speed[0] + Math.random() * (preset.speed[1] - preset.speed[0])) * scale;
      layer.vx[idx] = (dx / len) * speed;
      layer.vy[idx] = (dy / len) * speed;
      layer.vz[idx] = (dz / len) * speed;

      initSlot(layer, idx, preset, scale, rgb);
      // Stash the floor for this particle by clamping now — the sim uses one
      // shared floor per frame, which is right for a flat arena.
      if (preset.bounce > 0 && layer.aPos[i3 + 1] < floorY) layer.aPos[i3 + 1] = floorY;
    }
  }

  return {
    objects: [addLayer.points, alphaLayer.points],
    ready: Promise.all([fire.ready, water.ready]).then(() => undefined),
    fireTexture: () => fire.uniform.value,
    waterTexture: () => water.uniform.value,

    emit(name, pos, normal, o = {}) {
      const n = normal ?? nx;
      const composite = effects[name];
      if (composite) {
        for (const [presetName, mult] of composite) {
          const preset = presets[presetName];
          if (preset) emitPreset(preset, pos, n, mult, o);
        }
        return;
      }
      const preset = presets[name];
      if (preset) emitPreset(preset, pos, n, 1, o);
    },

    spawn(name, px, py, pz, vx, vy, vz, age = 0, cut = 0, sizeMul = 1) {
      const preset = presets[name];
      if (!preset) return false;
      // Adaptive quality thins continuous emitters the same way it thins bursts.
      if (budget < 1 && Math.random() > budget) return false;
      if (age >= preset.life[1]) return false;
      const layer = preset.layer === "add" ? addLayer : alphaLayer;
      const idx = layer.alloc();
      if (idx < 0) return false;
      layer.vx[idx] = vx; layer.vy[idx] = vy; layer.vz[idx] = vz;
      initSlot(layer, idx, preset, sizeMul, presetRgb(preset));
      const i3 = idx * 3;
      // Sub-frame birth: it left the nozzle `age` seconds ago, so it is already
      // that far down its path. Without this a continuous stream renders as
      // frame-spaced clumps, and at 30 fps the clumps are half a metre apart.
      layer.aPos[i3] = px + vx * age;
      layer.aPos[i3 + 1] = py + vy * age;
      layer.aPos[i3 + 2] = pz + vz * age;
      if (age > 0) layer.life[idx] = Math.max(0.001, layer.life[idx] - age);
      layer.cut[idx] = cut;
      layer.fresh[idx] = 1;
      return true;
    },

    definePreset(name, preset) { presets[name] = P(preset); },

    defineEffect(name, parts) { effects[name] = parts; },

    tagCount(tag) { return tagCounts[tag] | 0; },

    update(dt) {
      const h = viewportHeight();
      if (addLayer.shaded) {
        addLayer.mat.uniforms.uViewportHeight.value = h;
        alphaLayer.mat.uniforms.uViewportHeight.value = h;
      }
      // Age on real dt, integrate motion on a clamped step — see Layer.update().
      const step = Math.min(dt, 0.05);
      addLayer.update(dt, step, defaultFloorY);
      alphaLayer.update(dt, step, defaultFloorY);
      const eye = opts.eyePosition?.() ?? opts.viewerPosition?.();
      if (addLayer.shaded) { addLayer.flush(eye); alphaLayer.flush(eye); }
    },

    clear() { addLayer.clear(); alphaLayer.clear(); },
    count() { return addLayer.count + alphaLayer.count; },
    capacity() { return addLayer.capacity + alphaLayer.capacity; },

    trim(fraction) {
      addLayer.truncate(Math.floor(addLayer.capacity * fraction));
      alphaLayer.truncate(Math.floor(alphaLayer.capacity * fraction));
    },

    setAmbient(r, g, b) { alphaLayer.mat.uniforms?.uAmbient.value.setRGB(r, g, b); },

    setBudget(scale) { budget = Math.max(0, Math.min(1, scale)); },

    dispose() {
      scene.remove(addLayer.points);
      scene.remove(alphaLayer.points);
      addLayer.dispose();
      alphaLayer.dispose();
      atlas.dispose();
      fire.uniform.value?.dispose();
    },
  };
}
