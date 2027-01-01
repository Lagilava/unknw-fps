// The arena's weather and time of day. Whoever runs Grid 07 also runs its sky: every wave of the
// ten has its own light, weather and mood, and the change sweeps over the map as the wave starts.
//
// One lerped state drives everything: the sky dome, the image-based light baked from that same
// sky, the sun and its shadows, the height fog in every material, wet ground, light lines, rain
// and drifting particles. Uniforms and intensities only: no light is added, removed or hidden
// and no shader is recompiled when the weather changes.
//
// WebGL only. WebGPU keeps the plain HDR sky (createArenaWeather returns null there).
import type * as ThreeTypes from "three";
import type { StreetLight } from "./street_light";
import type { LampAir } from "./lamp_light";
import { createRain, LAMP_GLSL } from "./rain";
import { filmLook, mixLook } from "./color_grade";
import type { Film, Look } from "./color_grade";

type Vec4 = { x: number; y: number; z: number; w: number };
type RGB = [number, number, number];

interface Weather {
  name: string;
  /** Degrees. The sun (or moon) is a lamp the arena moves around. */
  sunAz: number; sunEl: number; sunColor: number; sun: number;
  zenith: number; mid: number; horizon: number; glow: number; glowPower: number;
  cloudLit: number; cloudShade: number; clouds: number; overcast: number; stars: number;
  /** Strength of the light baked from the sky. */
  env: number;
  /** Aerial haze (exp2) and the low mist layer. */
  haze: number; mist: number; shaft: number;
  wet: number; rain: number; wind: number;
  motes: number; moteColor: number; moteSize: number; moteFall: number; sheets: number;
  /** Lit windows, beams, lamp glow. */
  night: number; storm: number;
  /** Light lines in the slab, walls and towers. */
  lines: number; lineColor: number;
  /** The dome's panels, seen faintly through the sky. */
  lattice: number;
  /** White balance, as an eye adapts: takes back part of the light's own colour, so white paint looks white
   *  and only the sky and sunlit walls stay coloured. */
  eye: [number, number, number];
  /** What the camera's meter reads on an ordinary view of this weather (camera_exposure.ts). Changed the light? Measure it again. */
  meter: number;
  /** Cinematic Mode's colours for this weather, where they differ from CINEMATIC_LOOK. */
  film: Film;
}

// Kept soft on purpose. Players called the brightness artificial when the shade was lit nearly as much as the sunny side,
// the haze and glow lay over everything and the light lines outshone the sun. The sunnier the wave, the lower `env`.
const BASE: Weather = {
  name: "GOLDEN CYCLE",
  sunAz: -39, sunEl: 30, sunColor: 0xffcf98, sun: 5.6,
  zenith: 0x2a5f9c, mid: 0x7fa9c9, horizon: 0xb9bdbd, glow: 0xffb469, glowPower: 0.33,
  cloudLit: 0xffecd2, cloudShade: 0x8794b0, clouds: 0.85, overcast: 0, stars: 0,
  env: 0.5, haze: 0.00289, mist: 0.004, shaft: 1,
  wet: 0.22, rain: 0, wind: 0.25,
  motes: 0.5, moteColor: 0xffd9a0, moteSize: 0.022, moteFall: 0.05, sheets: 0,
  night: 0.12, storm: 0, lines: 0.256, lineColor: 0x56dcff, lattice: 0.35, eye: [1.03, 1, 0.96], meter: -2.55,
  film: { curve: 0.25, vignette: 0.4, shadowTint: [-0.03, 0, 0.034], highTint: [0.046, 0.018, -0.034] },
};

/** Index 0 is the menu; 1..9 are the waves. Wave 10 is the blackout, which the game lights itself. */
export const WEATHER: Weather[] = [
  { ...BASE, name: "STANDBY", meter: -3.65, eye: [0.93, 1.05, 0.94],
    film: { adapt: 0.3, curve: 0.21, shadowTint: [-0.03, -0.004, 0.034], highTint: [0.04, 0.014, -0.024] },
    sunAz: -72, sunEl: 5, sunColor: 0xff8f5a, sun: 2.4,
    zenith: 0x16234a, mid: 0x54476f, horizon: 0xbd8078, glow: 0xff8a4a, glowPower: 0.715,
    cloudLit: 0xff9a78, cloudShade: 0x40355c, clouds: 0.9, stars: 0.35,
    env: 0.64, haze: 0.00408, mist: 0.01, wet: 0.7, night: 0.85, lines: 0.896, lattice: 0.42, motes: 0.5, moteColor: 0xffa777 },
  BASE,
  { ...BASE, name: "VIOLET HOUR", meter: -3.45, eye: [0.92, 1.06, 0.93],
    film: { glow: 1.5, adapt: 0.55, shadowTint: [-0.022, -0.008, 0.04], highTint: [0.034, 0.006, -0.008] },
    sunAz: -58, sunEl: 8, sunColor: 0xffa384, sun: 3.2,
    zenith: 0x1f3263, mid: 0x5f6480, horizon: 0x9d96a3, glow: 0xff9474, glowPower: 0.413,
    cloudLit: 0xffa090, cloudShade: 0x4c3f6c, clouds: 0.95, stars: 0.25,
    env: 0.763, haze: 0.00374, mist: 0.008, wet: 0.35, night: 0.75, lines: 0.759, lattice: 0.38, moteColor: 0xff9fb4 },
  { ...BASE, name: "RAIN", meter: -2.95, eye: [1.1, 1.01, 0.92],
    film: { adapt: 0.75, saturation: 0.8, curve: 0.23, shadowTint: [-0.028, 0, 0.022], highTint: [-0.004, 0.002, 0.004] },
    sunAz: -30, sunEl: 48, sunColor: 0xb9cede, sun: 0.75,
    zenith: 0x3c4d5a, mid: 0x5c7280, horizon: 0x7f949e, glow: 0x9fb4be, glowPower: 0.165,
    cloudLit: 0x93a6b0, cloudShade: 0x36444f, clouds: 1, overcast: 1, env: 0.81,
    haze: 0.0098, mist: 0.024, shaft: 0.15, wet: 1, rain: 0.85, wind: 0.55, motes: 0,
    night: 0.6, lines: 0.765, lattice: 0.25 },
  { ...BASE, name: "AFTERGLOW", meter: -3.35, eye: [0.95, 1.03, 0.99],
    film: { adapt: 0.4, teal: 0.35, shadowTint: [-0.045, 0.004, 0.034], highTint: [0.05, 0.014, -0.036] },
    sunAz: -128, sunEl: 9, sunColor: 0xffae6e, sun: 4.2,
    zenith: 0x1b4478, mid: 0x6c859c, horizon: 0xb3a193, glow: 0xff9c58, glowPower: 0.33,
    cloudLit: 0xffbd7c, cloudShade: 0x5b5f7e, clouds: 0.95, env: 0.475,
    haze: 0.00323, mist: 0.012, wet: 0.95, wind: 0.15, motes: 0.25, night: 0.4, lines: 0.462, lattice: 0.4 },
  { ...BASE, name: "DUST STORM", meter: -2.85, eye: [0.84, 1.01, 1.3],
    film: { glow: 1.2, adapt: 0.7, saturation: 0.9, curve: 0.25, shadowTint: [-0.03, 0, 0.03], highTint: [0.034, 0.014, -0.02] },
    sunAz: -20, sunEl: 34, sunColor: 0xffb066, sun: 3.4,
    zenith: 0x46586c, mid: 0x7d7a74, horizon: 0x927c66, glow: 0xffb765, glowPower: 0.33,
    cloudLit: 0xc9a273, cloudShade: 0x54504c, clouds: 0.7, overcast: 0.8, env: 0.537,
    haze: 0.00697, mist: 0.017, shaft: 0.6, wet: 0, wind: 1,
    motes: 1, moteColor: 0xe0a465, moteSize: 0.026, moteFall: 0.35, sheets: 1,
    night: 0.5, lines: 0.855, lineColor: 0x5fe0ff, lattice: 0.15 },
  { ...BASE, name: "NIGHT CYCLE", meter: -3.7, eye: [1.2, 1.04, 0.78],
    film: { glow: 1.5, adapt: 0, teal: 0.8, saturation: 0.86, shadowTint: [-0.07, 0.01, 0.046], highTint: [0.052, 0.014, -0.054] },
    sunAz: -50, sunEl: 42, sunColor: 0xb4ceff, sun: 2.3,
    zenith: 0x070e24, mid: 0x14294b, horizon: 0x2a5570, glow: 0x5f9ad8, glowPower: 0.248,
    cloudLit: 0x3a5378, cloudShade: 0x0c1630, clouds: 0.6, stars: 1, env: 2.46,
    haze: 0.00442, mist: 0.015, shaft: 0.35, wet: 0.6, wind: 0.15,
    motes: 0.6, moteColor: 0x7fe4ff, moteSize: 0.018, moteFall: -0.12, night: 1, lines: 1.36, lattice: 0.5 },
  { ...BASE, name: "THUNDERSTORM", meter: -3.6, eye: [1.1, 1.01, 0.91],
    film: { glow: 1.5, adapt: 0, teal: 0.7, saturation: 0.84, shadowTint: [-0.065, 0.008, 0.046], highTint: [0.05, 0.014, -0.05] },
    sunAz: -50, sunEl: 50, sunColor: 0xb0c2d8, sun: 1.1,
    zenith: 0x11161f, mid: 0x232e3a, horizon: 0x3a4a55, glow: 0x58707f, glowPower: 0.11,
    cloudLit: 0x56646f, cloudShade: 0x0f1826, clouds: 1, overcast: 1, env: 2.2,
    haze: 0.0102, mist: 0.03, shaft: 0.1, wet: 1, rain: 1, wind: 0.95, motes: 0,
    night: 1, storm: 1, lines: 1.3, lattice: 0.4 },
  { ...BASE, name: "ASHFALL", meter: -3.55, eye: [0.76, 1.07, 1.22],
    film: { adapt: 0.6, curve: 0.25, blackPoint: -0.005, shadowTint: [-0.04, 0.002, 0.034], highTint: [0.05, 0.008, -0.034] },
    sunAz: -34, sunEl: 21, sunColor: 0xff8a62, sun: 4.4,
    zenith: 0x2a2b36, mid: 0x474a52, horizon: 0x685853, glow: 0xff6a3a, glowPower: 0.385,
    cloudLit: 0xa06e5c, cloudShade: 0x2c2328, clouds: 1, overcast: 0.75, env: 0.85,
    haze: 0.00612, mist: 0.012, shaft: 0.8, wet: 0.1, wind: 0.3,
    motes: 1, moteColor: 0xb8aaa4, moteSize: 0.034, moteFall: 0.55, night: 0.7, lines: 0.872, lineColor: 0xff6a3c, lattice: 0.4 },
  { ...BASE, name: "WHITEOUT", meter: -2.45, eye: [1.09, 1, 0.93],
    film: { adapt: 1, saturation: 0.74, curve: 0.46, blackPoint: 0.012, shadowTint: [-0.018, 0, 0.018], highTint: [0.006, 0.003, -0.004] },
    sunAz: -39, sunEl: 26, sunColor: 0xfff0dc, sun: 1.9,
    zenith: 0x5f7684, mid: 0x7d929d, horizon: 0x8d9fa8, glow: 0xf4ead8, glowPower: 0.248,
    cloudLit: 0xa9bac2, cloudShade: 0x71858f, clouds: 0.4, overcast: 0.6, env: 0.655,
    haze: 0.00952, mist: 0.03, shaft: 0.5, wet: 0.75, wind: 0.08,
    motes: 0.8, moteColor: 0xf2f8fa, moteSize: 0.02, moteFall: 0.25, night: 0.5, lines: 0.902, lattice: 0 },
];

export function weatherFor(wave: number): Weather {
  return wave <= 0 ? WEATHER[0] : WEATHER[((wave - 1) % 10) + 1] || WEATHER[1];
}

// ── Fog shared by every built-in material ───────────────────────────────────
// Plain objects, not Vector4s: three clones vectors per material but shares plain objects by
// reference, so one write here reaches every material in the scene.
const v4 = (x = 0, y = 0, z = 0, w = 0): Vec4 => ({ x, y, z, w });
const set4 = (o: Vec4, x: number, y: number, z: number, w: number) => { o.x = x; o.y = y; o.z = z; o.w = w; };
const fogSun = v4(0, 1, 0, 0);   // direction to the sun, in-scatter strength
const fogGlow = v4(1, 1, 1, 0);  // in-scatter colour, seconds
const fogMist = v4(0, 0.55, 0, 0); // mist density, falloff per metre, breakup, unused

/** Call before any material compiles. */
export function installArenaFog(THREE: typeof ThreeTypes) {
  const C = THREE.ShaderChunk as any;
  if (C.fog_fragment.includes("rbFogSun")) return;
  C.fog_pars_vertex = "#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vRbFogView;\n#endif\n";
  C.fog_vertex = "#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vRbFogView = mvPosition.xyz;\n#endif\n";
  C.fog_pars_fragment = C.fog_pars_fragment.replace("varying float vFogDepth;", `varying float vFogDepth;
    varying vec3 vRbFogView;
    uniform vec4 rbFogSun, rbFogGlow, rbFogMist;`);
  C.fog_fragment = /* glsl */`
  #ifdef USE_FOG
    float fogFactor;
    {
      float rbD = length(vRbFogView);
      vec3 rbDir = (vec4(vRbFogView / max(rbD, 1e-4), 0.0) * viewMatrix).xyz;
      #ifdef FOG_EXP2
        fogFactor = 1.0 - exp(-fogDensity * fogDensity * rbD * rbD);
      #else
        fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      // Mist lies on the ground: exact integral of density * exp(-falloff * height) along the ray.
      float rbK = rbFogMist.y * rbDir.y * rbD;
      float rbI = rbFogMist.x * exp(-rbFogMist.y * max(cameraPosition.y, 0.0)) * rbD
        * (abs(rbK) > 1e-3 ? (1.0 - exp(-clamp(rbK, -8.0, 8.0))) / rbK : 1.0);
      vec3 rbAt = cameraPosition + rbDir * min(rbD, 26.0);
      rbI *= 1.0 + rbFogMist.z * (sin(rbAt.x * 0.21 + rbFogGlow.w * 0.23) * sin(rbAt.z * 0.17 - rbFogGlow.w * 0.17)
        + 0.5 * sin(rbAt.x * 0.47 - rbAt.z * 0.39 + rbFogGlow.w * 0.31));
      fogFactor = 1.0 - (1.0 - fogFactor) * exp(-min(max(rbI, 0.0), 1.6));
      float rbS = max(dot(rbDir, rbFogSun.xyz), 0.0);
      vec3 rbAir = fogColor + rbFogGlow.rgb * (rbFogSun.w * (0.75 * pow(rbS, 14.0) + 0.3 * rbS * rbS * rbS));
      #ifdef RB_CITY_AIR
        // The far city fades into the sky right behind it, and the haze thins out with height.
        float rbUp = max(rbDir.y, 0.0), rbTall = max(rbDir.y * rbD, 1.0) / 85.0;
        rbAir = mix(mix(fogColor, rbAirMid.rgb, smoothstep(-rbAirMid.w, 0.26 - rbAirMid.w, rbUp)), rbAirZenith.rgb, smoothstep(0.12, 0.85, rbUp));
        rbAir = rbAir * mix(.86, .95, rbAirZenith.w) + rbFogGlow.rgb * (rbFogSun.w * (0.36 * pow(rbS, 7.0) + 0.3 * pow(rbS, 40.0)));
        fogFactor = 1.0 - exp(-(fogDensity * fogDensity * rbD * rbD * mix(.75, 1.0, rbAirZenith.w) + min(max(rbI, 0.0), 1.6) * .8) * mix((1.0 - exp(-rbTall)) / rbTall, 1.0, rbAirZenith.w * .7));
      #endif
      #ifdef RB_AIR_SHADE
        rbAir *= RB_AIR_SHADE;
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, rbAir, fogFactor);
    }
  #endif`;
  for (const lib of Object.values(THREE.ShaderLib) as any[]) {
    if (!lib.uniforms?.fogColor) continue;
    lib.uniforms.rbFogSun = { value: fogSun };
    lib.uniforms.rbFogGlow = { value: fogGlow };
    lib.uniforms.rbFogMist = { value: fogMist };
  }
}

const HASH = /* glsl */`
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
  // xy = offset from the hexagon's centre, z = distance to its edge, w = id
  vec4 hexGrid(vec2 p) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 c = floor(vec4(p, p - vec2(.5, 1.0)) / s.xyxy) + .5;
    vec4 h = vec4(p - c.xy * s, p - (c.zw + .5) * s);
    vec4 r = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 9.73);
    vec2 a = abs(r.xy);
    return vec4(r.xy, .5 - max(dot(a, s * .5), a.x), h12(r.zw * 7.31));
  }`;

const SKY_VERTEX = /* glsl */`
  varying vec3 vDir;
  // As far away as depth goes, so it can be drawn last and only where nothing stands in front of it.
  void main() { vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }`;

const SKY_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vDir;
  uniform sampler2D uMapA, uMapB;
  uniform vec3 uZenith, uMid, uHorizon, uGlow, uCloudLit, uCloudShade, uSunDir, uSunColor, uLine;
  uniform float uTurnA, uTurnB, uBlend, uClouds, uOvercast, uStars, uGlowPower, uLattice, uSweep, uTime, uFlash, uFlashAz, uBake, uDisc;
  ${HASH}
  // How much cloud, and how light it is: the two halves of a picture (loadSkies).
  vec2 photo(sampler2D sky, vec2 at) {
    float y = clamp(at.y, .002, .998) * .5;
    return vec2(textureLod(sky, vec2(at.x, y), 0.0).r, textureLod(sky, vec2(at.x, y + .5), 0.0).r);
  }
  void main() {
    vec3 d = normalize(vDir);
    float el = d.y, s = max(dot(d, uSunDir), 0.0);
    float up = max(el, 0.0);
    vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.26, up));
    c = mix(c, uZenith, smoothstep(0.12, 0.85, up));

    // Real clouds: a photograph for every weather, used for their shape and shading only. A change dissolves one into the next.
    float az = atan(d.z, d.x);
    vec2 at = vec2((3.14159265 - az) / 6.2831853 + uTime * 0.00022, acos(clamp(up, 0.0, 1.0)) / 1.5707963);
    vec2 sky = photo(uMapB, at + vec2(uTurnB, 0.0));
    if (uBlend < 1.0) sky = mix(photo(uMapA, at + vec2(uTurnA, 0.0)), sky, uBlend);
    float cloud = sky.x * uClouds * smoothstep(-0.02, 0.10, el), thick = sky.y;
    if (uOvercast > 0.0) {
      // Weather closes the gaps in the photograph, and something keeps moving in it.
      vec2 op = d.xz / (up + 0.16) * 0.9 + uTime * vec2(.012, .007);
      float n = vn(op) * .5 + vn(op * 2.1 + 5.0) * .27 + vn(op * 4.7 - uTime * .02) * .15 + vn(op * 9.9 + 2.0) * .08;
      cloud = mix(cloud, 1.0, uOvercast * .8 * smoothstep(.0, .12, el));
      thick = mix(thick, smoothstep(.3, .74, n), uOvercast * .22);
    }
    vec3 cc = mix(uCloudShade, uCloudLit, thick);
    cc += uGlow * uGlowPower * pow(s, 9.0) * 0.8;                 // lit from behind near the sun
    c += uGlow * uGlowPower * (0.55 * pow(s, 5.0) + 0.9 * pow(s, 40.0)) * (1.0 - 0.5 * cloud);
    // Stars sit behind the cloud.
    if (uStars > 0.0 && el > 0.0) {
      vec2 sp = vec2(az * 85.0, el * 110.0);
      float sh = h12(floor(sp));
      float tw = .6 + .4 * sin(uTime * (1.0 + sh * 3.0) + sh * 60.0);
      c += vec3(.75, .88, 1.0) * uStars * step(.955, sh) * smoothstep(.05 + .22 * fract(sh * 91.), .0, length(fract(sp) - .5 - .3 * vec2(fract(sh * 37.) - .5, fract(sh * 71.) - .5))) * tw * smoothstep(.04, .3, el) * 1.3;
    }
    // The sun is a bank of lamps: a hexagon of hexagons, plain only when you look at it.
    if (uDisc > 0.0) {
      vec3 sx = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0))), sy = cross(sx, uSunDir);
      vec2 q = vec2(dot(d, sx), dot(d, sy)) * step(0.0, dot(d, uSunDir)) + step(dot(d, uSunDir), 0.0);
      vec2 a = abs(q);
      float hexR = max(dot(a, vec2(.5, .8660254)), a.x);
      float disc = 1.0 - smoothstep(.043, .0455, hexR);
      float cell = smoothstep(.02, .16, hexGrid(q * 95.0).z);
      c = mix(c, uSunColor * uDisc * (.5 + .7 * cell), disc * (1.0 - cloud * .75));
    }
    c = mix(c, cc, cloud * 0.88);

    // Lightning lights the cloud from inside, on one side of the sky.
    float fl = uFlash * (.25 + .75 * smoothstep(-.2, 1.0, cos(az - uFlashAz))) * (.35 + .65 * cloud);
    c += vec3(.62, .74, 1.0) * fl * (.5 + 1.2 * smoothstep(.1, .8, thick));

    if (uBake < 0.5) {
      // The dome: panels you can just make out, edges that light when the arena changes the sky.
      vec2 dp = d.xz / (up + 0.34) * 7.0;
      vec4 hx = hexGrid(dp);
      float w = fwidth(dp.x) + fwidth(dp.y);
      float edge = 1.0 - smoothstep(.012, .02 + w, hx.z);
      float seen = smoothstep(.03, .22, el);
      float r = acos(clamp(d.y, 0.0, 1.0)) / 1.5708;                 // 0 overhead, 1 at the horizon
      float ring = exp(-pow((r - uSweep) * 9.0, 2.0)) * step(uSweep, 1.4);
      float tone = (hx.w - .5) * .05 * uLattice;
      float glint = smoothstep(.985, 1.0, sin(uTime * .35 + hx.w * 90.0)) * uLattice;
      c *= 1.0 + tone * seen;
      c += uLine * seen * (edge * (.05 * uLattice + .55 * ring) + (.05 * ring + .035 * glint) * smoothstep(0.0, .3, hx.z));
    }
    // Below the horizon: the haze, or, for the baked light, ground bounce.
    float under = smoothstep(0.0, -0.10, el);
    c = mix(c, uBake > 0.5 ? (uHorizon * .5 + uMid * .25) * vec3(.42, .40, .37) : uHorizon + uGlow * uGlowPower * .3 * s * s * s, under);
    gl_FragColor = vec4(max(c, 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Things that fall or drift around the camera. All motion is in the vertex shader. */
const FALL_COMMON = /* glsl */`
  attribute vec4 seed;
  uniform vec3 uEye, uVel;
  uniform float uTime, uAmount;
  uniform sampler2D uRoof;
  uniform vec4 uRoofBox;   // x0, z0, width, depth
  varying vec2 vP; varying float vA;
  ${HASH}
  float covered(vec3 p) {
    vec2 r = (p.xz - uRoofBox.xy) / uRoofBox.zw;
    return (r.x > 0. && r.y > 0. && r.x < 1. && r.y < 1. && p.y < 5.3) ? step(.5, texture2D(uRoof, r).r) : 0.;
  }`;
const MOTE_VERTEX = /* glsl */`${FALL_COMMON}
  uniform float uSize, uSheets;
  uniform vec3 uLamp;
  ${LAMP_GLSL}
  varying float vSheet; varying vec3 vLamp;
  void main() {
    vSheet = step(seed.w, .05);
    vec3 box = vSheet > .5 ? vec3(60., 9., 60.) : vec3(26., 11., 26.);
    vec3 q = seed.xyz * box + uVel * uTime * (.6 + .8 * seed.y);
    q += vec3(sin(uTime * .6 + seed.x * 40.), sin(uTime * .43 + seed.z * 31.) * .5, cos(uTime * .5 + seed.y * 37.)) * .5;
    vec3 p = mod(q - uEye + box * .5, box) - box * .5 + uEye;
    float dist = distance(p, uEye);
    vP = position.xy * 2.;
    float size = uSize * (.45 + 1.1 * fract(seed.w * 57.)), fade;
    if (vSheet > .5) { size = 7. + 7. * seed.x; fade = uSheets * smoothstep(5., 13., dist) * (1. - smoothstep(20., 30., dist)); p.y = abs(p.y) * .55 + 1.; }
    else fade = step(fract(seed.w * 13.7), uAmount) * smoothstep(.5, 1.6, dist) * (1. - smoothstep(8., 13., dist));
    vA = fade * step(0., p.y);
    vLamp = lampLight(p) * (vSheet > .5 ? .1 : .6); // dust shines where it drifts through a lamp's light
    vec4 mv = viewMatrix * vec4(p, 1.);
    mv.xy += position.xy * size * (vSheet > .5 ? vec2(1.6, .7) : vec2(1.));
    gl_Position = vA > 0. ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;

const SHIELD_VERTEX = /* glsl */`
  varying vec3 vW;
  void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const SHIELD_FRAGMENT = /* glsl */`
  varying vec3 vW;
  uniform vec3 uEye, uLine;
  uniform float uTime, uGain, uSweep;
  ${HASH}
  void main() {
    float u = abs(vW.x) > 75.3 ? vW.z : vW.x;
    vec2 p = vec2(u, vW.y) * .55;
    vec4 hx = hexGrid(p);
    float w = fwidth(p.x) + fwidth(p.y);
    float edge = 1. - smoothstep(.02, .035 + w, hx.z);
    float near = 1. - smoothstep(3., 20., distance(vW, uEye));
    float up = 1. - smoothstep(0., 30., vW.y);
    float wave = smoothstep(.93, 1., sin(vW.y * .22 - uTime * .7 + hx.w * 1.4));
    float sweep = exp(-pow((vW.y / 30. - (1. - uSweep) * 1.6) * 5., 2.)) * step(uSweep, 1.);
    float a = edge * (.008 + .035 * wave + .55 * near * near + .22 * sweep) + (.10 * near * near + .05 * sweep) * hx.w;
    a += exp(-vW.y * 2.2) * .5;
    gl_FragColor = vec4(uLine * a * up * uGain, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const BEAM_VERTEX = /* glsl */`
  attribute vec4 seed;   // base x, base z, phase, unused
  uniform float uTime;
  varying float vH; varying vec3 vN, vV;
  void main() {
    float t = uTime * .11 + seed.z;
    vec3 a = normalize(vec3(sin(t * 1.3) * .75 - sign(seed.x) * .25, 1.1, cos(t) * .75));
    vec3 x = normalize(cross(a, vec3(0., 0., 1.))), z = cross(x, a);
    vH = uv.y;
    float r = mix(.7, 7.5, vH);
    vec3 p = vec3(seed.x, 14., seed.y) + a * vH * 170. + (x * position.x + z * position.z) * r;
    vN = normalize(x * normal.x + z * normal.z); vV = normalize(cameraPosition - p);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;

/** The clouds of every weather (print-skies.py), sent to the graphics chip at once, so that no wave has to wait for its sky. */
export function loadSkies(THREE: typeof ThreeTypes, renderer: any): Promise<ThreeTypes.Texture[]> {
  const loader = new THREE.ImageLoader();
  return Promise.all(WEATHER.map(async (w, i) => {
    let sky: ThreeTypes.Texture;
    try {
      sky = new THREE.Texture(await loader.loadAsync(`../assets/textures/sky/${i}.webp`));
      sky.flipY = false;
    } catch (_) {
      console.warn("[sky] no clouds for", w.name);
      sky = new THREE.DataTexture(new Uint8Array(1), 1, 1); // a clear sky
    }
    sky.format = THREE.RedFormat; sky.wrapS = THREE.RepeatWrapping; sky.generateMipmaps = false;
    sky.minFilter = sky.magFilter = THREE.LinearFilter; sky.needsUpdate = true;
    renderer.initTexture(sky);
    return sky;
  }));
}

interface Options {
  lowEnd: boolean;
  /** Daylight 0..1, for unlit particles and strike effects. */
  onLight?: (color: RGB, day: number) => void;
}

export function createArenaWeather(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, renderer: any, skies: ThreeTypes.Texture[], opts: Options) {
  const env = (window as any).RoomBreachEnvironment;
  const atmo = env.atmo;
  const color = (hex: number) => new THREE.Color(hex);

  // A state holds every number and colour of a weather, ready to lerp.
  const NUMS = ["sunAz", "sunEl", "sun", "glowPower", "clouds", "overcast", "stars", "env", "haze", "mist", "shaft", "wet", "rain", "wind",
    "motes", "moteSize", "moteFall", "sheets", "night", "storm", "lines", "lattice", "meter"] as const;
  const COLS = ["sunColor", "zenith", "mid", "horizon", "glow", "cloudLit", "cloudShade", "moteColor", "lineColor"] as const;
  type State = Record<typeof NUMS[number], number> & Record<typeof COLS[number], ThreeTypes.Color> & { eye: number[]; film: Look };
  const make = (w: Weather): State => {
    const s: any = {};
    for (const k of NUMS) s[k] = w[k];
    for (const k of COLS) s[k] = color(w[k]);
    s.eye = [...w.eye];
    s.film = filmLook(w.film);
    return s;
  };
  const copy = (to: any, a: any, b: any, t: number) => {
    for (const k of NUMS) to[k] = a[k] + (b[k] - a[k]) * t;
    for (const k of COLS) to[k].copy(a[k]).lerp(b[k], t);
    for (let i = 0; i < 3; i++) to.eye[i] = a.eye[i] + (b.eye[i] - a.eye[i]) * t;
    to.film = mixLook(a.film, b.film, t);
  };
  let current = weatherFor(0);
  const from = make(current), to = make(current), now = make(current);
  const CHANGE_SECONDS = 6;
  let progress = 1, dark = false, time = 0, sweep = 9, ringSpeed = 1 / 3.2, announced = false;
  let street: StreetLight | null = null, previous = current;
  /** What a blackout leaves of the weather, and how many of the lamps are still lit (0..1) while its opening plays. */
  let night = { lines: 0, rain: 0, storm: 0, beams: false }, lamps = 1;
  const lightStreet = (whole = false) => street?.set(WEATHER.indexOf(previous), WEATHER.indexOf(current), progress, now.sunColor as any, now.sun, .2 + (now.night - .2) * lamps, dark, whole);
  const sunDir = new THREE.Vector3(), lampAir: LampAir = { floods: 0, street: 0, thick: 0, swirl: 0, drift: 0, rise: 0 };

  // ── Sky ──
  const holoCanvas = document.createElement("canvas");
  holoCanvas.width = 1024; holoCanvas.height = 416;
  const holo = new THREE.CanvasTexture(holoCanvas);
  holo.generateMipmaps = false; holo.minFilter = THREE.LinearFilter;
  const skyU: any = {
    uMapA: { value: skies[0] }, uMapB: { value: skies[0] }, uTurnA: { value: 0 }, uTurnB: { value: 0 }, uBlend: { value: 1 },
    uZenith: { value: now.zenith }, uMid: { value: now.mid }, uHorizon: { value: now.horizon }, uGlow: { value: now.glow },
    uCloudLit: { value: now.cloudLit }, uCloudShade: { value: now.cloudShade }, uSunDir: { value: sunDir },
    uSunColor: { value: now.sunColor }, uLine: { value: now.lineColor },
    uClouds: { value: 0 }, uOvercast: { value: 0 }, uStars: { value: 0 }, uGlowPower: { value: 0 }, uLattice: { value: 0 }, uSweep: { value: 9 },
    uTime: { value: 0 }, uFlash: { value: 0 }, uFlashAz: { value: 0 }, uBake: { value: 0 }, uDisc: { value: 5 },
  };
  const skyMaterial = new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(460, 64, 32), skyMaterial);
  dome.name = "DaySkyDome"; dome.renderOrder = 1; dome.frustumCulled = false;
  dome.onBeforeRender = (_r: any, _s: any, cam: any) => {
    dome.position.setFromMatrixPosition(cam.matrixWorld);
    dome.updateMatrixWorld();
    dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, dome.matrixWorld);
  };
  scene.add(dome);

  // ── Light baked from the sky ──
  // Both ends of a change are baked once; the environment every material samples is one
  // render target they are cross-faded into, so no material ever sees a new texture.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const bakeState = make(current), bakeSun = new THREE.Vector3();
  const bakeU: any = {};
  for (const k of Object.keys(skyU)) bakeU[k] = { value: skyU[k].value };
  for (const [u, k] of [["uZenith", "zenith"], ["uMid", "mid"], ["uHorizon", "horizon"], ["uGlow", "glow"], ["uCloudLit", "cloudLit"],
    ["uCloudShade", "cloudShade"], ["uSunColor", "sunColor"], ["uLine", "lineColor"]] as const) bakeU[u].value = bakeState[k];
  bakeU.uSunDir.value = bakeSun; bakeU.uBake.value = 1; bakeU.uDisc.value = 0; bakeU.uFlash.value = 0;
  const bakeScene = new THREE.Scene();
  const bakeMaterial = skyMaterial.clone();
  bakeMaterial.uniforms = bakeU;
  const bakeDome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), bakeMaterial);
  // Every bake makes a background material and throws it away, and its program with it, so each new wave linked that
  // program again in the middle of play. Counting one more user keeps it.
  bakeDome.onBeforeRender = (r) => {
    const program: any = r.info.programs?.find((p: any) => p.name === "PMREM.Background");
    if (program) { program.usedTimes++; bakeDome.onBeforeRender = () => {}; }
  };
  bakeScene.add(bakeDome);
  const aim = (v: ThreeTypes.Vector3, az: number, el: number) => {
    const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
    return v.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
  };
  // The sun is in the middle of every photograph: turned to wherever the arena's sun is.
  const turnFor = (w: Weather) => w.sunAz / 360, skyOf = (w: Weather) => skies[WEATHER.indexOf(w)] ?? skies[0];
  function bake(w: Weather) {
    copy(bakeState, make(w), bakeState, 0);
    aim(bakeSun, w.sunAz, w.sunEl);
    bakeU.uMapB.value = skyOf(w); bakeU.uTurnB.value = turnFor(w);
    bakeU.uClouds.value = w.clouds; bakeU.uOvercast.value = w.overcast; bakeU.uStars.value = 0; bakeU.uGlowPower.value = w.glowPower; bakeU.uTime.value = 0;
    return pmrem.fromScene(bakeScene as any, 0, 0.1, 50);
  }
  let envA = bake(current), envB = envA;
  const envTarget = new THREE.WebGLRenderTarget(envA.width, envA.height, {
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, type: THREE.HalfFloatType,
    format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false });
  envTarget.texture.mapping = THREE.CubeUVReflectionMapping;
  envTarget.texture.name = "Arena sky light";
  const mixMaterial = new THREE.ShaderMaterial({
    uniforms: { a: { value: null }, b: { value: null }, t: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: "uniform sampler2D a, b; uniform float t; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), t); }",
  });
  const mixScene = new THREE.Scene(), mixCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mixQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mixMaterial);
  mixQuad.frustumCulled = false; mixScene.add(mixQuad);
  function mixEnvironment(t: number) {
    mixMaterial.uniforms.a.value = envA.texture; mixMaterial.uniforms.b.value = envB.texture; mixMaterial.uniforms.t.value = t;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(envTarget); renderer.render(mixScene, mixCamera); renderer.setRenderTarget(old);
  }
  mixEnvironment(1);
  scene.environment = envTarget.texture;

  // ── Falling and drifting things ──
  const roof = buildRoofMask(THREE, scene, env);
  const fall: any = { uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uRoof: { value: roof.texture }, uRoofBox: { value: roof.box } };
  const quad = (count: number) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(count * 4);
    let s = 7919;
    for (let i = 0; i < seeds.length; i++) { s = (s * 16807) % 2147483647; seeds[i] = s / 2147483647; }
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = count;
    return g;
  };
  const drift = (name: string, count: number, vertexShader: string, body: string, uniforms: any, order: number) => {
    const mesh = new THREE.Mesh(quad(count), new THREE.ShaderMaterial({
      uniforms: { ...fall, uVel: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uTint: { value: new THREE.Color() }, ...uniforms },
      vertexShader, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      fragmentShader: `varying vec2 vP; varying float vA; uniform vec3 uTint; ${body}`,
    }));
    mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
    mesh.userData.noInstancing = true;
    scene.add(mesh);
    return mesh;
  };
  const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
  const lite = opts.lowEnd;
  const rain = createRain(THREE, scene, renderer, atmo, lite), rainTint = new THREE.Color();
  const motes = drift("Weather / motes", lite ? 260 : 1100, MOTE_VERTEX,
    `varying float vSheet; varying vec3 vLamp; uniform float uGlow; void main() { float d = dot(vP, vP); if (d > 1.) discard;
      float a = vSheet > .5 ? pow(1. - d, 2.) * .085 : pow(1. - d, 1.4) * .8;
      gl_FragColor = vec4(uTint * (vSheet > .5 ? 1. : uGlow) + vLamp, a * vA); ${OUT} }`,
    { uSize: { value: .02 }, uSheets: { value: 0 }, uGlow: { value: 1 }, ...rain.lamps }, 6);

  // ── The edge of the arena, and the beams behind it ──
  const lineU = { uTime: fall.uTime, uEye: fall.uEye, uLine: { value: now.lineColor }, uGain: { value: 0 }, uSweep: skyU.uSweep };
  const shieldGeometry = new THREE.BufferGeometry();
  {
    const X = 75.6, Z0 = -43, Z1 = 233, H = 30, P: number[] = [];
    const wall = (ax: number, az: number, bx: number, bz: number) => P.push(ax, 0, az, bx, 0, bz, bx, H, bz, ax, 0, az, bx, H, bz, ax, H, az);
    wall(-X, Z0, -X, Z1); wall(-X, Z1, X, Z1); wall(X, Z1, X, Z0); wall(X, Z0, -X, Z0);
    shieldGeometry.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  }
  const shield = new THREE.Mesh(shieldGeometry, new THREE.ShaderMaterial({ uniforms: lineU, vertexShader: SHIELD_VERTEX, fragmentShader: SHIELD_FRAGMENT,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  shield.name = "Arena / boundary field"; shield.renderOrder = 4; shield.frustumCulled = false; scene.add(shield);

  const beamGeometry = new THREE.InstancedBufferGeometry();
  {
    const c = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
    beamGeometry.index = c.index; beamGeometry.attributes.position = c.attributes.position; beamGeometry.attributes.normal = c.attributes.normal; beamGeometry.attributes.uv = c.attributes.uv;
    const at = [-96, -50, 0, 0, 98, -30, 2.1, 0, -100, 90, 4.0, 0, 104, 110, 1.2, 0, -98, 226, 5.2, 0, 96, 236, 3.1, 0];
    beamGeometry.setAttribute("seed", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    beamGeometry.instanceCount = at.length / 4;
  }
  const beams = new THREE.Mesh(beamGeometry, new THREE.ShaderMaterial({
    uniforms: { uTime: fall.uTime, uTint: { value: new THREE.Color() } }, vertexShader: BEAM_VERTEX,
    fragmentShader: `uniform vec3 uTint; varying float vH; varying vec3 vN, vV;
      void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uTint * f * f * pow(1. - vH, 1.6), 1.); ${OUT} }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, fog: false }));
  beams.name = "Arena / searchlights"; beams.renderOrder = 3; beams.frustumCulled = false; scene.add(beams);

  // The wave and its weather, projected in the air ahead of the player when it starts.
  let holoAz = 0, holoClear = false;
  const CRANE = { x: 0, z: 2 }, HOLO_AT = 48;
  const billboard = new THREE.Mesh(new THREE.PlaneGeometry(27, 10.95), new THREE.ShaderMaterial({
    uniforms: { uHolo: { value: holo }, uLine: { value: now.lineColor }, uTime: fall.uTime, uGain: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec2 vUv; uniform sampler2D uHolo; uniform vec3 uLine; uniform float uTime, uGain; ${HASH}
      void main() {
        float jump = step(.93, h12(vec2(floor(vUv.y * 34.), floor(uTime * 11.)))) * .012;
        float ink = texture2D(uHolo, vec2(vUv.x + jump, vUv.y)).r * (.72 + .28 * sin(vUv.y * 260. - uTime * 9.));
        float a = ink * uGain;
        gl_FragColor = vec4((uLine * 1.1 + .25) * a, a * .55); ${OUT} }`,
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  billboard.name = "Arena / wave billboard"; billboard.renderOrder = 7; billboard.frustumCulled = false; billboard.visible = false; scene.add(billboard);

  // ── Applying a state ──
  const daylight = new THREE.Color();
  let shadowAt = 0;
  const LAMPS_BY_DAY = .4;
  function apply() {
    const s = now;
    aim(sunDir, s.sunAz, s.sunEl);
    skyU.uMapA.value = skyOf(previous); skyU.uTurnA.value = turnFor(previous);
    skyU.uMapB.value = skyOf(current); skyU.uTurnB.value = turnFor(current);
    skyU.uBlend.value = progress * progress * (3 - 2 * progress);
    skyU.uClouds.value = s.clouds; skyU.uOvercast.value = s.overcast; skyU.uStars.value = s.stars; skyU.uGlowPower.value = s.glowPower; skyU.uLattice.value = s.lattice;
    skyU.uDisc.value = 2 + s.sun * 1.6;
    lightStreet();
    set4(atmo.lines.value, s.lineColor.r, s.lineColor.g, s.lineColor.b, s.lines);
    atmo.state.value.x = s.wet; atmo.state.value.y = s.rain; atmo.state.value.w = s.night;
    lineU.uGain.value = .25 + .4 * s.lines;
    const lens = scene.userData.streetLampLens;
    if (lens) lens.emissiveIntensity = .25 + 5 * Math.max(0, s.night - .3);
    for (const [mat, day, night] of scene.userData.nightGlow || []) mat.emissiveIntensity = day + (night - day) * s.night;
    // By day the festoon lamps are nothing next to the sun; the camera opens up under a deck instead.
    env.dimInteriorLamps?.(LAMPS_BY_DAY + (1 - LAMPS_BY_DAY) * Math.min(1, Math.max(0, s.night - .15) / .6));
    // The site's floodlights come on with the dusk, in step with their baked light (street_light.ts).
    scene.userData.siteFloods?.(dark || !lamps ? 0 : Math.max(0, s.night - .2) / .8, .08 + 6 * s.haze + s.mist);
    (beams.material as any).uniforms.uTint.value.copy(s.lineColor).lerp(s.sunColor, .45).multiplyScalar(.2 * Math.max(0, s.night - .3));
    const sun = (window as any).__extSun;
    if (sun) {
      sun.position.copy(sun.target.position).addScaledVector(sunDir, 200);
      sun.color.copy(s.sunColor);
      sun.userData.baseIntensity = s.sun;
      if (!dark) sun.intensity = s.sun;
      sun.updateMatrixWorld();
      (window as any).__extFitSunShadow?.();
      if (renderer.shadowMap && !renderer.shadowMap.autoUpdate && (progress >= 1 || time - shadowAt > 1)) { renderer.shadowMap.needsUpdate = true; shadowAt = time; }
    }
    // Rough brightness of a horizontal surface, for sprites no light reaches.
    daylight.copy(s.sunColor).multiplyScalar(s.sun * .17 * Math.max(.25, sunDir.y * 1.6));
    daylight.r += (s.mid.r + s.horizon.r) * .42 * s.env; daylight.g += (s.mid.g + s.horizon.g) * .42 * s.env; daylight.b += (s.mid.b + s.horizon.b) * .42 * s.env;
    rainTint.copy(daylight).lerp(s.lineColor, .06).multiplyScalar(1.15).addScalar(.07);
    const m = (motes.material as any).uniforms;
    m.uTint.value.copy(s.moteColor).multiplyScalar(.35 + .65 * Math.min(1, daylight.g * 1.1));
    m.uSize.value = s.moteSize; m.uSheets.value = s.sheets; m.uAmount.value = s.motes; m.uGlow.value = 1 + 2.2 * Math.max(0, -s.moteFall) * 6;
    if (!dark) {
      applyAir();
      const cap = (v: number) => Math.min(1, v);
      opts.onLight?.([cap(daylight.r), cap(daylight.g), cap(daylight.b)], Math.max(0, Math.min(1, daylight.g * 1.3)));
    }
  }
  const airCloud = new THREE.Color();
  function applyAir() {
    const s = now, fog = scene.fog as any;
    scene.environmentIntensity = s.env;
    [atmo.eye.value.x, atmo.eye.value.y, atmo.eye.value.z] = s.eye;
    atmo.film.value = s.film;
    if (fog) { fog.density = s.haze; fog.color.copy(s.horizon); }
    (scene.background as any)?.isColor && (scene.background as any).copy(s.horizon);
    set4(fogSun, sunDir.x, sunDir.y, sunDir.z, s.glowPower * (.35 + .65 * s.shaft));
    fogGlow.x = s.glow.r; fogGlow.y = s.glow.g; fogGlow.z = s.glow.b;
    set4(fogMist, s.mist, .5, .45, 0);
    // Haze in front of a tall tower can only be as bright as the sky beside it.
    set4(atmo.air.sun.value, sunDir.x, sunDir.y, sunDir.z, 0);
    // Broken cloud dims the sky up there; a closed lid of weather replaces it. In thick weather the pale
    // horizon also reaches higher (mid's w) and the haze no longer thins out up there (zenith's w).
    const lid = s.overcast * .7, dim = 1 - .3 * s.clouds * (1 - s.overcast);
    const { r, g, b } = airCloud.copy(s.cloudShade).lerp(s.cloudLit, .35);
    set4(atmo.air.mid.value, (s.mid.r * dim) + (r - s.mid.r * dim) * lid, (s.mid.g * dim) + (g - s.mid.g * dim) * lid, (s.mid.b * dim) + (b - s.mid.b * dim) * lid, .12 * (1 - s.overcast));
    set4(atmo.air.zenith.value, s.zenith.r + (r - s.zenith.r) * lid, s.zenith.g + (g - s.zenith.g) * lid, s.zenith.b + (b - s.zenith.b) * lid, s.overcast);
  }

  function drawHolo(wave: number, name: string) {
    const c = holoCanvas.getContext("2d")!;
    c.fillStyle = "#000"; c.fillRect(0, 0, 1024, 416);
    c.fillStyle = "#fff"; c.textAlign = "center";
    // Set like the tickets (menu_halo.css): a slab numeral and the sky's name in plain sentence case.
    c.font = "900 250px 'UNKNW Clarendon', Georgia, serif"; c.fillText(String(wave), 512, 225);
    c.font = "800 84px 'UNKNW Clarendon', Georgia, serif"; c.fillText(name[0] + name.slice(1).toLowerCase(), 512, 350);
    holo.needsUpdate = true;
  }

  // ── Lightning ──
  const falling = () => dark ? night.rain : now.rain;
  let flooding = 0, flooded = 0;
  let flash = 0, nextFlash = 4, strikes = 0, restrike = 0, peak = 1;
  function updateLightning(dt: number) {
    flash = Math.max(0, flash - dt * 5.5);
    if ((dark ? night.storm : now.storm) > .5) {
      nextFlash -= dt;
      if (nextFlash <= 0) {
        nextFlash = 5 + Math.random() * 9; flash = 1; strikes++; restrike = Math.random() < .6 ? .13 : 0; peak = 1;
        skyU.uFlashAz.value = Math.random() * 6.283;
      } else if (restrike > 0 && (restrike -= dt) <= 0) flash = .8;
    }
    skyU.uFlash.value = flash * flash * peak;
    const hemi = (window as any).__extHemi;
    if (hemi && !dark) hemi.intensity = flash * flash * peak * 2.6;
  }

  const weather: any = ((window as any).__rbWeather = { name: current.name, wind: 0, rain: 0, dust: 0, night: 0, storm: 0, lightning: 0 });

  const api = {
    get name() { return current.name; },
    state: now,
    /** Write the wave across the sky ahead (`facing` is an azimuth) and send a ring through the grid. */
    announce(wave: number, facing: number) {
      drawHolo(wave, current.name);
      holoAz = facing; holoClear = false;
      sweep = 0; ringSpeed = 1 / 3.2; announced = true;
    },
    /** Sweep to a wave's weather. `instant` skips the change (menu, first wave, tests). */
    setWave(wave: number, instant = false) {
      const next = weatherFor(wave);
      if (next === current && progress >= 1 && !instant) return;
      if (next !== current) {
        copy(from, now, now, 0);
        const target = make(next);
        copy(to, target, target, 0);
        const old = envA;
        envA = envB; envB = bake(next);
        if (old !== envA) old.dispose();
        previous = current; current = next; weather.name = next.name;
        progress = 0;
      }
      lamps = 1;
      if (instant) { progress = 1; copy(now, to, to, 0); mixEnvironment(1); apply(); lightStreet(true); rain.settle(now.rain); }
    },
    /** Baked light for the street (street_light.ts), once it has loaded. */
    setStreet(light: StreetLight | null) { street = light; lightStreet(true); },
    /** For the opening of a blackout: change something about the weather that is on, dim its sky, put lamps out. */
    stage(over: Partial<Record<"stars" | "haze" | "mist" | "sheets" | "wind" | "motes" | "shaft", number>>, level = 1, lampsLit = 1) {
      copy(now, to, to, 0); Object.assign(now, over); lamps = lampsLit;
      for (const k of ["zenith", "mid", "horizon", "glow", "cloudLit", "cloudShade", "sunColor", "moteColor"] as const) (now as any)[k].multiplyScalar(level);
      now.env *= level; now.night *= level;
      apply();
    },
    /** A ring runs down the dome, from overhead to the horizon, in `seconds`. */
    ring(seconds: number) { sweep = 0; announced = false; ringSpeed = 1 / seconds; },
    /** 0..1: how much of the ground the open hydrants have under water. It spreads and drains by itself. */
    flood(level: number) { flooding = level; },
    /** Lightning now, over there. `power` under 1 keeps it in the clouds, so a stroke still stands out against them. */
    strike(az: number, power = 1) { flash = 1; strikes++; restrike = .13; nextFlash = 9; peak = power; skyU.uFlashAz.value = az; },
    /** No lightning of its own accord for this long. */
    hush(seconds: number) { nextFlash = Math.max(nextFlash, seconds); },
    /** 0..1: how much of a lightning flash is in the sky now. */
    get flash() { return flash * flash * peak; },
    /** Blackout on or off. The game owns the lights while it is on. */
    setDark(on: boolean, left = { lines: 0, rain: 0, storm: 0, beams: false }) {
      dark = on; night = left; lightStreet();
      if (on) {
        set4(fogMist, .02, .5, .45, 0); fogSun.w = 0;
        atmo.lines.value.w = left.lines; atmo.state.value.w = 0; atmo.state.value.y = left.rain;
        scene.userData.siteFloods?.(0, 0);
      } else apply();
      motes.visible = false;
      shield.visible = !on; beams.visible = !on || left.beams;
      if (on && left.beams) (beams.material as any).uniforms.uTint.value.setRGB(.10, .17, .21);
    },
    update(dt: number, eye: ThreeTypes.Vector3, camera?: ThreeTypes.Camera) {
      time += dt;
      fogGlow.w = time;
      lampAir.drift += dt * (.25 + now.wind); lampAir.rise += dt * .06;
      skyU.uTime.value = time; fall.uTime.value = time; fall.uEye.value.copy(eye);
      atmo.state.value.z = time;
      sweep += dt * ringSpeed; skyU.uSweep.value = sweep;
      if (sweep > 3) ringSpeed = 1 / 3.2;
      const h = sweep * 3.2; // seconds since the wave began
      const seen = !dark && announced && h < 7.5 ? Math.min(1, Math.max(0, (h - .4) * 1.6)) * Math.min(1, (7.5 - h) * .8) * (Math.sin(h * 61) > .96 ? .4 : 1) : 0;
      billboard.visible = seen > 0;
      if (seen > 0) {
        if (!holoClear) { // step aside if the crane mast stands in front of it
          holoClear = true;
          const cx = CRANE.x - eye.x, cz = CRANE.z - eye.z, off = Math.atan2(Math.sin(Math.atan2(cz, cx) - holoAz), Math.cos(Math.atan2(cz, cx) - holoAz));
          if (Math.hypot(cx, cz) < HOLO_AT + 4 && Math.abs(off) < .4) holoAz += off > 0 ? off - .4 : off + .4;
        }
        // Between the objective text at the top of the screen and the heads of the enemies.
        billboard.position.set(eye.x + Math.cos(holoAz) * HOLO_AT, eye.y + 12.4, eye.z + Math.sin(holoAz) * HOLO_AT);
        billboard.rotation.y = -holoAz - Math.PI / 2;
        (billboard.material as any).uniforms.uGain.value = seen;
      }
      atmo.pulse.value.z = sweep * 3.2 * 34; atmo.pulse.value.w = sweep < 2 ? 1 : 0;
      if (sweep * 3.2 < dt * 1.5) { atmo.pulse.value.x = eye.x; atmo.pulse.value.y = eye.z; }
      if (progress < 1) {
        progress = Math.min(1, progress + dt / CHANGE_SECONDS);
        const t = progress * progress * (3 - 2 * progress);
        copy(now, from, to, t);
        mixEnvironment(t);
        apply();
      }
      if (flooded !== flooding || flooded > 0) {
        flooded += Math.max(-dt * .12, Math.min(dt * .25, flooding - flooded));
        atmo.state.value.x = Math.max(now.wet, .95 * flooded);
      }
      street?.work();
      updateLightning(dt);
      const gust = now.wind * (.75 + .25 * Math.sin(time * .43) + .2 * Math.sin(time * 1.13 + 1.7));
      if (!dark) {
        // Speeds are constant per weather: a gust that changed them would teleport every drop.
        (motes.material as any).uniforms.uVel.value.set(.12 + to.wind * to.wind * 7, -to.moteFall, .08 + to.wind * to.wind * 3);
        motes.visible = now.motes > .01 || now.sheets > .01;
      }
      rain.update(dt, time, eye, camera, falling(), to.wind, rainTint, dark ? 0 : now.night, skyU.uFlash.value);
      weather.wind = dark && !night.storm ? .3 : Math.min(1, gust); weather.rain = falling(); weather.dust = dark ? 0 : now.sheets;
      weather.night = dark ? 1 : now.night; weather.storm = dark ? night.storm : now.storm; weather.lightning = strikes;
    },
    sunDir,
    /** Strength of the light shafts in the post pass. */
    shaft: () => (dark ? 0 : now.shaft * now.glowPower),
    /** The lamps, and the air they shine through (lamp_light.ts). Rain and mist show a beam, clear air hardly does. */
    lampAir(): LampAir {
      const s = now;
      return Object.assign(lampAir, { floods: dark || !lamps ? 0 : Math.max(0, s.night - .2) / .8, street: dark ? 0 : (Math.max(0, s.night - .3) / .7) ** 1.4,
        thick: .05 + 5 * s.haze + 1.6 * s.mist + .03 * s.rain, swirl: Math.min(.65, .3 + 8 * s.mist) });
    },
    /** What the camera should read on an ordinary view right now, log2 (camera_exposure.ts). */
    meter: () => now.meter,
    /** Brighter than this is the sun's own disc; out of reach by night, when lamps come close to it. */
    sunLevel: () => (dark || now.night > .8 || now.sun < 3 ? 99 : .25 * skyU.uDisc.value),
    night: () => now.night,
    glow: () => now.glow,
    setBodies: rain.setBodies,
    /** Thrown water and what the rain falls on, for wet_bodies.ts. */
    drop: rain.drop, topAt: rain.topAt, flush: rain.flush, lean: rain.lean, pace: rain.pace,
    get wet() { return atmo.rain.state.value; },
    /** Call once the map stands: rain stops at the first thing below the sky. */
    captureRoofs: rain.capture,
    warm: [...rain.parts, motes, shield, beams, billboard],
  };
  apply();
  updateLightning(0);
  return api;
}

function buildRoofMask(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, env: any) {
  const { MAP_W, MAP_H, CELL } = env, data = new Uint8Array(MAP_W * MAP_H * 4);
  const origin = env.mapToWorld(0, 0), x0 = origin.x - CELL / 2, z0 = origin.z - CELL / 2;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const on = env.roofedAt(scene, x0 + (x + .5) * CELL, z0 + (y + .5) * CELL);
    data.fill(on ? 255 : 0, (y * MAP_W + x) * 4, (y * MAP_W + x) * 4 + 4);
  }
  const texture = new THREE.DataTexture(data, MAP_W, MAP_H);
  texture.needsUpdate = true;
  return { texture, box: new THREE.Vector4(x0, z0, MAP_W * CELL, MAP_H * CELL) };
}

export type ArenaWeather = ReturnType<typeof createArenaWeather>;
