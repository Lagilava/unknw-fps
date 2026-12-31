// modules/strike_fx.ts — the drones' abilities where they meet the ground.
// ─────────────────────────────────────────────────────────────────────────────
// A strike is a sequence, not a shape: a warning that visibly fills up, one frame
// of overexposed light, a pressure wave, thrown rubble and dust, then a scar that
// glows, cools and stays. Three permanent instanced meshes draw what is energy:
//   ground  flat quads lying on the floor: warnings, shock fronts, scars
//   shells  expanding domes of pressure or of the null field
//   beams   shafts of light (sky strikes, the Seraph arriving)
// and everything with weight (dust, rubble, sparks) goes through particle_fx.
// That is three draw calls however many strikes are live.
//
// No lights are ever added: one shared PointLight exists from boot and only its
// intensity changes (light-count invariant, CLAUDE.md). WebGL only; the WebGPU
// path keeps createAbilityImpacts() in ability_fx.ts, which has the same API.
//
// Look at any of it with __fxLab.strike(kind, ms) / __fxLab.zone(kind, t).

import type { ParticleFX, Preset } from "./particle_fx";

import { airLight } from "./arc_fx";
export type StrikeKind = "strike" | "blink" | "emp";
/** strike: get out of here. safe: stay in here. blink: something arrives here.
 *  field: the null field about to go off, already at the size it has reached. */
export type ZoneKind = "strike" | "safe" | "blink" | "field";

const GROUND = { strike: 0, safe: 1, blink: 2, field: 3, scar: 4, blinkScar: 5, fieldScar: 6, ripple: 7 };
const ZONES = 14, SCARS = 20, SHELLS = 8, BEAMS = 10;
/** Quad half-width over effect radius: shock fronts run out past the radius. */
const REACH = 1.9;
/** Seconds a scar stays on the ground. */
const SCAR_LIFE = 7.5;

// ── Particles ───────────────────────────────────────────────────────────────
type Def = Partial<Preset> & Pick<Preset, "layer">;
const PARTICLES: Record<string, Def> = {
  // The overexposed instant. Two sizes, so it has a core and a bloom of its own.
  strikeFlash: {
    layer: "add", count: 1, speed: [0, 0], life: [0.09, 0.11], size: [3.4, 1.2],
    color: [0xffffff, 0x9fd4ff], alpha: 1, gravity: 0, hard: 2.4, jitter: 0, rise: 0,
  },
  // Dust driven outwards along the floor by the pressure wave.
  strikeDustRing: {
    layer: "alpha", shape: 14, clip: [0.25, 0.9], life: [0.8, 1.6], size: [0.7, 2.9], sizePow: 0.5,
    color: [0xb9b2a6, 0x8d867b], alpha: 0.62, gravity: -0.15, drag: 4.2, attack: 0.03, occlusion: 0.75,
  },
  // Dust punched straight up, falling back on itself.
  strikePlume: {
    layer: "alpha", shape: 14, clip: [0.15, 0.85], count: 9, speed: [2.5, 9], spread: 0.32,
    life: [0.8, 1.7], size: [0.6, 2.8], sizePow: 0.6, color: [0xa8a196, 0x7f786e], alpha: 0.6,
    gravity: 2.6, drag: 2.6, attack: 0.05, jitter: 0.5, rise: 0.6, occlusion: 0.75,
  },
  // Slow smoke off the scar.
  strikeSmoke: {
    layer: "alpha", shape: 14, clip: [0.4, 0.95], life: [1.4, 2.4], size: [0.4, 1.9],
    color: [0x6f6b68, 0x3c3a39], alpha: 0.34, gravity: -0.7, drag: 1.4, attack: 0.25, occlusion: 0.8,
  },
  strikeRubble: {
    layer: "alpha", shape: 7, count: 16, speed: [3.5, 9.5], spread: 0.55, life: [0.8, 1.5],
    size: [0.15, 0.12], color: [0x857e74, 0x5c564e], alpha: 1, gravity: 17, drag: 0.5,
    bounce: 0.3, jitter: 0.7, rise: 0.9, occlusion: 0.9,
  },
  strikeGrit: {
    layer: "alpha", shape: 7, count: 14, speed: [4, 11], spread: 0.8, life: [0.4, 0.9],
    size: [0.06, 0.045], color: [0x9a9388, 0x6c665d], alpha: 1, gravity: 15, drag: 1.1,
    bounce: 0.3, jitter: 0.5, rise: 0.9, occlusion: 0.9,
  },
  // Molten stone: orange against the cold colour of the bolt.
  strikeMolten: {
    layer: "add", shape: 1, count: 16, speed: [4, 12], spread: 0.75, life: [0.4, 1.0],
    size: [0.17, 0.05], stretch: 2.6, color: [0xffe2a8, 0xff4a0c], colorMid: 0xff9a35, alpha: 1,
    gravity: 15, drag: 0.9, bounce: 0.35, jitter: 0.3, rise: 0.8,
  },
};
/** Tinted ones, registered once per caster colour. */
const TINTED: Record<string, (c: number) => Def> = {
  Spark: c => ({
    layer: "add", shape: 1, count: 22, speed: [6, 17], spread: 0.95, life: [0.18, 0.5], size: [0.26, 0.05],
    stretch: 3.4, color: [0xffffff, c], colorMid: c, alpha: 1, gravity: 9, drag: 2.6, bounce: 0.3, jitter: 0.3, rise: 0.55,
  }),
  // Jagged arcs left jumping over the scar.
  Arc: c => ({
    layer: "add", shape: 3, life: [0.07, 0.16], size: [0.7, 0.95], color: [0xffffff, c], colorMid: c,
    alpha: 0.9, gravity: 0, drag: 0,
  }),
  // Ionised vapour: smoke that glows.
  Vapor: c => ({
    layer: "add", shape: 14, clip: [0.2, 0.9], count: 5, speed: [0.8, 3.2], spread: 0.7, life: [0.35, 0.8],
    size: [0.7, 2.4], sizePow: 0.6, color: [c, c], alpha: 0.42, gravity: -0.8, drag: 2.8, attack: 0.04,
    jitter: 0.6, rise: 0.7,
  }),
  // Motes pulled out of the ground while a warning fills, or in to a charging drone.
  Mote: c => ({
    layer: "add", shape: 1, life: [0.28, 0.5], size: [0.11, 0.03], stretch: 3, color: [0xffffff, c], colorMid: c,
    alpha: 0.85, gravity: -3, drag: 0.4, attack: 0.15,
  }),
};

// ── Shaders (template literals: no backticks in comments) ───────────────────
const GROUND_VERT = /* glsl */ `
attribute vec4 aPosR;     // centre, radius
attribute vec4 aTint;     // colour, kind
attribute vec4 aState;    // age, progress, fade, seed
varying vec2 vP;          // position in radii
varying vec2 vWorld;
varying vec4 vTint;
varying vec4 vState;
varying float vR;
void main() {
  vP = position.xy * ${(2 * REACH).toFixed(2)};
  vR = aPosR.w;
  // The street's paving lies 4 to 6 cm up, and would cover anything drawn at the height of the slab.
  vec3 w = vec3(aPosR.x + vP.x * vR, aPosR.y + (aPosR.z > 122.0 && aPosR.y < 0.045 ? 0.05 : 0.0), aPosR.z - vP.y * vR);
  vWorld = w.xz;
  vTint = aTint; vState = aState;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const GROUND_FRAG = /* glsl */ `
varying vec2 vP;
varying vec2 vWorld;
varying vec4 vTint;
varying vec4 vState;
varying float vR;
uniform sampler2D uCracks;   // r core, g glow, b tiling noise
uniform float uTime;
uniform float uDay, uBright;   // uBright: how light it is behind the current, 0 night to 1 sun
float band(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
// Distance to the nearest edge of a hexagonal tile, 0 on the edge.
float hexEdge(vec2 p) {
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(g.x, dot(g, s * 0.5));
}
void main() {
  float r = length(vP), kind = vTint.w;
  float age = vState.x, prog = vState.y, fade = vState.z, seed = vState.w;
  if (r > ${REACH.toFixed(2)}) discard;
  // Sunlit concrete washes a pale colour out to white, so in daylight it is deeper.
  vec3 tint = mix(vTint.rgb, vTint.rgb * vTint.rgb * 1.1, 0.8 * uDay), light = vec3(0.0);
  float alpha = 0.0, metres = r * vR;
  vec2 rp = turn(seed * 6.283) * vP;
  float ang = atan(rp.y, rp.x);
  float n1 = texture2D(uCracks, vWorld * 0.11 + 0.37).b, n2 = texture2D(uCracks, vWorld * 0.41 - 0.2).b;
  bool electric = vTint.b > vTint.r;           // blasts and falling loads are warm
  float px = 0.035 / vR;                       // a crisp line: 3.5 cm whatever the radius
  if (kind < 3.5) {
    // ── Warnings ──
    float edge = 1.0 - smoothstep(1.0 - px, 1.0, r);
    float rim = band(r, 1.0 - px, px * 0.9);
    float haze = edge * pow(clamp(r, 0.0, 1.0), 5.0);
    vec4 cr = texture2D(uCracks, clamp(rp * 0.47 + 0.5, 0.0, 1.0) * vec2(0.5, 1.0) + vec2(seed > 0.5 ? 0.5 : 0.0, 0.0));
    float crawl = smoothstep(0.35, 0.8, texture2D(uCracks, vWorld * 0.2 + vec2(uTime * 0.31, -uTime * 0.23)).b);
    if (kind < 0.5) {
      // Fills from the middle: when the front meets the rim, it lands.
      float urgent = smoothstep(0.6, 1.0, prog);
      float front = band(r, prog, px * 2.2 + 0.02) * edge;
      float filled = edge * (1.0 - smoothstep(prog - 0.02, prog, r));
      float dash = smoothstep(0.35, 0.45, abs(fract(ang * 1.2732 + uTime * 0.35) - 0.5)) * band(r, 1.0 + px * 3.2, px * 1.3);
      if (electric) {
        // Its edge is current that keeps breaking and catching, and what fills it is the charge in the ground.
        float w1 = texture2D(uCracks, vec2(ang * 0.3979, uTime * 0.55)).b, w2 = texture2D(uCracks, vec2(ang * 0.7958 + 0.3, 0.4 - uTime * 0.8)).b;
        float g1 = smoothstep(0.38, 0.62, texture2D(uCracks, vec2(ang * 0.2387, uTime * 0.9)).b), g2 = smoothstep(0.42, 0.6, texture2D(uCracks, vec2(ang * 0.3979 + 0.5, 0.7 - uTime * 1.3)).b);
        float live = band(r + (w1 - 0.5) * 0.16, 0.97, px * 0.55) * g1 + band(r + (w2 - 0.5) * 0.22, 0.95, px * 0.45) * g2;
        float eat = r + (w1 - 0.5) * 0.24 + (w2 - 0.5) * 0.12;
        front = band(eat, prog * 1.05, px * 0.5) * edge * (0.25 + g2) * 1.3;
        filled = edge * (1.0 - smoothstep(prog * 1.05 - 0.10, prog * 1.05, eat)) * (0.12 + 1.5 * smoothstep(0.35, 0.95, n2 * 0.6 + n1 * 0.5)) * (0.45 + 0.55 * r) * mix(0.7, 0.35, uBright);
        dash = 0.0; rim = rim * 0.28 + live * 1.9; haze *= 0.35 + 0.65 * w2;
        cr = max(cr, texture2D(uCracks, clamp(turn(2.1) * rp * 0.40 + 0.5, 0.0, 1.0) * vec2(0.5, 1.0) + vec2(seed > 0.5 ? 0.0 : 0.5, 0.0)));
      }
      float blink = 0.75 + 0.25 * sin(uTime * mix(12.0, 46.0, urgent));
      light = tint * (rim * 1.5 + dash * 1.2 + haze * 0.45 + front * 1.5 + filled * (0.10 + 0.22 * urgent)) * blink;
      light += (tint + 0.5) * cr.r * filled * (0.5 + 2.6 * crawl) * (0.35 + prog);
      light += tint * cr.g * filled * crawl * 0.9;
      alpha = edge * (0.16 + 0.26 * prog) + rim * 0.4;
    } else if (kind < 1.5) {
      // Shelter: calm inside, a bright wall at the rim, and pressure arriving from outside.
      float outside = smoothstep(1.0, 1.0 + px, r) * (1.0 - smoothstep(1.0, min(1.0 + 1.7 / vR, 1.85), r));
      // Torn streaks driven in against the wall.
      float streak = texture2D(uCracks, vec2(ang * 0.7958 * max(1.0, floor(vR * 0.6)), metres * 0.10 + uTime * 0.28)).b;
      light = tint * (rim * 1.8 + edge * pow(min(r, 1.0), 12.0) * 0.3 + edge * 0.004);
      light += tint * outside * smoothstep(0.5, 0.85, streak) * 1.1;
      light += (tint + 0.4) * band(r, 1.0, px * 2.4) * smoothstep(0.45, 0.8, n2 + 0.25 * sin(uTime * 9.0 + ang * 7.0)) * 1.2;
      alpha = rim * 0.45 + outside * 0.22;
    } else if (kind < 2.5) {
      // Space winding up on itself where the Seraph is about to be.
      float swirl = 0.5 + 0.5 * sin(ang * 3.0 + log(r + 0.05) * 7.0 + uTime * 16.0);
      float arms = pow(swirl, 3.0) * edge * smoothstep(0.0, 0.25, r);
      light = tint * (rim * 1.4 + arms * (0.5 + 1.2 * prog) + haze * 0.5) + vec3(1.0) * exp(-r * r * mix(60.0, 9.0, prog)) * prog * 1.4;
      alpha = edge * 0.35 * (1.0 - r * 0.4);
    } else {
      // Null field: cells switching on under the drone.
      float h = hexEdge(vWorld * 1.35);
      float cell = 1.0 - smoothstep(0.02, 0.07, h);
      float front = edge * smoothstep(0.55, 1.0, r);
      light = tint * (rim * 1.7 + cell * edge * (0.18 + front * 1.1) + haze * 0.5 + edge * 0.06);
      alpha = edge * 0.22;
    }
    light *= 1.0 + 0.8 * uDay;
    if (kind < 0.5 && electric) {
      // Paler and thinner the brighter it is: a charge in sunlit ground is a glint, not blue paint.
      float g = dot(light, vec3(0.25, 0.5, 0.25));
      light = mix(light, vec3(g) * vec3(0.86, 0.98, 1.16), 0.3 + 0.35 * uBright) * mix(1.0, 0.75, uBright); alpha *= mix(1.0, 0.45, uBright);
    }
  } else if (kind < 6.5) {
    // ── Aftermath ──
    float blink = step(4.5, kind) * step(kind, 5.5), field = step(5.5, kind);
    // The pressure front leaves the impact fast and dies as it spreads.
    float wave = age / mix(0.42, 0.62, field);
    if (wave < 1.0) {
      float at = mix(1.75, 1.08, field) * (1.0 - exp(-3.4 * wave)) / 0.9666;
      float torn = 0.55 + 0.9 * texture2D(uCracks, vec2(ang * 0.48, seed + age * 0.4)).b;
      float hot = (1.0 - wave) * (1.0 - wave);
      if (electric && field < 0.5) {
        // Torn, thin and uneven, never a clean hoop. Daylight leaves little of it.
        float a1 = texture2D(uCracks, vec2(ang * 0.3979, seed + age * 0.7)).b, a2 = texture2D(uCracks, vec2(ang * 1.1937, seed * 2.0 - age)).b;
        float rag = r + (a1 - 0.5) * 0.16 + (a2 - 0.5) * 0.10;
        light += (tint + 0.35 * hot) * band(rag, at, 0.016 + 0.02 * wave) * hot * smoothstep(0.4, 0.75, a2) * mix(2.0, 0.7, uBright);
        light += tint * smoothstep(at - 0.55, at, rag) * (1.0 - smoothstep(at, at + 0.05, rag)) * hot * a2 * a2 * mix(0.5, 0.08, uBright);
        light += (tint * 0.8 + 0.4) * exp(-r * r * 3.0) * exp(-age * 16.0) * mix(4.0, 1.5, uBright);
      } else {
        light += (tint + 0.35 * hot * (1.0 - 0.7 * uDay)) * band(r, at, 0.045 + 0.05 * wave) * hot * torn * 2.6;
        light += tint * band(r, at - 0.12, 0.13) * hot * torn * 0.5;
        light += (tint * 0.8 + 0.4) * exp(-r * r * 3.0) * exp(-age * 16.0) * 5.0;
      }
    }
    float cool = exp(-age * 1.5), settled = exp(-age * 0.55) * (1.0 - smoothstep(4.0, 6.5, age));
    if (field < 0.5) {
      vec2 uv = clamp(rp * mix(0.47, 0.62, blink) + 0.5, 0.0, 1.0) * vec2(0.5, 1.0) + vec2(seed > 0.5 ? 0.5 : 0.0, 0.0);
      vec4 cr = texture2D(uCracks, uv);
      float grown = 1.0 - smoothstep(age * 9.0, age * 9.0 + 0.2, r);
      // Current still running through the cracks, in pulses that travel outwards.
      float pulse = 0.35 + 1.5 * pow(0.5 + 0.5 * sin(metres * 5.0 - age * 17.0 + n1 * 9.0), 4.0);
      float live = cool * (0.55 + pulse) + settled * 0.16;
      light += (tint + 0.9 * cool * cool * (1.0 - 0.6 * uDay)) * cr.r * grown * live * 2.4;
      light += tint * cr.g * grown * live * 1.1;
      // Stone melted at the centre, orange, cooling from its edge inwards.
      float molten = (1.0 - blink) * smoothstep(0.12, 0.62, (1.0 - r * 2.7) + (n2 - 0.5) * 1.1 + (cool - 0.6) * 0.5) * settled;
      light += mix(vec3(0.85, 0.09, 0.01), vec3(1.0, 0.62, 0.2), cool) * molten * (0.25 + 2.0 * cool) * (0.5 + n2);
      // Scorched: ragged, denser where the bolt went in, thrown out in rays.
      float rays = texture2D(uCracks, vec2(ang * 0.955, seed * 3.0)).b;
      float burnt = 1.0 - smoothstep(0.12, 0.60 + rays * 0.45, r + (n1 - 0.5) * 0.35);
      alpha = max(burnt * mix(0.66, 0.38, blink), cr.r * grown * 0.8) * (0.86 + 0.14 * n2);
    } else {
      float edge = 1.0 - smoothstep(0.96, 1.0, r);
      float cell = 1.0 - smoothstep(0.02, 0.07, hexEdge(vWorld * 1.35));
      // Cells die one by one.
      vec2 id = floor(vWorld * 1.35);
      float alive = step(age * 0.75, 0.15 + fract(sin(dot(id, vec2(12.99, 78.2)) + seed) * 43758.5));
      light += tint * cell * edge * alive * (cool * 1.5 + 0.12) * (0.6 + 0.4 * sin(uTime * 23.0 + id.x * 3.0));
      alpha = edge * 0.2 * cool + cell * edge * 0.25;
    }
  } else {
    // ── A ripple in standing water ──
    float w = age * 1.5;
    float rings = sin((r - w) * 34.0) * exp(-abs(r - w) * 7.0) * (1.0 - smoothstep(0.8, 1.6, r));
    light = tint * max(rings, 0.0) * 0.5; alpha = max(-rings, 0.0) * 0.35;
  }
  gl_FragColor = vec4(light * fade, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = clamp(alpha, 0.0, 1.0) * fade;
}`;

const SHELL_VERT = /* glsl */ `
attribute vec4 aPosR;
attribute vec4 aTint;     // colour, kind (0 pressure, 1 null field)
attribute vec4 aState;    // t 0..1, squash, seed, 1 for a discharge
varying vec3 vN;
varying vec3 vView;
varying vec3 vUnit;
varying vec4 vTint;
varying vec4 vState;
varying float vR;
void main() {
  vUnit = position; vTint = aTint; vState = aState; vR = aPosR.w;
  vec3 w = aPosR.xyz + position * vec3(1.0, aState.y, 1.0) * aPosR.w;
  vN = normalize(position / vec3(1.0, aState.y, 1.0));
  vView = cameraPosition - w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const SHELL_FRAG = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying vec3 vUnit;
varying vec4 vTint;
varying vec4 vState;
varying float vR;
uniform sampler2D uCracks;
uniform float uTime;
uniform float uDay, uBright;
float hexEdge(vec2 p) {
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(g.x, dot(g, s * 0.5));
}
void main() {
  float t = vState.x, away = length(vView);
  float facing = abs(dot(normalize(vN), vView / away));
  float rim = pow(1.0 - facing, 3.0);
  // Wrapped round the dome without a seam: two flat projections blended by slope.
  float up = smoothstep(0.45, 0.75, vUnit.y);
  float ang = atan(vUnit.z, vUnit.x);
  vec2 side = vec2(ang * 0.4775, vUnit.y * 0.55);
  float n = mix(texture2D(uCracks, side + vec2(0.0, -uTime * 0.25)).b, texture2D(uCracks, vUnit.xz * 0.6 + uTime * 0.11).b, up);
  float fade = (1.0 - t) * (1.0 - t);
  vec3 light;
  if (vTint.w < 0.5) {
    // A pressure front: only its silhouette, torn, gone in a quarter of a second.
    light = (vTint.rgb + 0.3 * fade) * rim * fade * smoothstep(0.25, 0.8, n) * 1.3;
  } else {
    vec2 q = vUnit.xz / (0.55 + vUnit.y * 0.75) * 5.0;
    float cell = 1.0 - smoothstep(0.02, 0.09, hexEdge(q));
    float sweep = exp(-pow((vUnit.y - (1.0 - t) * 1.1) * 7.0, 2.0));
    float base = exp(-vUnit.y * 9.0);
    light = vTint.rgb * (rim * (0.5 + 0.9 * n) + cell * (0.10 + 0.9 * sweep + 0.5 * smoothstep(0.55, 0.8, n)) + sweep * 0.25 + base * 0.5) * fade * 1.35;
  }
  // From inside, the shell right in front of the lens must not blind the player.
  light *= smoothstep(0.3, 2.5, away);
  if (vState.w > 0.5) light = mix(light, vec3(dot(light, vec3(0.25, 0.5, 0.25))), 0.4) * mix(0.35, 0.07, uBright); // a discharge shivers the air, it is no glass dome
  else light *= mix(vec3(1.0), vTint.rgb * 1.1, 0.7 * uDay);
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BEAM_VERT = /* glsl */ `
attribute vec4 aFrom;     // foot, width
attribute vec4 aTo;       // head, t 0..1
attribute vec4 aTint;     // colour, seed
varying vec2 vUv;
varying float vT;
varying vec4 vTint;
varying float vLen;
varying float vNear;
void main() {
  // Landing next to the player it must not white out the screen.
  vNear = mix(0.3, 1.0, smoothstep(1.5, 9.0, distance(cameraPosition.xz, aFrom.xz)));
  vec3 axis = aTo.xyz - aFrom.xyz;
  vec3 c = mix(aFrom.xyz, aTo.xyz, position.y);
  vec3 side = normalize(cross(axis, cameraPosition - c));
  vUv = position.xy; vT = aTo.w; vTint = aTint; vLen = length(axis);
  gl_Position = projectionMatrix * viewMatrix * vec4(c + side * position.x * aFrom.w, 1.0);
}`;
const BEAM_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vT;
varying vec4 vTint;
varying float vLen;
varying float vNear;
uniform sampler2D uCracks;
uniform float uTime;
void main() {
  float x = vUv.x * 2.0, y = vUv.y * vLen;
  float n = texture2D(uCracks, vec2(x * 0.12 + vTint.w, y * 0.06 - uTime * 1.7)).b;
  float m = texture2D(uCracks, vec2(x * 0.3 - vTint.w, y * 0.17 + uTime * 0.9)).b;
  float die = (1.0 - vT) * (1.0 - vT);
  // Collapses to a thread as it dies instead of just fading.
  float w = mix(0.06, 0.42, die);
  float shaft = exp(-pow(x / w, 2.0)) * (0.45 + 0.9 * n);
  float core = exp(-pow((x + (m - 0.5) * 0.12) / (w * 0.22), 2.0));
  float halo = max(exp(-x * x * 4.5) - 0.0111, 0.0) * 0.22;
  float ends = smoothstep(0.0, 0.01, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
  vec3 light = (vTint.rgb * (shaft * 0.9 + halo) + (vTint.rgb * 0.5 + 0.6) * core * 1.6 * vNear) * die * ends * vNear;
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Branching discharge figures, two side by side, and tiling noise in blue. */
function crackTexture(THREE: any): any {
  const S = 512, canvas = document.createElement("canvas");
  canvas.width = S * 2; canvas.height = S;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, S * 2, S);
  ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  const lines: number[][] = [];
  const grow = (x: number, y: number, a: number, len: number, w: number, cx: number, depth: number) => {
    for (let gone = 0; gone < len;) {
      const step = 5 + Math.random() * 11;
      a += (Math.random() - 0.5) * 1.05;
      // Keep running outwards however much it wriggles.
      const out = Math.atan2(y - S / 2, x - cx);
      if (Math.hypot(x - cx, y - S / 2) > 12) a += Math.atan2(Math.sin(out - a), Math.cos(out - a)) * 0.2;
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      if (Math.hypot(nx - cx, ny - S / 2) > S * 0.47) return;
      const taper = w * (1 - 0.75 * gone / len);
      lines.push([x, y, nx, ny, taper]);
      if (depth < 3 && Math.random() < 0.17) {
        grow(nx, ny, a + (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.6), (len - gone) * (0.35 + Math.random() * 0.4), taper * 0.62, cx, depth + 1);
      }
      x = nx; y = ny; gone += step;
    }
  };
  for (let k = 0; k < 2; k++) {
    const arms = 7 + k * 2, cx = S / 2 + k * S;
    for (let i = 0; i < arms; i++) {
      grow(cx, S / 2, (i + Math.random() * 0.7) / arms * Math.PI * 2, S * (0.26 + Math.random() * 0.26), 5.2, cx, 0);
    }
  }
  const stroke = (style: string, mul: number, add: number) => {
    ctx.strokeStyle = style;
    for (const [x0, y0, x1, y1, w] of lines) {
      ctx.lineWidth = w * mul + add; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  };
  stroke("rgb(0,16,0)", 5, 12); stroke("rgb(0,30,0)", 3, 5); stroke("rgb(0,60,0)", 1.5, 1);
  stroke("rgb(255,0,0)", 0.75, 0.6);
  const px = ctx.getImageData(0, 0, S * 2, S).data;
  // Noise repeats every half texture sideways and every texture upwards.
  const noise = new Float32Array(S * S);
  for (let cells = 8, amp = 1; cells <= 128; cells *= 2, amp *= 0.58) {
    const g = Float32Array.from({ length: cells * cells }, () => Math.random());
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const gx = x / S * cells, gy = y / S * cells, ix = Math.floor(gx), iy = Math.floor(gy);
      let fx = gx - ix, fy = gy - iy; fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
      const jx = (ix + 1) % cells, jy = (iy + 1) % cells;
      noise[y * S + x] += amp * ((g[iy * cells + ix] * (1 - fx) + g[iy * cells + jx] * fx) * (1 - fy)
        + (g[jy * cells + ix] * (1 - fx) + g[jy * cells + jx] * fx) * fy);
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of noise) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const out = new Uint8Array(px.buffer.slice(0));
  for (let y = 0; y < S; y++) for (let x = 0; x < S * 2; x++) {
    out[(y * S * 2 + x) * 4 + 2] = 255 * (noise[y * S + x % S] - lo) / (hi - lo);
  }
  const texture = new THREE.DataTexture(out, S * 2, S);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true;
  return texture;
}

/** One instanced draw call: `names` are vec4 attributes packed per instance. */
function batch(THREE: any, scene: any, name: string, shape: any, names: string[], capacity: number, material: any) {
  const stride = names.length * 4, geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", shape.attributes.position); geo.setIndex(shape.index);
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride);
  buffer.setUsage(THREE.DynamicDrawUsage);
  names.forEach((n, k) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = () => {};
  scene.add(mesh);
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    push(...values: number[]) { if (n < capacity) buffer.array.set(values, n++ * stride); },
    end() { geo.instanceCount = n; if (n) buffer.needsUpdate = true; },
    dispose() { scene.remove(mesh); geo.dispose(); material.dispose(); },
  };
}

export interface Zone {
  x: number; z: number; y: number;
  /** Metres. The owner may change it, and x/z, every frame. */
  radius: number;
  kind: ZoneKind;
  color: number;
  /** 0..1, how close it is to going off. */
  progress: number;
  /** 0..1 overall brightness. */
  fade: number;
  seed: number;
  /** Taken away. */
  gone?: boolean;
}

export function createStrikeFX(THREE: any, scene: any, particles: () => ParticleFX | null | undefined, low = false) {
  for (const [name, def] of Object.entries(PARTICLES)) particles()?.definePreset(name, def);
  const tints = new Map<number, string>();
  /** Registers the tinted particles of a caster the first time it is seen. */
  function tinted(color: number): string {
    let key = tints.get(color);
    if (!key) {
      tints.set(color, key = `strike${color.toString(16)}`);
      for (const [name, def] of Object.entries(TINTED)) particles()?.definePreset(key + name, def(color));
    }
    return key;
  }

  const uniforms = { uCracks: { value: crackTexture(THREE) }, uTime: { value: 0 }, uDay: { value: 1 }, uBright: { value: 1 } };
  const material = (vertexShader: string, fragmentShader: string, side: any, blending: any) => new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side, transparent: true, depthWrite: false, ...blending,
  });
  const add = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
  const over = { ...add, blendDst: THREE.OneMinusSrcAlphaFactor };
  const quad = new THREE.PlaneGeometry(1, 1);
  const strip = new THREE.PlaneGeometry(1, 1, 1, 12).translate(0, 0.5, 0);
  const dome = new THREE.SphereGeometry(1, low ? 28 : 48, low ? 10 : 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const ground = batch(THREE, scene, "strikeGround", quad, ["aPosR", "aTint", "aState"], ZONES + SCARS, material(GROUND_VERT, GROUND_FRAG, THREE.DoubleSide, over));
  const shells = batch(THREE, scene, "strikeShells", dome, ["aPosR", "aTint", "aState"], SHELLS, material(SHELL_VERT, SHELL_FRAG, THREE.DoubleSide, add));
  const beams = batch(THREE, scene, "strikeBeams", strip, ["aFrom", "aTo", "aTint"], BEAMS, material(BEAM_VERT, BEAM_FRAG, THREE.DoubleSide, add));
  ground.mesh.renderOrder = 31; shells.mesh.renderOrder = 35; beams.mesh.renderOrder = 35;

  // Permanent, never hidden: the visible light count is baked into every shader.
  const light = new THREE.PointLight(0xffffff, 0, 16, 1.7);
  light.name = "DroneImpactSharedLight";
  scene.add(light);

  const zones: Zone[] = [];
  const scars: any[] = [], domes: any[] = [], shafts: any[] = [], flashes: any[] = [];
  const colour = new THREE.Color();
  const rgb = (hex: number) => { colour.setHex(hex); return [colour.r, colour.g, colour.b] as const; };
  const keep = (list: any[], item: any, max: number) => { if (list.length >= max) list.shift(); list.push(item); return item; };
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  let timeScale = 1;

  function shell(x: number, y: number, z: number, radius: number, color: number, life: number, field = 0, squash = 0.7, faint = false) {
    keep(domes, { x, y, z, radius, rgb: rgb(color), life, age: 0, field, squash, faint, seed: Math.random() }, SHELLS);
  }

  /** A shaft of light between two points, dying in `life` seconds. */
  function beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: number, width = 1.4, life = 0.3) {
    keep(shafts, { ax, ay, az, bx, by, bz, rgb: rgb(color), width, life, age: 0, seed: Math.random() }, BEAMS);
  }

  function spawn(x: number, y: number, z: number, color: number, radius = 2, kind: StrikeKind = "strike") {
    radius = Math.max(0.4, Math.min(8, radius));
    const fx = particles(), key = tinted(color), floor = Math.max(0.03, Math.min(y, 0.12) - 0.05);
    // Repeated strikes on one spot must not pile up scars or dust.
    const crowded = scars.some(s => s.age < 0.25 && Math.hypot(s.x - x, s.z - z) < 1.2);
    const size = radius / 2.5;
    keep(scars, {
      x, z, y: floor + Math.random() * 0.012, radius, rgb: rgb(color), age: 0, key, next: 0.1, seed: Math.random(),
      kind: kind === "emp" ? GROUND.fieldScar : kind === "blink" ? GROUND.blinkScar : GROUND.scar,
      life: kind === "strike" ? SCAR_LIFE : kind === "blink" ? 5 : 1.6,
    }, SCARS);
    flashes.push({ x, z, y: 1.1, rgb: rgb(color), age: 0, power: kind === "emp" ? 34 : kind === "blink" ? 38 : 60 });
    if (flashes.length > 6) flashes.shift();
    if (kind === "emp") shell(x, 0, z, radius, color, 0.7, 1, 0.62);
    else shell(x, 0, z, radius * (kind === "blink" ? 0.9 : 1.35), color, 0.17, 0, kind === "blink" ? 1.3 : 0.28, (color & 255) > color >> 16);
    if (!fx) return;
    const at = { x, y: floor + 0.08, z }, up = { x: 0, y: 1, z: 0 };
    fx.emit("strikeFlash", { x, y: 0.35, z }, up, { scale: size * 0.8 });
    fx.emit(key + "Spark", at, up, { intensity: crowded ? 0.3 : kind === "strike" ? 1.1 : 0.7 });
    if (crowded) return;
    fx.emit(key + "Vapor", at, up, { intensity: kind === "blink" ? 1.8 : 1, scale: Math.sqrt(size) });
    // Dust rolls out along the floor, faster than it rises.
    const puffs = Math.round((low ? 8 : 18) * (kind === "strike" ? 1 : 0.7)), spin = Math.random() * 6.28;
    for (let i = 0; i < puffs; i++) {
      const a = spin + (i + rand(-0.3, 0.3)) / puffs * Math.PI * 2, v = rand(5, 9) * Math.sqrt(size) * (kind === "emp" ? 1.5 : 1);
      fx.spawn("strikeDustRing", x + Math.cos(a) * 0.3, 0.22, z + Math.sin(a) * 0.3, Math.cos(a) * v, rand(0.2, 0.9), Math.sin(a) * v, 0, 0, kind === "strike" ? 1 : 0.75);
    }
    if (kind !== "strike") return;
    fx.emit("strikePlume", at, up, { scale: Math.sqrt(size) });
    fx.emit("strikeRubble", at, up);
    fx.emit("strikeGrit", at, up);
    fx.emit("strikeMolten", at, up);
  }

  /** A drop landing in standing water. */
  function ripple(x: number, y: number, z: number, radius = 0.45) {
    keep(scars, { x, y: y + 0.012, z, radius, rgb: [0.62, 0.72, 0.8], age: 0, key: "", next: Infinity, seed: 0, kind: GROUND.ripple, life: 0.8 }, SCARS);
  }

  function addZone(x: number, z: number, radius: number, color: number, kind: ZoneKind, y = 0.04): Zone {
    const zone: Zone = { x, z, y, radius, color, kind, progress: 0, fade: 0, seed: Math.random() };
    return keep(zones, zone, ZONES);
  }
  function removeZone(zone: Zone) { zone.gone = true; const i = zones.indexOf(zone); if (i >= 0) zones.splice(i, 1); }

  /** Sparks drawn in to a drone gathering a charge. Call every frame. */
  const pull = { due: 0 };
  function gather(x: number, y: number, z: number, color: number, dt: number, radius = 1.3, rate = 46) {
    const fx = particles(); if (!fx) return;
    for (pull.due += dt * rate; pull.due >= 1; pull.due--) {
      const a = Math.random() * 6.283, h = rand(-1, 1), c = Math.sqrt(1 - h * h), r = radius * rand(0.7, 1.2), v = -r / 0.38;
      const dx = Math.cos(a) * c, dz = Math.sin(a) * c;
      fx.spawn(tinted(color) + "Mote", x + dx * r, y + h * r, z + dz * r, dx * v, h * v, dz * v);
    }
  }

  function update(dt: number) {
    dt = Math.max(0, dt) * timeScale;
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 600;
    uniforms.uBright.value = airLight(scene, uniforms.uDay.value);
    const fx = particles();

    ground.begin();
    for (let i = scars.length - 1; i >= 0; i--) {
      const s = scars[i];
      s.age += dt;
      if (s.age >= s.life) { scars.splice(i, 1); continue; }
      ground.push(s.x, s.y, s.z, s.radius, ...s.rgb, s.kind, s.age, 0, Math.min(1, (s.life - s.age) / (s.life * 0.35)), s.seed);
      // Current jumping between the cracks, then thin smoke.
      if (fx && s.kind !== GROUND.fieldScar && s.age > s.next && s.age < 2.6) {
        s.next = s.age + rand(0.05, 0.09) * (1 + s.age * 1.8);
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s.radius * 0.6;
        const px = s.x + Math.cos(a) * r, pz = s.z + Math.sin(a) * r;
        if (s.age < 1.5) fx.spawn(s.key + "Arc", px, 0.18, pz, 0, 0, 0, 0, 0, rand(0.6, 1.25));
        if (Math.random() < 0.45) fx.spawn("strikeSmoke", px * 0.5 + s.x * 0.5, 0.15, pz * 0.5 + s.z * 0.5, rand(-0.2, 0.2), rand(0.4, 1), rand(-0.2, 0.2));
      }
    }
    for (const z of zones) {
      ground.push(z.x, z.y, z.z, Math.max(0.05, z.radius), ...rgb(z.color), GROUND[z.kind], 0, z.progress, z.fade, z.seed);
      if (fx && z.kind !== "safe" && Math.random() < dt * (18 + 40 * z.progress)) {
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * z.radius;
        fx.spawn(tinted(z.color) + "Mote", z.x + Math.cos(a) * r, 0.08, z.z + Math.sin(a) * r, 0, rand(1.2, 3.2), 0);
      }
    }
    ground.end();

    shells.begin();
    for (let i = domes.length - 1; i >= 0; i--) {
      const d = domes[i];
      d.age += dt;
      const t = d.age / d.life;
      if (t >= 1) { domes.splice(i, 1); continue; }
      shells.push(d.x, d.y, d.z, d.radius * (1 - Math.pow(1 - t, 3)) + 0.05, ...d.rgb, d.field, t, d.squash, d.seed, d.faint ? 1 : 0);
    }
    shells.end();

    beams.begin();
    for (let i = shafts.length - 1; i >= 0; i--) {
      const b = shafts[i];
      b.age += dt;
      const t = b.age / b.life;
      if (t >= 1) { shafts.splice(i, 1); continue; }
      beams.push(b.ax, b.ay, b.az, b.width, b.bx, b.by, b.bz, t, ...b.rgb, b.seed);
    }
    beams.end();

    let best = 0;
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.age += dt;
      if (f.age > 1.4) { flashes.splice(i, 1); continue; }
      // The sun drowns a spark. Fire is let off: a blast has to be felt at noon too.
      const power = f.power * (f.rgb[2] > f.rgb[0] ? 1 - .8 * uniforms.uBright.value : 1) * (Math.exp(-f.age * 11) + 0.09 * Math.exp(-f.age * 2.6) * (0.7 + 0.3 * Math.sin(f.age * 71)));
      if (power > best) { best = power; light.color.setRGB(f.rgb[0], f.rgb[1], f.rgb[2]); light.position.set(f.x, f.y, f.z); }
    }
    light.intensity = best;
  }

  return {
    spawn, update, beam, shell, ripple, gather, addZone, removeZone,
    /** 1 in daylight, 0 in a blackout: warnings are brighter against a sunlit floor. */
    setDaylight(v: number) { uniforms.uDay.value = v; },
    clear() {
      zones.length = scars.length = domes.length = shafts.length = flashes.length = 0;
      light.intensity = 0;
      for (const b of [ground, shells, beams]) { b.begin(); b.end(); }
    },
    setTimeScale(scale: number) { timeScale = Math.max(0, Math.min(2, scale)); },
    get activeCount() { return scars.length; },
    get lightIntensity() { return light.intensity; },
    dispose() {
      ground.dispose(); shells.dispose(); beams.dispose();
      quad.dispose(); strip.dispose(); dome.dispose(); uniforms.uCracks.value.dispose();
      scene.remove(light); light.dispose();
    },
  };
}
export type StrikeFX = ReturnType<typeof createStrikeFX>;
