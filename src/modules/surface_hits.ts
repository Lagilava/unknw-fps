// modules/surface_hits.ts — what a bullet does to what it hits.
// ─────────────────────────────────────────────────────────────────────────────
// Each material answers a round in its own way, and that answer is what tells the
// player what they are shooting at: steel throws the round back as a fan of sparks,
// concrete and brick blow a jet of powder and chips out of the hole, wood tears
// into splinters, glass bursts, soil and water are thrown up. Two halves:
//   emitSurfaceHit()     the burst, through particle_fx (no draw calls of its own)
//   createBulletMarks()  the hole, one instanced draw call for all of them
// Which material was hit comes from getImpactSurface() in surface_impacts.ts.
// Look at one with __fxLab.hit(surface, ms).

import type { ParticleFX, Preset } from "./particle_fx";
import type { ImpactSurface } from "./surface_impacts";

type Vec3 = { x: number; y: number; z: number };
type Def = Partial<Preset> & Pick<Preset, "layer">;

/** `occlusion` on this layer is how much the scene's light level applies. */
const LIT = 1;

const powder = (light: number, dark: number, o: Partial<Preset> = {}): Def => ({
  layer: "alpha", shape: 14, clip: [0.2, 0.9], count: 8, speed: [2.5, 9.5], spread: 0.26, life: [0.4, 0.95],
  size: [0.2, 1.25], sizePow: 0.5, color: [light, dark], alpha: 0.8, gravity: 1.2, drag: 7, attack: 0,
  jitter: 0.02, rise: 0.06, occlusion: LIT, ...o,
});
const haze = (light: number, dark: number, o: Partial<Preset> = {}): Def => powder(light, dark, {
  count: 3, speed: [0.4, 1.4], spread: 0.8, life: [1.1, 2.1], size: [0.35, 1.6], alpha: 0.3,
  gravity: 0.25, drag: 2.4, attack: 0.12, jitter: 0.08, ...o,
});
const chips = (light: number, dark: number, o: Partial<Preset> = {}): Def => ({
  layer: "alpha", shape: 7, count: 8, speed: [2.5, 7.5], spread: 0.5, life: [0.6, 1.2], size: [0.068, 0.055],
  color: [light, dark], alpha: 1, gravity: 17, drag: 0.7, bounce: 0.32, attack: 0, jitter: 0.03, rise: 0.3,
  occlusion: LIT, ...o,
});
/** Grains too quick to see as grains: short dark-or-light streaks. */
const grit = (light: number, dark: number, o: Partial<Preset> = {}): Def => ({
  layer: "alpha", shape: 1, count: 9, speed: [5, 13], spread: 0.42, life: [0.12, 0.3], size: [0.13, 0.05],
  stretch: 2.2, color: [light, dark], alpha: 0.9, gravity: 12, drag: 3, attack: 0, jitter: 0.02, rise: 0.1,
  occlusion: LIT, ...o,
});

const PARTICLES: Record<string, Def> = {
  // ── Steel ──
  hitFlare: {
    layer: "add", count: 1, speed: [0, 0], life: [0.05, 0.07], size: [0.62, 0.16], color: [0xfff4d6, 0xff9a3c],
    alpha: 1, gravity: 0, hard: 2.6, jitter: 0, rise: 0,
  },
  hitSpark: {
    layer: "add", shape: 1, count: 20, speed: [5, 19], spread: 0.36, life: [0.14, 0.5], size: [0.19, 0.06],
    stretch: 4.2, color: [0xfffbe6, 0xff5a10], colorMid: 0xffc05a, alpha: 1, gravity: 13, drag: 2.4,
    bounce: 0.35, attack: 0, jitter: 0.01, rise: 0.05,
  },
  // Droplets of metal that outlive the burst, fall and skip along the floor.
  hitDroplet: {
    layer: "add", shape: 1, count: 8, speed: [2, 6], spread: 0.8, life: [0.5, 1.1], size: [0.12, 0.05],
    stretch: 1.6, color: [0xffe0a0, 0xd83206], colorMid: 0xff8a2a, alpha: 1, gravity: 14, drag: 0.7,
    bounce: 0.45, attack: 0, jitter: 0.02, rise: 0.35,
  },
  hitWisp: powder(0x8f8f8f, 0x5a5a5a, { count: 2, speed: [0.5, 1.6], life: [0.5, 1.0], size: [0.08, 0.5], alpha: 0.3, gravity: -0.5, drag: 3 }),
  // A round hitting stone sparks too, just barely.
  hitStoneSpark: {
    layer: "add", shape: 1, count: 3, speed: [5, 12], spread: 0.6, life: [0.07, 0.18], size: [0.12, 0.05],
    stretch: 3, color: [0xffe9b8, 0xff6a1a], alpha: 0.9, gravity: 12, drag: 3, attack: 0, jitter: 0.01, rise: 0.05,
  },
  // ── Stone ──
  concretePowder: powder(0xa5a096, 0x857f75), concreteHaze: haze(0x9c978d, 0x7f7970),
  concreteChip: chips(0xa9a398, 0x7e786e), concreteGrit: grit(0xd8d3c8, 0x9a948a),
  brickPowder: powder(0xc06a48, 0x945a42, { alpha: 0.95 }), brickHaze: haze(0xa8705a, 0x86604f),
  brickChip: chips(0xa5512f, 0x7a3f28), brickGrit: grit(0xcf8260, 0x8f523a),
  // ── Wood: the only one that throws long pieces ──
  woodSliver: {
    layer: "alpha", shape: 1, count: 10, speed: [2.5, 8], spread: 0.55, life: [0.5, 1.0], size: [0.30, 0.24],
    stretch: 1.3, color: [0xd9ad72, 0x8a6238], alpha: 1, gravity: 13, drag: 1.6, bounce: 0.15, attack: 0,
    jitter: 0.03, rise: 0.25, occlusion: LIT,
  },
  woodChunk: chips(0xc9985c, 0x8a6238, { count: 7, size: [0.08, 0.065] }),
  woodPowder: powder(0xcfae7c, 0x9c8059, { count: 5, speed: [1.5, 5.5], alpha: 0.6, size: [0.14, 0.8] }),
  // ── Glass ──
  glassShard2: {
    layer: "alpha", shape: 7, shapeAlt: 1, count: 18, speed: [2, 7.5], spread: 0.75, life: [0.5, 1.1], size: [0.065, 0.05], stretch: 1.4,
    color: [0xe4f6fb, 0x9cc0cc], alpha: 0.8, gravity: 16, drag: 0.6, bounce: 0.25, attack: 0, jitter: 0.12,
    rise: 0.15, occlusion: 0.6,
  },
  glassGlint2: {
    layer: "add", shape: 7, shapeAlt: 1, count: 9, speed: [2, 8], spread: 0.8, life: [0.15, 0.6], size: [0.07, 0.04],
    color: [0xffffff, 0x8fd2ea], alpha: 1, gravity: 16, drag: 0.7, bounce: 0.25, attack: 0, jitter: 0.12, rise: 0.15,
  },
  glassPowder: powder(0xf0f8fa, 0xc4d6dc, { count: 4, speed: [1.5, 5], alpha: 0.5, size: [0.16, 0.75], life: [0.25, 0.55] }),
  // ── Soil: thrown up, not out ──
  soilPlume: powder(0x6d5437, 0x54442f, { count: 10, speed: [2.5, 7], spread: 0.3, rise: 1.0, size: [0.2, 1.15], gravity: 5, drag: 3.4, alpha: 0.85 }),
  soilClod: chips(0x4d3a25, 0x33271a, { count: 12, speed: [2.5, 6.5], spread: 0.55, rise: 1.1, size: [0.06, 0.05], bounce: 0.1 }),
  soilHaze: haze(0x7d6a4f, 0x665640, { count: 2 }),
  // ── Rubber: hardly anything, and black ──
  rubberCrumb: chips(0x2c2c2e, 0x18181a, { count: 7, size: [0.036, 0.03], bounce: 0.5 }),
  rubberPuff: powder(0x4a4a4a, 0x2f2f2f, { count: 3, speed: [1, 3.5], size: [0.07, 0.36], alpha: 0.5 }),
  // ── Water: a column that stands up and collapses ──
  waterColumn: powder(0xdfeaf0, 0xaebfc9, { count: 6, speed: [2.5, 6.5], spread: 0.12, rise: 0.5, size: [0.09, 0.42], life: [0.3, 0.6], gravity: 12, drag: 1.2, alpha: 0.7 }),
  waterBead: {
    layer: "alpha", shape: 1, count: 16, speed: [2, 6], spread: 0.45, life: [0.35, 0.75], size: [0.085, 0.05],
    stretch: 1.6, color: [0xf2f8fb, 0xb4c6d0], alpha: 0.85, gravity: 13, drag: 0.6, attack: 0, jitter: 0.05,
    rise: 0.8, occlusion: LIT,
  },
  waterMist: haze(0xdbe6ec, 0xb9c8d0, { count: 2, life: [0.4, 0.8], size: [0.2, 0.8], alpha: 0.22 }),
};

/** Per surface: bursts that leave along the surface normal, and bursts that leave
 *  the way the round would ricochet. */
const HITS: Record<ImpactSurface, { out: Array<[string, number]>; ricochet: Array<[string, number]> }> = {
  metal: { out: [["hitFlare", 1], ["hitDroplet", 1], ["hitWisp", 1]], ricochet: [["hitSpark", 1]] },
  concrete: { out: [["concretePowder", 1], ["concreteHaze", 1], ["concreteChip", 1], ["concreteGrit", 1]], ricochet: [["hitStoneSpark", 1]] },
  brick: { out: [["brickPowder", 1], ["brickHaze", 1], ["brickChip", 1.2], ["brickGrit", 1]], ricochet: [["hitStoneSpark", 0.7]] },
  wood: { out: [["woodSliver", 1], ["woodChunk", 1], ["woodPowder", 1]], ricochet: [] },
  glass: { out: [["glassShard2", 1], ["glassGlint2", 1], ["glassPowder", 1]], ricochet: [] },
  dirt: { out: [["soilPlume", 1], ["soilClod", 1], ["soilHaze", 1]], ricochet: [] },
  rubber: { out: [["rubberCrumb", 1], ["rubberPuff", 1]], ricochet: [] },
  water: { out: [["waterColumn", 1], ["waterBead", 1], ["waterMist", 1]], ricochet: [] },
};

export function defineSurfaceHits(fx: ParticleFX): void {
  for (const [name, def] of Object.entries(PARTICLES)) fx.definePreset(name, def);
  for (const [surface, hit] of Object.entries(HITS)) {
    fx.defineEffect(`hit:${surface}`, hit.out);
    fx.defineEffect(`hit:${surface}:ricochet`, hit.ricochet);
  }
}

const bounce = { x: 0, y: 0, z: 0 };
/**
 * @param along the direction the round was travelling; null when unknown.
 * @param light how lit the spot is, 1 = sun; pale dust in a dark alley reads as fire.
 * @param power 1 = a rifle round. Below 1 for a pellet, above for a sniper.
 */
export function emitSurfaceHit(fx: ParticleFX, surface: ImpactSurface, pos: Vec3, normal: Vec3, along: Vec3 | null, power = 1, light = 1): void {
  const o = { intensity: 0.55 + 0.45 * power, scale: Math.sqrt(power), light };
  fx.emit(`hit:${surface}`, pos, normal, o);
  if (!HITS[surface].ricochet.length) return;
  // Mirror the round's path in the surface, leaning off it so a square hit still fans out.
  const into = along ? along.x * normal.x + along.y * normal.y + along.z * normal.z : 0;
  for (const k of ["x", "y", "z"] as const) bounce[k] = along ? along[k] - 1.6 * into * normal[k] + 0.35 * normal[k] : normal[k];
  const len = Math.hypot(bounce.x, bounce.y, bounce.z) || 1;
  bounce.x /= len; bounce.y /= len; bounce.z /= len;
  fx.emit(`hit:${surface}:ricochet`, pos, bounce, o);
}

// ── Holes ───────────────────────────────────────────────────────────────────
// Every mark MULTIPLIES what is behind it (2 x mark x wall; 0.5 leaves the wall
// alone), so it takes the wall's own colour, shadow and blackout without being lit.
const TILE = 128, COLS = 4, ROWS = 2;
const TILES: Record<ImpactSurface, number[]> = {
  concrete: [0, 1], brick: [0, 1], metal: [2], wood: [3], glass: [4, 5], dirt: [6], rubber: [7], water: [],
};
/** Width of the whole mark, halo included, in metres. */
const WIDTH: Record<ImpactSurface, number> = {
  concrete: 0.30, brick: 0.32, metal: 0.15, wood: 0.24, glass: 0.52, dirt: 0.34, rubber: 0.13, water: 0,
};

function markAtlas(THREE: any): any {
  const W = TILE * COLS, H = TILE * ROWS, out = new Uint8Array(W * H * 4).fill(255);
  const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const grid = Float32Array.from({ length: 4096 }, () => Math.random());
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
    fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
    const at = (i: number, j: number) => grid[((j & 63) << 6) | (i & 63)];
    return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
  };
  const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3) * 0.15;
  // [height, tone] at x, y in -1..1. Tone multiplies the wall; height is lit from above.
  type Mark = (x: number, y: number, seed: number) => [number, number];
  const crater: Mark = (x, y, seed) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), cx = Math.cos(a) * 1.7 + seed * 9, cy = Math.sin(a) * 1.7;
    const lip = 0.34 + 0.24 * (fbm(cx, cy) - 0.35), hole = 0.10 + 0.03 * noise(cx * 2, cy * 2);
    const inside = 1 - smooth(lip * 0.86, lip, r);
    const h = -inside * (0.55 + 0.55 * fbm(x * 7 + seed, y * 7)) * smooth(lip * 1.1, 0, r) - 1.2 * (1 - smooth(hole * 0.7, hole * 1.3, r));
    // Freshly broken stone is lighter than the weathered face; powder settles round it.
    let tone = 1 + inside * 0.22 + 0.16 * (1 - smooth(lip, 0.95, r)) * fbm(x * 3 + seed, y * 3);
    tone *= 1 - 0.93 * (1 - smooth(hole * 0.55, hole * 1.5, r));
    // Hairline cracks running out of the crater.
    for (let i = 0; i < 5; i++) {
      const ca = i * 1.257 + seed * 5 + 0.5 * Math.sin(i * 7 + seed), along = x * Math.cos(ca) + y * Math.sin(ca);
      const across = -x * Math.sin(ca) + y * Math.cos(ca) + 0.07 * (noise(along * 6 + i * 5, seed * 3) - 0.5);
      const reach = 0.5 + 0.38 * noise(i * 3.7, seed * 11);
      if (along > lip * 0.8 && along < reach) tone *= 1 - 0.55 * (1 - smooth(0.004, 0.022, Math.abs(across))) * (1 - smooth(lip, reach, along));
    }
    return [h * 0.17, tone];
  };
  const dent: Mark = (x, y, seed) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x), rag = 0.05 * Math.sin(a * 5 + seed * 6) + 0.03 * Math.sin(a * 9);
    const hole = 0.24 + rag, bare = 1 - smooth(0.42 + rag * 1.6, 0.56 + rag * 1.6, r);
    const lip = Math.exp(-(((r - hole - 0.07) / 0.06) ** 2));
    const tone = (1 + bare * 0.75 - 0.25 * (1 - smooth(0.5, 0.95, r))) * (1 - 0.97 * (1 - smooth(hole * 0.8, hole * 1.05, r)));
    return [lip * 0.12 - bare * 0.1 * (1 - smooth(0, 0.5, r)), tone];
  };
  const tear: Mark = (x, y, seed) => {
    // Along the grain (y): long ragged torn fibres, pale inside, a dark slot.
    const fibre = noise(x * 26 + seed, y * 1.5), reach = 0.42 + 0.5 * noise(x * 13 + 5, y > 0 ? 1 : 9);
    const w = 0.24 * (1 - (Math.abs(y) / reach) ** 1.5), torn = Math.abs(y) < reach ? 1 - smooth(w * 0.75, w + 0.02, Math.abs(x)) : 0;
    const r = Math.hypot(x * 1.5, y * 0.85), slot = 1 - smooth(0.10, 0.19, r + 0.05 * fibre);
    return [-torn * 0.06 * (0.4 + fibre), (1 + torn * (0.25 + 0.55 * fibre)) * (1 - 0.92 * slot) * (1 - 0.3 * torn * smooth(0.6, 0.9, 1 - fibre))];
  };
  const web = (() => {
    const make = (seed: number) => {
      const n = 11 + Math.floor(seed * 4), rays = Array.from({ length: n }, (_, i) => ({ a: (i + 0.6 * Math.random()) / n * 6.283, reach: 0.45 + 0.5 * Math.random(), bend: Math.random() - 0.5 }));
      const rings = [0.2, 0.34, 0.53].map(r => ({ r, on: Array.from({ length: n }, () => Math.random() < 0.72) }));
      return (x: number, y: number) => {
        const r = Math.hypot(x, y), a = (Math.atan2(y, x) + 6.283) % 6.283;
        let line = 0;
        rays.forEach((ray, i) => {
          const d = Math.abs(((a - ray.a - ray.bend * r * 0.3 + 9.4248) % 6.283) - 3.1416) * r;
          line = Math.max(line, (1 - smooth(0.003, 0.016 + 0.012 * (1 - r), d)) * (1 - smooth(ray.reach * 0.7, ray.reach, r)));
          // Straight chords between rays, the way glass really breaks.
          const next = rays[(i + 1) % n], span = (next.a - ray.a + 6.283) % 6.283, u = ((a - ray.a + 6.283) % 6.283) / span;
          if (u <= 1) for (const ring of rings) {
            const chord = ring.r * Math.cos(span / 2) / Math.cos((u - 0.5) * span);
            if (ring.on[i]) line = Math.max(line, 0.8 * (1 - smooth(0.003, 0.014, Math.abs(r - chord))));
          }
        });
        return [r, line];
      };
    };
    return [make(0.2), make(0.8)];
  })();
  const glass = (i: number): Mark => (x, y) => {
    const [r, line] = web[i](x, y), crushed = (1 - smooth(0.08, 0.24, r)) * noise(x * 30, y * 30);
    return [0, (1 + 1.0 * line + 0.9 * crushed + 0.14 * (1 - smooth(0.1, 0.75, r))) * (1 - 0.94 * (1 - smooth(0.05, 0.075, r)))];
  };
  const pock: Mark = (x, y, seed) => {
    const r = Math.hypot(x, y) + 0.3 * (fbm(x * 4 + seed, y * 4) - 0.45), bowl = 1 - smooth(0.12, 0.48, r);
    return [-bowl * 0.13 + 0.05 * Math.exp(-(((r - 0.5) / 0.09) ** 2)), 1 - 0.62 * bowl - 0.14 * (1 - smooth(0.4, 0.9, r)) * noise(x * 14, y * 14)];
  };
  const slit: Mark = (x, y, seed) => {
    const r = Math.hypot(x * 1.8 + 0.1 * Math.sin(y * 9 + seed), y * 0.9);
    return [0.05 * Math.exp(-(((r - 0.42) / 0.12) ** 2)), (1 + 0.5 * Math.exp(-(((r - 0.4) / 0.1) ** 2))) * (1 - 0.9 * (1 - smooth(0.12, 0.34, r)))];
  };
  const marks: Mark[] = [crater, crater, dent, tear, glass(0), glass(1), pock, slit];
  marks.forEach((mark, tile) => {
    const seed = tile * 0.37 + 0.1, e = 2 / TILE;
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const x = (i + 0.5) / TILE * 2 - 1, y = (j + 0.5) / TILE * 2 - 1, r = Math.hypot(x, y);
      const [h, tone] = mark(x, y, seed), hx = mark(x + e, y, seed)[0], hy = mark(x, y + e, seed)[0];
      // Light from above and a little to the left, relative to a flat face.
      const nx = -(hx - h) / e * 0.75, ny = -(hy - h) / e * 0.75, len = Math.hypot(nx, ny, 1);
      const shade = Math.max(0.12, Math.min(1.45, (-0.30 * nx + 0.62 * ny + 0.72) / len / 0.72));
      const v = 1 + (tone * shade - 1) * (1 - smooth(0.82, 0.98, r));
      const o = ((tile >> 2) * TILE + j) * W + (tile % COLS) * TILE + i;
      out[o * 4] = out[o * 4 + 1] = out[o * 4 + 2] = Math.max(0, Math.min(255, v * 127.5));
    }
  });
  const texture = new THREE.DataTexture(out, W, H);
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true;
  return texture;
}

const MARK_VERT = /* glsl */ `
attribute vec4 aPosW;      // centre, width
attribute vec4 aNormalA;   // normal, strength
attribute vec4 aUpTile;    // which way is up on the surface, tile (negative = mirrored)
varying vec2 vUv;
varying float vA;
void main() {
  vec3 n = aNormalA.xyz, up = aUpTile.xyz, side = cross(up, n);
  float tile = abs(aUpTile.w) - 1.0;
  vec3 w = aPosW.xyz + (side * position.x * sign(aUpTile.w) + up * position.y) * aPosW.w + n * 0.012;
  vUv = (vec2(mod(tile, ${COLS}.0), floor(tile / ${COLS}.0)) + clamp(position.xy + 0.5, 0.02, 0.98)) / vec2(${COLS}.0, ${ROWS}.0);
  vA = aNormalA.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const MARK_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vA;
uniform sampler2D uMarks;
void main() { gl_FragColor = vec4(mix(vec3(0.5), texture2D(uMarks, vUv).rgb, vA), 1.0); }`;

export interface BulletMark { x: number; y: number; z: number; surface: ImpactSurface; age: number; slot: number; tile: number }

/** All bullet holes in one draw call. WebGL only. */
export function createBulletMarks(THREE: any, scene: any, capacity = 128, life = 30) {
  const STRIDE = 12, data = new Float32Array(capacity * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute("position", quad.attributes.position); geo.setIndex(quad.index);
  ["aPosW", "aNormalA", "aUpTile"].forEach((n, k) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMarks: { value: markAtlas(THREE) } }, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -18,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "bulletMarks"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 5; mesh.raycast = () => {};
  scene.add(mesh);

  const live: BulletMark[] = [];
  let next = 0;
  return {
    mesh, live,
    add(pos: Vec3, normal: Vec3, surface: ImpactSurface, scale = 1) {
      const tiles = TILES[surface];
      if (!tiles.length) return;
      const slot = next; next = (next + 1) % capacity;
      const old = live.findIndex(m => m.slot === slot);
      if (old >= 0) live.splice(old, 1);
      const len = Math.hypot(normal.x, normal.y, normal.z) || 1, nx = normal.x / len, ny = normal.y / len, nz = normal.z / len;
      // "Up" is up on a wall and anything on a floor, turned a little so no two match.
      let ux = 0, uy = 1, uz = 0;
      if (Math.abs(ny) > 0.9) { const a = Math.random() * 6.283; ux = Math.cos(a); uy = 0; uz = Math.sin(a); }
      const d = ux * nx + uy * ny + uz * nz; ux -= d * nx; uy -= d * ny; uz -= d * nz;
      const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      const turn = (Math.random() - 0.5) * (surface === "wood" ? 0.1 : surface === "glass" ? 6 : 0.9), c = Math.cos(turn), s = Math.sin(turn);
      const sx = uy * nz - uz * ny, sy = uz * nx - ux * nz, sz = ux * ny - uy * nx;
      const tile = tiles[Math.floor(Math.random() * tiles.length)];
      data.set([pos.x, pos.y, pos.z, WIDTH[surface] * scale * (0.85 + Math.random() * 0.35), nx, ny, nz, 1,
        ux * c + sx * s, uy * c + sy * s, uz * c + sz * s, (tile + 1) * (Math.random() < 0.5 ? -1 : 1)], slot * STRIDE);
      live.push({ x: pos.x, y: pos.y, z: pos.z, surface, age: 0, slot, tile });
      geo.instanceCount = Math.max(geo.instanceCount, slot + 1);
      buffer.needsUpdate = true;
    },
    update(dt: number) {
      for (let i = live.length - 1; i >= 0; i--) {
        const m = live[i];
        m.age += dt;
        const left = life - m.age;
        if (left > life * 0.25) continue;
        data[m.slot * STRIDE + 7] = Math.max(0, left / (life * 0.25));
        if (left <= 0) { data[m.slot * STRIDE + 3] = 0; live.splice(i, 1); }
        buffer.needsUpdate = true;
      }
      if (!live.length) { geo.instanceCount = 0; next = 0; }
    },
    clear() { live.length = 0; geo.instanceCount = 0; next = 0; },
  };
}
