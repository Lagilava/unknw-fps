// Smart upscaling. When the graphics chip cannot keep up, the 3D is drawn a little smaller and rebuilt at
// full size here, so the frame rate is won back without the picture going soft.
//
// The two passes are AMD FidelityFX Super Resolution 1 (FSR 1), ported to WebGL2:
//   EASU  follows the edges of the picture while enlarging it
//   RCAS  brings back the crispness, held back where it would ring
// Only the current frame is used, so nothing can ghost or smear behind moving things.
//
// FSR 1: Copyright (c) 2021 Advanced Micro Devices, Inc. MIT licence.
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
// to permit persons to whom the Software is furnished to do so, subject to the following conditions: the above
// copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
import type * as ThreeTypes from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const VERTEX = "void main() { gl_Position = vec4(position.xy, 0., 1.); }";

const EASU = /* glsl */`
  uniform sampler2D tFrame;
  uniform vec2 uOut;  // size of the finished picture
  vec2 inSize;
  vec3 at(ivec2 p) { return texelFetch(tFrame, clamp(p, ivec2(0), ivec2(inSize) - 1), 0).rgb; }
  float luma(vec3 c) { return c.g + .5 * (c.r + c.b); }
  // Direction and strength of the edge at one of the four pixels around the spot: b above, c centre, d right...
  void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) {
    float dc = d - c, cb = c - b, dirX = d - b;
    float lenX = clamp(abs(dirX) / max(max(abs(dc), abs(cb)), 1e-5), 0., 1.);
    float ec = e - c, ca = c - a, dirY = e - a;
    float lenY = clamp(abs(dirY) / max(max(abs(ec), abs(ca)), 1e-5), 0., 1.);
    dir += vec2(dirX, dirY) * w; len += (lenX * lenX + lenY * lenY) * w;
  }
  void tap(inout vec4 sum, vec2 off, vec2 dir, vec2 len2, float lob, float clp, vec3 c) {
    vec2 v = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len2;
    float d2 = min(dot(v, v), clp), wB = .4 * d2 - 1., wA = lob * d2 - 1.;
    wB *= wB; wA *= wA;
    float w = (1.5625 * wB - .5625) * wA;
    sum += vec4(c * w, w);
  }
  void main() {
    inSize = vec2(textureSize(tFrame, 0));
    vec2 pp = gl_FragCoord.xy * inSize / uOut - .5, fp = floor(pp);
    pp -= fp;
    ivec2 o = ivec2(fp);
    //      b c
    //    e f g h
    //    i j k l
    //      n o
    vec3 f = at(o), g = at(o + ivec2(1, 0)), j = at(o + ivec2(0, 1)), k = at(o + ivec2(1, 1));
    vec3 lo = min(min(f, g), min(j, k)), hi = max(max(f, g), max(j, k));
    vec3 b = at(o + ivec2(0, -1)), c = at(o + ivec2(1, -1)), e = at(o + ivec2(-1, 0)), h = at(o + ivec2(2, 0));
    vec3 i = at(o + ivec2(-1, 1)), l = at(o + ivec2(2, 1)), n = at(o + ivec2(0, 2)), q = at(o + ivec2(1, 2));
    float bL = luma(b), cL = luma(c), eL = luma(e), fL = luma(f), gL = luma(g), hL = luma(h);
    float iL = luma(i), jL = luma(j), kL = luma(k), lL = luma(l), nL = luma(n), oL = luma(q);
    vec2 dir = vec2(0.); float len = 0.;
    edge(dir, len, (1. - pp.x) * (1. - pp.y), bL, eL, fL, gL, jL);
    edge(dir, len, pp.x * (1. - pp.y), cL, fL, gL, hL, kL);
    edge(dir, len, (1. - pp.x) * pp.y, fL, iL, jL, kL, nL);
    edge(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
    float m = dot(dir, dir);
    dir = m < 1. / 32768. ? vec2(1., 0.) : dir * inversesqrt(m);
    len *= .5; len *= len;
    float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
    vec2 len2 = vec2(1. + (stretch - 1.) * len, 1. - .5 * len);
    float lob = .5 - .29 * len, clp = 1. / lob;
    vec4 s = vec4(0.);
    tap(s, vec2(0., -1.) - pp, dir, len2, lob, clp, b); tap(s, vec2(1., -1.) - pp, dir, len2, lob, clp, c);
    tap(s, vec2(-1., 0.) - pp, dir, len2, lob, clp, e); tap(s, vec2(0., 0.) - pp, dir, len2, lob, clp, f);
    tap(s, vec2(1., 0.) - pp, dir, len2, lob, clp, g); tap(s, vec2(2., 0.) - pp, dir, len2, lob, clp, h);
    tap(s, vec2(-1., 1.) - pp, dir, len2, lob, clp, i); tap(s, vec2(0., 1.) - pp, dir, len2, lob, clp, j);
    tap(s, vec2(1., 1.) - pp, dir, len2, lob, clp, k); tap(s, vec2(2., 1.) - pp, dir, len2, lob, clp, l);
    tap(s, vec2(0., 2.) - pp, dir, len2, lob, clp, n); tap(s, vec2(1., 2.) - pp, dir, len2, lob, clp, q);
    gl_FragColor = vec4(clamp(s.rgb / s.a, lo, hi), 1.);
  }`;

const RCAS = /* glsl */`
  uniform sampler2D tFrame;
  uniform float uSharp, uGrain, uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(tFrame, 0) - 1;
    vec3 e = texelFetch(tFrame, min(p, top), 0).rgb;
    vec3 b = texelFetch(tFrame, clamp(p + ivec2(0, -1), ivec2(0), top), 0).rgb, d = texelFetch(tFrame, clamp(p + ivec2(-1, 0), ivec2(0), top), 0).rgb;
    vec3 f = texelFetch(tFrame, clamp(p + ivec2(1, 0), ivec2(0), top), 0).rgb, h = texelFetch(tFrame, clamp(p + ivec2(0, 1), ivec2(0), top), 0).rgb;
    vec3 lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h));
    // The most sharpening that still cannot push a channel past black or white.
    vec3 a = min(lo, e) / max(4. * hi, 1e-4), z = (1. - max(hi, e)) / min(4. * lo - 4., -1e-4);
    vec3 lobes = max(-a, z);
    float lobe = max(-.1875, min(max(lobes.r, max(lobes.g, lobes.b)), 0.)) * uSharp;
    vec3 c = clamp((lobe * (b + d + f + h) + e) / (4. * lobe + 1.), 0., 1.);
    // Film grain belongs on the finished picture: enlarged with it, the grains would grow.
    float l = dot(c, vec3(.2126, .7152, .0722));
    c += (hash(gl_FragCoord.xy + floor(mod(uTime, 97.) * 24.) * vec2(3.1, 7.7)) - .5) * uGrain * (1. - .7 * abs(2. * l - 1.));
    gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
  }`;

/** Last pass of the composer while the 3D is drawn smaller than the canvas. */
export function createUpscalePass(THREE: typeof ThreeTypes) {
  const size = new THREE.Vector2(1, 1);
  const base = { vertexShader: VERTEX, depthTest: false, depthWrite: false, toneMapped: false };
  const easu = new THREE.ShaderMaterial({ ...base, name: "upscale", fragmentShader: EASU, uniforms: { tFrame: { value: null }, uOut: { value: size } } });
  const rcas = new THREE.ShaderMaterial({ ...base, name: "sharpen", fragmentShader: RCAS,
    uniforms: { tFrame: { value: null }, uSharp: { value: .87 }, uGrain: { value: 0 }, uTime: { value: 0 } } });
  const full = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

  class UpscalePass extends Pass {
    quad = new FullScreenQuad(easu);
    uniforms = rcas.uniforms;
    render(renderer: any, _write: any, read: any) {
      renderer.getDrawingBufferSize(size);
      if (full.width !== size.x || full.height !== size.y) full.setSize(size.x, size.y);
      this.draw(renderer, read.texture);
    }
    draw(renderer: any, frame: any) {
      easu.uniforms.tFrame.value = frame; rcas.uniforms.tFrame.value = full.texture;
      this.quad.material = easu; renderer.setRenderTarget(full); this.quad.render(renderer);
      this.quad.material = rcas; renderer.setRenderTarget(null); this.quad.render(renderer);
    }
    /** Link both shaders while the game loads, not in the middle of a fight. */
    warm(renderer: any) {
      // To the canvas, as in play: another target would link another variant. The loading screen covers it.
      const from = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), before = renderer.getRenderTarget();
      this.draw(renderer, from.texture);
      renderer.setRenderTarget(before); from.dispose();
    }
  }
  return new UpscalePass();
}

// A smaller picture makes the chip pick blurrier copies of every texture. This picks the ones full size would
// have used, so the detail is there to be rebuilt. A plain object: three shares those between materials.
const mip = { x: 0, y: 0 };
export function setTextureDetail(scale: number) { mip.x = scale < 1 ? Math.log2(scale) : 0; }
/** Call before any material compiles. */
export function installTextureDetail(THREE: typeof ThreeTypes) {
  const C = THREE.ShaderChunk as any;
  if (C.map_pars_fragment.includes("RB_MIP")) return;
  const declare = "\n#ifndef RB_MIP\n#define RB_MIP\nuniform vec2 rbMip;\n#endif\n";
  C.map_pars_fragment = declare + C.map_pars_fragment; C.normalmap_pars_fragment = declare + C.normalmap_pars_fragment;
  C.map_fragment = C.map_fragment.replace("texture2D( map, vMapUv )", "texture2D( map, vMapUv, rbMip.x )");
  C.normal_fragment_maps = C.normal_fragment_maps.replace(/texture2D\( normalMap, vNormalMapUv \)/g, "texture2D( normalMap, vNormalMapUv, rbMip.x )");
  for (const lib of Object.values(THREE.ShaderLib) as any[]) if (lib.uniforms?.map || lib.uniforms?.normalMap) lib.uniforms.rbMip = { value: mip };
}

/** Times what the graphics chip spends on a frame. Null where the browser does not offer it. */
export function createGpuClock(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const waiting: WebGLQuery[] = [], spare: WebGLQuery[] = [];
  let open = false, ms: number | null = null, tick = 0;
  return {
    get ms() { return ms; },
    forget() { ms = null; },
    begin() {
      if (!ext || open || waiting.length > 3 || tick++ % 4) return; // a sample now and then is plenty
      const q = spare.pop() ?? gl.createQuery();
      if (!q) return;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q); waiting.push(q); open = true;
    },
    end() {
      if (open) { gl.endQuery(ext.TIME_ELAPSED_EXT); open = false; }
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = waiting.shift()!, took = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        spare.push(q);
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && took > 0) ms = ms === null ? took : ms + (Math.min(took, ms * 3) - ms) * .15;
      }
    },
  };
}

/** Sizes the 3D may be drawn at, as a share of full size. FSR calls the last one "Quality": below it the loss shows.
 *  The first is a bonus for chips with half their time to spare. */
export const SMART_STEPS = [1.1, 1, .9, .8, .73, .67];
/** The chip gets this much of each frame; the rest is the browser's own work. */
const SHARE = .82;

/**
 * Picks the size. Down as soon as the chip is holding the game back, and up again only when there is clearly
 * room, so it settles instead of hunting. A slow processor is not helped by fewer pixels, so then it does nothing.
 */
export function createSmartResolution() {
  let slow = 0, calm = 0, wait = 6, raisedAt = -1e9, time = 0;
  return {
    reset() { slow = calm = 0; wait = 6; raisedAt = -1e9; },
    /** One sample, about once a second. Returns the scale to use. */
    next(scale: number, cap: number, s: { seconds: number; fps: number; targetFps: number; gpuMs: number | null; cpuMs: number }) {
      time += s.seconds;
      const budget = 1000 / s.targetFps * SHARE;
      const steps = SMART_STEPS.filter((v) => v <= cap + .001);
      if (!steps.length) return Math.min(scale, cap); // the player asked for less than this would ever pick
      const behind = s.fps < s.targetFps * .94;
      const chipIsWhy = s.gpuMs !== null ? s.gpuMs > budget * .9 : s.cpuMs < 1000 / s.fps * .6;
      if (behind && chipIsWhy) { slow++; calm = 0; } else { slow = 0; calm++; }

      const lower = steps.filter((v) => v < scale - .001);
      if (slow >= 2 && lower.length) {
        if (time - raisedAt < 12) wait = Math.min(90, wait * 2.5); // that step up did not hold: be slower to try again
        slow = 0;
        // Only part of the cost follows the pixel count; go straight to the size that should fit.
        const ms = s.gpuMs ?? 1000 / s.fps;
        return lower.find((v) => ms * (.25 + .75 * (v / scale) ** 2) <= budget) ?? lower[lower.length - 1];
      }
      const higher = steps.filter((v) => v > scale + .001).pop();
      const room = higher! > 1 ? s.gpuMs !== null && s.gpuMs < budget * .5 : s.gpuMs === null || s.gpuMs * (higher! / scale) ** 2 < budget * .85;
      if (higher && calm >= wait && room) {
        calm = 0; raisedAt = time;
        return higher;
      }
      return scale;
    },
  };
}
