// The game's colour: one GLSL "look" shared by every way a frame reaches the screen.
//
//  • STANDARD look  - the default. Natural colour: no tint in shadows or highlights, an even S-curve and a
//    trace of film finish. It also takes uEye, the weather's white balance (`eye` in arena_weather.ts).
//  • CINEMATIC look - Settings > Video > Cinematic Mode, off until the player picks it. A film grade with deep
//    contrast, halation, vignette and grain, and its own colours for every weather (`film` in arena_weather.ts),
//    so skies stay blue and fog stays white. One teal and amber push for all of them was overdone.
//
// The final composer pass (createGradeShader) runs tone map + grade in one shader.
// Without a composer (anti-aliasing and Cinematic Mode both off) three's own
// CustomToneMapping hook is given the STANDARD look, so both paths match.
// Everything after the tone map works on display-referred sRGB values (0..1).

import { GLOW_GLSL } from "./soft_glow";

export interface Look {
  /** Scene exposure multiplier, on top of renderer.toneMappingExposure. */
  exposure: number;
  /** White balance: + is warmer, - is cooler. */
  warmth: number;
  /** Across that: + is pinker, - is greener. */
  tint: number;
  blackPoint: number;
  whitePoint: number;
  gamma: number;
  /** S-curve amount, 0 = none. */
  curve: number;
  /** Overall saturation, 1 = untouched. */
  saturation: number;
  /** Extra saturation for muted colours only. */
  vibrance: number;
  /** Film-style density: strong colours get darker instead of brighter. */
  density: number;
  /** Pull blues and cyans toward teal. */
  teal: number;
  shadowTint: [number, number, number];
  highTint: [number, number, number];
  /** Red-orange glow around very bright pixels. */
  halation: number;
  /** Soft bloom (soft_glow.ts), 0 = none. Above 1 suits the night, where lamps are small; by day it turns to haze. */
  glow: number;
  vignette: number;
  grain: number;
  /** The lens: how soft it draws towards the corners, and how far red and blue part there. The middle stays sharp. */
  soft: number;
  chroma: number;
  chromaOffset: number;
  /** How soft the far city gets, and what almost touches the lens. Where enemies fight is always in focus. */
  focus: number;
  /** Share of the weather's white balance (`eye` in arena_weather.ts) this look takes, 0..1. */
  adapt: number;
}

const LOOK_OFF = { halation: 0, glow: 0, vignette: 0, grain: 0, soft: 0, chroma: 0, chromaOffset: 0.0016, focus: 0 };

// The levels, contrast, midtones and exposure of both looks and of the blackouts were set by Lagilava in the grading room (?grade).
export const STANDARD_LOOK: Look = {
  ...LOOK_OFF, exposure: 0.92, warmth: 0, tint: 0, blackPoint: 0.1, whitePoint: 1, gamma: 1, curve: 0.5,
  saturation: 0.96, vibrance: 0, density: 0.12, teal: 0,
  shadowTint: [-0.006, 0, 0.006], highTint: [0.006, 0.002, -0.004],
  halation: 0.12, vignette: 0.16, grain: 0.016, adapt: 1,
};

/** What every weather's film grade starts from. */
export const CINEMATIC_LOOK: Look = {
  exposure: 0.65, warmth: 0, tint: 0, blackPoint: -0.013, whitePoint: 0.9, gamma: 1.28, curve: 0.15,
  saturation: 0.94, vibrance: 0.06, density: 0.2, teal: 0,
  shadowTint: [-0.014, 0, 0.016], highTint: [0.022, 0.008, -0.016],
  halation: 0.35, glow: 0.75, vignette: 0.34, grain: 0.022, soft: 1, chroma: 0.8, chromaOffset: 0.0016, focus: 1, adapt: 0.7,
};
/** One weather's own film grade: only what differs from the start above. */
export type Film = Partial<Look>;
export const filmLook = (film: Film): Look => ({ ...CINEMATIC_LOOK, ...film });

/** The look the cutscene films in assets/films are recorded in, by day and in a blackout. It stays as it was when they were
 *  filmed: film_colours.ts turns them into whatever the game looks like now. Never change it without recording them all again. */
export const RECORDED_LOOK: Look = { ...STANDARD_LOOK, exposure: 0.92, blackPoint: 0.012, whitePoint: 1, gamma: 1, curve: 0.5, grain: 0 };
export const RECORDED_DARK: Look = {
  ...RECORDED_LOOK, exposure: 1, blackPoint: 0, curve: 0.12, saturation: 1, density: 0, adapt: 0,
  shadowTint: [0, 0, 0.001], highTint: [0, 0, 0], vignette: 0.096, halation: 0.072,
};

/** The look between two, for a change of weather. */
export function mixLook(a: Look, b: Look, t: number): Look {
  const out: any = {};
  for (const k of Object.keys(a) as (keyof Look)[]) {
    const p: any = a[k], q: any = b[k];
    out[k] = Array.isArray(p) ? p.map((v, i) => v + (q[i] - v) * t) : p + (q - p) * t;
  }
  return out;
}

/** Blackout waves sit almost entirely below 0.2, where a daylight curve is just black. */
export function blackoutLook(look: Look): Look {
  if (look === RECORDED_LOOK) return RECORDED_DARK;
  const film = look !== STANDARD_LOOK;
  return {
    ...look, warmth: 0, tint: 0, gamma: 1.28,
    ...(film ? { exposure: 0.6, blackPoint: 0.013, whitePoint: 0.89, curve: 0.46 } : { exposure: 0.73, blackPoint: -0.1, whitePoint: 0.84, curve: 1.04 }),
    saturation: 1, vibrance: 0, density: 0, teal: 0, adapt: 0,
    // On film the dark is cold and whatever burns is warm.
    shadowTint: film ? [-0.055, 0.002, 0.045] : [0, 0, 0.001], highTint: film ? [0.05, 0.012, -0.04] : [0, 0, 0],
    vignette: film ? 0.42 : look.vignette * 0.6, halation: film ? 0.45 : look.halation * 0.6,
    glow: film ? 1.2 : 0,
  };
}

const LUMA = "vec3(0.2126, 0.7152, 0.0722)";
const f = (n: number) => { const s = String(+n.toFixed(5)); return /[.e]/.test(s) ? s : `${s}.0`; };
const v3 = (a: number[]) => `vec3(${a.map(f).join(", ")})`;
export const balance = ({ warmth, tint }: Look): [number, number, number] => [1 + warmth * 0.8 + tint * 0.4, 1 - tint * 0.6, 1 - warmth * 1.3 + tint * 0.4];

/** Colour kept at the very end of either look, blackouts too: about a tenth less overall (asked for,
 *  "when the game is too saturated, it looks cartoony"). The player's own slider stays at 100%. */
export const COLOUR = { muted: 0.95, vivid: 0.83 };

/** GLSL: linear HDR (already exposed) -> graded sRGB. `x` maps each parameter to an expression. */
function lookGLSL(name: string, x: Record<string, string>) {
  return /* glsl */`
  vec3 ${name}(vec3 hdr) {
    // ACES filmic (the fit three uses).
    vec3 c = clamp(hdr, 0.0, 64.0) * ${x.balance} / 0.6;
    c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    c = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c;
    c = clamp(c, 0.0, 1.0);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));

    // Levels, midtones, then an S-curve: mostly on luminance so hues hold.
    c = clamp((c - ${x.blackPoint}) / (${x.whitePoint} - ${x.blackPoint}), 0.0, 1.0);
    c = pow(c, vec3(${x.gamma}));
    float l = dot(c, ${LUMA});
    // Its bright half is held back: ACES has a shoulder already, and a second one burnt skies out two stops over grey.
    float bent = l * l * (3.0 - 2.0 * l) - l;
    vec3 bentRgb = c * c * (3.0 - 2.0 * c) - c;
    vec3 onLuma = c * ((l + (min(bent, 0.0) + max(bent, 0.0) * 0.3) * ${x.curve}) / max(l, 1e-4));
    vec3 onRgb = c + (min(bentRgb, 0.0) + max(bentRgb, 0.0) * 0.3) * ${x.curve};
    c = clamp(mix(onRgb, onLuma, 0.6), 0.0, 1.0);

    l = dot(c, ${LUMA});
    float hi = max(c.r, max(c.g, c.b));
    float sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4);

    // Blues and cyans lean to teal.
    float cool = clamp((c.g * 0.35 + c.b * 0.65 - c.r) * 3.0, 0.0, 1.0) * ${x.teal};
    float gb = (c.g + c.b) * 0.5;
    c += vec3((c.r - gb) * 0.10, (gb - c.g) * 0.55, (gb - c.b) * 0.35) * cool;

    c = l + (c - l) * (${x.saturation} + ${x.vibrance} * (1.0 - sat));
    c *= 1.0 - ${x.density} * sat * sat * (1.0 - l);

    // Split tone. True black stays black.
    c += ${x.shadowTint} * (1.0 - smoothstep(0.0, 0.55, l)) * smoothstep(0.0, 0.10, l);
    c += ${x.highTint} * smoothstep(0.4, 0.95, l);

    // Real colour is quieter than a render's, most of all where it is strongest.
    c = clamp(c, 0.0, 1.0);
    hi = max(c.r, max(c.g, c.b));
    sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, 1e-4);
    c = mix(vec3(dot(c, ${LUMA})), c, ${f(COLOUR.muted)} - ${f(COLOUR.muted - COLOUR.vivid)} * sat);
    return c;
  }`;
}

/** Point three's CustomToneMapping at the STANDARD look, for the lower graphics levels, which have no composer. Call before any
 *  material compiles. The look's exposure is already in renderer.toneMappingExposure; below zero it asks for the blackout grade. */
export function installStandardToneMapping(THREE: any) {
  const day = STANDARD_LOOK, dark = blackoutLook(STANDARD_LOOK);
  const either = (write: (look: Look) => string) => write(day) === write(dark) ? write(day) : `(rbDark ? ${write(dark)} : ${write(day)})`;
  const body = lookGLSL("rbStandardLook", {
    balance: either(L => v3(balance(L))), shadowTint: either(L => v3(L.shadowTint)), highTint: either(L => v3(L.highTint)),
    ...Object.fromEntries((["blackPoint", "whitePoint", "gamma", "curve", "saturation", "vibrance", "density", "teal"] as const).map(k => [k, either(L => f(L[k]))])),
  });
  const stock = "vec3 CustomToneMapping( vec3 color ) { return color; }";
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment as string;
  if (!chunk.includes(stock)) return false;
  // The renderer converts to sRGB afterwards, so hand it linear light again.
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(stock, `#define rbDark (toneMappingExposure < 0.0)
  ${body}
  vec3 CustomToneMapping( vec3 color ) {
    vec3 c = rbStandardLook( color * abs( toneMappingExposure ) );
    return mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
  }`);
  return true;
}

/** Final composer pass: linear HDR in, graded sRGB out. Every number is a uniform, so
 *  switching looks (menu toggle, blackout waves) never recompiles anything. */
export function createGradeShader(THREE: any) {
  return {
    uniforms: {
      tDiffuse: { value: null },
      time: { value: 0 },
      uExposure: { value: 1 },
      uMeter: { value: null }, // one texel: stops the camera has opened or closed (camera_exposure.ts); nothing there is 0
      uBalance: { value: new THREE.Vector3(1, 1, 1) },
      uEye: { value: new THREE.Vector3(1, 1, 1) },
      uBlackPoint: { value: 0 }, uWhitePoint: { value: 1 }, uGamma: { value: 1 }, uCurve: { value: 0 },
      uSaturation: { value: 1 }, uVibrance: { value: 0 }, uDensity: { value: 0 }, uTeal: { value: 0 },
      uShadowTint: { value: new THREE.Vector3() }, uHighTint: { value: new THREE.Vector3() },
      tGlow: { value: null }, uGlow: { value: 0 }, uGlowKnee: { value: 0.45 },
      uHalation: { value: 0 }, uVignette: { value: 0 }, uGrain: { value: 0 },
      uSoft: { value: 0 }, uFocus: { value: 0 }, uChroma: { value: 0 }, uChromaOffset: { value: 0.0016 },
      uFocusOn: { value: 0 }, // arena_post.ts leaves in alpha how far out of focus each pixel is; 0 while it is off or a gun is aimed
      uDrain: { value: 0 }, // slow time, where arena_post.ts is not there to draw it
      uAim: { value: 0 },   // behind the sights: the eye is focused past the gun
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse, uMeter, tGlow;
      uniform float time, uExposure, uBlackPoint, uWhitePoint, uGamma, uCurve, uSaturation, uVibrance, uDensity, uTeal;
      uniform float uGlow, uGlowKnee, uHalation, uVignette, uGrain, uSoft, uFocus, uFocusOn, uChroma, uChromaOffset, uDrain, uAim;
      uniform vec3 uBalance, uEye, uShadowTint, uHighTint;
      varying vec2 vUv;
      ${lookGLSL("rbGrade", {
        balance: "uBalance", blackPoint: "uBlackPoint", whitePoint: "uWhitePoint", gamma: "uGamma", curve: "uCurve",
        saturation: "uSaturation", vibrance: "uVibrance", density: "uDensity", teal: "uTeal",
        shadowTint: "uShadowTint", highTint: "uHighTint",
      })}
      ${GLOW_GLSL}
      float rbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float exposure;
      float rbHot(vec2 uv) {
        vec3 c = min(texture2D(tDiffuse, uv).rgb * exposure, vec3(4.0));
        return max(dot(c, ${LUMA}) - 0.8, 0.0);
      }
      void main() {
        exposure = uExposure * exp2(texelFetch(uMeter, ivec2(0), 0).r);
        vec4 seen = texture2D(tDiffuse, vUv);
        vec3 c = seen.rgb;
        vec2 size = vec2(textureSize(tDiffuse, 0));
        vec2 fromCentre = vUv - 0.5;
        if (uSoft + uFocus > 0.0) {
          // The lens. One ring of five reads does all of it: soft corners, colours parting there (reads further out count
          // more for red, further in for blue), and what lies out of focus. Radii are pixels of a picture 1080 high.
          float corner = smoothstep(0.42, 1.0, length(vec2(fromCentre.x * size.x / size.y, fromCentre.y))), focus = uFocus * uFocusOn;
          float lens = 1.5 * uSoft * corner, away = 1.5 * focus * seen.a, radius = max(lens, away);
          if (radius > 0.25) {
            vec2 r = vec2(size.y / size.x, 1.0) * radius / 1080.0, outward = normalize(fromCentre * vec2(size.x / size.y, 1.0) + 1e-5);
            float part = min(uChroma * uChromaOffset * 625.0, 1.0) * corner;
            vec3 sum = c, all = vec3(1.0);
            for (int i = 0; i < 5; i++) {
              float a = float(i) * 1.256637;
              vec2 way = vec2(cos(a), sin(a)); vec4 s = texture2D(tDiffuse, vUv + r * 0.8 * way);
              // Something sharp in front never bleeds into the blur behind it.
              float reach = max(lens, 1.5 * focus * s.a) / radius, lean = part * dot(way, outward);
              vec3 w = reach * vec3(1.0 + lean, 1.0, 1.0 - lean);
              sum += min(s.rgb, vec3(8.0)) * w; all += w;
            }
            c = sum / all;
          }
        }
        if (uAim > 0.0) {
          // Out of focus towards the edges and the bottom, where only the gun and hands are.
          vec2 p = vec2(fromCentre.x * size.x / size.y, fromCentre.y + 0.06);
          float soft = uAim * smoothstep(0.30, 0.72, length(p * vec2(0.8, 1.15)));
          if (soft > 0.004) {
            vec2 r = vec2(size.y / size.x, 1.0) * 0.0095 * soft;
            vec3 sum = c;
            for (int i = 0; i < 12; i++) {
              float a = float(i) * 2.39996, d = sqrt((float(i) + 1.0) / 12.0);
              sum += min(texture2D(tDiffuse, vUv + r * d * vec2(cos(a), sin(a))).rgb, vec3(8.0));
            }
            c = sum / 13.0;
          }
          c *= 1.0 - 0.34 * uAim * smoothstep(0.35, 1.0, length(p));
        }
        c *= exposure;
        if (uGlow > 0.0) {
          // Soft bloom. Where more light arrives than leaves there is a glow; it levels off, so a lamp gets its halo but a
          // whole bright sky cannot wash out what stands in front of it. Where more leaves, the light itself gets softer.
          vec3 g = texture2D(tGlow, vUv).rgb, d = g - rbScatter(c, uGlowKnee);
          c = max(c + uGlow * (max(d, 0.0) / (1.0 + 4.0 * dot(g, ${LUMA})) + 0.2 * min(d, 0.0)), 0.0);
        }
        c *= uEye;
        if (uHalation > 0.0) {
          // Light scattered back through the film base: red goes furthest.
          vec2 px = vec2(size.y / size.x, 1.0) * 0.006;
          float hot = rbHot(vUv + px * vec2(1.0, 0.0)) + rbHot(vUv - px * vec2(1.0, 0.0))
                    + rbHot(vUv + px * vec2(0.5, 0.87)) + rbHot(vUv - px * vec2(0.5, 0.87))
                    + rbHot(vUv + px * vec2(-0.5, 0.87)) + rbHot(vUv - px * vec2(-0.5, 0.87));
          c += vec3(1.0, 0.32, 0.10) * (hot / 6.0) * uHalation;
        }
        c = rbGrade(c);
        if (uDrain > 0.0) c = mix(c, dot(c, ${LUMA}) * vec3(0.84, 0.97, 0.95), 0.75 * uDrain);
        c *= 1.0 - uVignette * smoothstep(0.15, 1.0, dot(fromCentre, fromCentre) * 2.0);
        if (uGrain > 0.0) {
          float l = dot(c, ${LUMA});
          c += (rbHash(gl_FragCoord.xy + floor(mod(time, 97.0) * 24.0) * vec2(3.1, 7.7)) - 0.5) * uGrain * (1.0 - 0.7 * abs(2.0 * l - 1.0));
        }
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  };
}

/** Write a look into the pass. Exposure is not included: see uExposure. `eye` is the weather's white balance. */
export function applyLook(uniforms: any, look: Look, eye = { x: 1, y: 1, z: 1 }) {
  const take = (v: number) => 1 + (v - 1) * look.adapt;
  uniforms.uEye.value.set(take(eye.x), take(eye.y), take(eye.z));
  uniforms.uBalance.value.set(...balance(look));
  uniforms.uBlackPoint.value = look.blackPoint;
  uniforms.uWhitePoint.value = look.whitePoint;
  uniforms.uGamma.value = look.gamma;
  uniforms.uCurve.value = look.curve;
  uniforms.uSaturation.value = look.saturation;
  uniforms.uVibrance.value = look.vibrance;
  uniforms.uDensity.value = look.density;
  uniforms.uTeal.value = look.teal;
  uniforms.uShadowTint.value.set(...look.shadowTint);
  uniforms.uHighTint.value.set(...look.highTint);
  uniforms.uGlow.value = look.glow;
  uniforms.uHalation.value = look.halation;
  uniforms.uVignette.value = look.vignette;
  uniforms.uGrain.value = look.grain;
  uniforms.uSoft.value = look.soft;
  uniforms.uFocus.value = look.focus;
  uniforms.uChroma.value = look.chroma;
  uniforms.uChromaOffset.value = look.chromaOffset;
}
