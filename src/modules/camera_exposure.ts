// The camera meters what it sees, like a real one. Asked for: "our game camera does not capture exposure realistically".
// One fixed exposure showed a lamp-lit deck and a sunlit yard equally bright, from anywhere. Now facing the sun stops
// the camera down, and under a deck it opens up, so the day outside glares until you step back out.
//
// Two tiny passes on the graphics chip, nothing is read back: the picture shrunk to brightness on a small grid, then one
// texel that remembers the camera's setting and eases it. The grade reads that texel (uMeter in color_grade.ts).
//  - It only follows part of the way (STRENGTH, LIMIT), so night stays night and a dark corner stays dark.
//  - `key` is what the meter reads on an ordinary view of the weather (`meter` in arena_weather.ts): there it changes nothing.
//  - Small bright things (lamps, muzzle flashes, the sun's disc) are clipped, so they cannot pump the picture.
import type * as ThreeTypes from "three";

const GRID = [32, 18] as const;
/** Share of the difference the camera makes up. */
const STRENGTH = 1;
/** Stops it may close and open. */
const LIMIT = { down: 1.3, up: 1 };
/** Seconds to get most of the way. Bright light is dealt with faster than darkness, by eyes and cameras alike. */
const SECONDS = { down: 0.45, up: 1.1 };

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const SHRINK = /* glsl */`
  uniform sampler2D tScene; uniform float uSun; varying vec2 vUv;
  void main() {
    float sum = 0., light = 0., sun = 0.;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec2 at = vUv + (vec2(x, y) - 1.5) / 4. / vec2(${GRID[0]}., ${GRID[1]}.);
      float l = dot(texture2D(tScene, at).rgb, vec3(.2126, .7152, .0722));
      l = clamp(l > 0. ? l : 0., .0005, 16.); // (l > 0.) also drops a NaN
      sum += log2(l); light += min(l, 4.); sun += step(uSun, l);
    }
    gl_FragColor = vec4(sum / 16., light / 16., sun / 16., 1.);
  }`;
const SETTLE = /* glsl */`
  uniform sampler2D tGrid, tLast; uniform float uKey, uDt, uFree, uCut;
  void main() {
    float sum = 0., all = 0., light = 0., sun = 0.;
    for (int y = 0; y < ${GRID[1]}; y++) for (int x = 0; x < ${GRID[0]}; x++) {
      vec2 p = (vec2(x, y) + .5) / vec2(${GRID[0]}., ${GRID[1]}.) * 2. - 1.;
      float w = mix(1., .3, smoothstep(.35, 1.15, length(p)));
      vec3 g = texelFetch(tGrid, ivec2(x, y), 0).rgb;
      sum += w * clamp(g.r - uKey, -3.5, 3.); light += w * min(g.g, exp2(uKey + 3.5)); sun += w * g.b; all += w;
    }
    // The sun itself is worth a stop, and it is back when a tower covers it.
    // A light meter adds up light, so a bright sky counts for more than the dark walls round it; an eye goes more by the middle tones.
    float off = mix(sum / all, log2(max(light / all, 1e-4)) - uKey, .6) + .9 * min(1., sun / all * 260.), want = clamp(-off * ${STRENGTH.toFixed(2)}, -${LIMIT.down.toFixed(2)}, ${LIMIT.up.toFixed(2)}) * uFree, last = texelFetch(tLast, ivec2(0), 0).r;
    if (!(abs(last) < 4.)) last = 0.;
    float ease = max(uCut, 1. - exp(-uDt / (want < last ? ${SECONDS.down.toFixed(2)} : ${SECONDS.up.toFixed(2)})));
    gl_FragColor = vec4(mix(last, want, ease), off, 0., 1.);
  }`;

export interface ExposureState {
  /** What the meter should read on an ordinary view, log2 of the scene's light. */
  key: number;
  /** 1: the camera sets itself. 0: it goes back to the wave's own exposure (blackouts, cutscenes, the menu). */
  free: number;
  /** Take the new setting at once: the picture just cut to somewhere else. */
  cut: boolean;
  /** Light this bright can only be the sun's disc. */
  sun: number;
  /** Seconds since the last picture, for a page that steps its own clock. */
  dt?: number;
}

/** A composer pass that goes right before the grade. It changes nothing in the picture itself. */
export function createExposurePass(THREE: typeof ThreeTypes, grade: any, state: () => ExposureState) {
  const target = (w: number, h: number, type: ThreeTypes.TextureDataType) => new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
  const grid = target(GRID[0], GRID[1], THREE.HalfFloatType);
  // Full floats: at 144 frames a second each step is smaller than a half float can hold.
  let last = target(1, 1, THREE.FloatType), next = target(1, 1, THREE.FloatType), fresh = true;
  const material = (fragmentShader: string, uniforms: any) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const shrink = material(SHRINK, { tScene: { value: null }, uSun: { value: 99 } });
  const settle = material(SETTLE, { tGrid: { value: grid.texture }, tLast: { value: null }, uKey: { value: -2 }, uDt: { value: 0 }, uFree: { value: 0 }, uCut: { value: 1 } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shrink); quad.frustumCulled = false;
  const stage = new THREE.Scene(); stage.add(quad); const eye = new THREE.Camera();
  let device: any = null, before = 0;
  return {
    enabled: true, needsSwap: false, clear: false, renderToScreen: false,
    setSize() {}, dispose() { grid.dispose(); last.dispose(); next.dispose(); shrink.dispose(); settle.dispose(); },
    render(renderer: any, _write: any, read: any) {
      device = renderer;
      const was = renderer.getRenderTarget(), u = settle.uniforms, s = state(), t = performance.now();
      const step = (m: any, to: any) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, eye); };
      // The very first frame, behind the loading screen, runs it whatever happens, so its shader is not built in play.
      if (s.free || fresh) { shrink.uniforms.tScene.value = read.texture; shrink.uniforms.uSun.value = s.sun; step(shrink, grid); }
      u.uKey.value = s.key; u.uFree.value = s.free; u.uDt.value = s.dt ?? Math.min(.25, (t - before) / 1000); before = t;
      u.uCut.value = s.cut || fresh ? 1 : 0; u.tLast.value = last.texture; fresh = false;
      step(settle, next);
      [last, next] = [next, last];
      grade.uniforms.uMeter.value = last.texture;
      renderer.setRenderTarget(was);
    },
    /** For tests and tuning: the camera's setting in stops, and how far the view is from the key. Slow. */
    read() {
      if (!device) return null;
      const out = new Float32Array(4); device.readRenderTargetPixels(last, 0, 0, 1, 1, out);
      return { stops: out[0], off: out[1], key: settle.uniforms.uKey.value };
    },
  };
}
