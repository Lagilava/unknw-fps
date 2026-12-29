// The soft bloom of Cinematic Mode (asked for: "not normal bloom, but soft bloom ... I don't want to hide details").
// It works like the mist filter film crews screw in front of a lens: a little of the bright light is scattered wide, and some
// of that is taken from where it was. Lamps get a halo and sunlit edges go soft, but the glow levels off, so a bright sky does
// not wash out what stands in front of it, and dark places far from light stay dark.
//  - There is no threshold, only a soft knee, so nothing pops in or out as it crosses a line.
//  - The sharp picture underneath is never blurred: only light moves. Edges and textures keep their detail.
//  - It judges brightness as the player sees it (after the wave's exposure and the camera's meter).
// The picture is shrunk in steps to 9 lines and brought back up, each size laid over the last. The steps have fixed heights,
// so the glow is equally wide at 720p, at 4K and while smart upscaling changes the resolution.
// The grade (color_grade.ts) puts it into the picture: `glow` in a Look is how much, and at 0 this pass does nothing.
import type * as ThreeTypes from "three";

const HEIGHTS = [288, 144, 72, 36, 18, 9];

/** Which part of the light scatters: hardly any at mid grey, most of it in skies, lamps and fire. The grade uses the same sum. */
export const GLOW_GLSL = /* glsl */`
  vec3 rbScatter(vec3 c, float knee) {
    float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
    return c * (l * l / (l * l + knee * knee)) * min(1.0, 5.0 / l);
  }`;

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
// Thirteen reads in five overlapping boxes: steady when small bright things move.
const DOWN = /* glsl */`
  uniform sampler2D tFrom, uMeter; uniform float uFirst, uExposure, uKnee; varying vec2 vUv;
  ${GLOW_GLSL}
  vec4 at(vec2 o) {
    vec3 c = texture2D(tFrom, vUv + o / vec2(textureSize(tFrom, 0))).rgb;
    if (uFirst < .5) return vec4(c, 1.);
    if (any(isnan(c)) || any(isinf(c))) return vec4(0., 0., 0., 1.);
    c = rbScatter(max(c, 0.) * uExposure * exp2(texelFetch(uMeter, ivec2(0), 0).r), uKnee);
    float w = 1. / (1. + max(c.r, max(c.g, c.b))); // one glaring pixel must not flicker
    return vec4(c * w, w);
  }
  void main() {
    vec4 s = at(vec2(0.)) * .125;
    s += (at(vec2(-1., -1.)) + at(vec2(1., -1.)) + at(vec2(-1., 1.)) + at(vec2(1., 1.))) * .125;
    s += (at(vec2(-2., 0.)) + at(vec2(2., 0.)) + at(vec2(0., -2.)) + at(vec2(0., 2.))) * .0625;
    s += (at(vec2(-2., -2.)) + at(vec2(2., -2.)) + at(vec2(-2., 2.)) + at(vec2(2., 2.))) * .03125;
    gl_FragColor = vec4(s.rgb / s.a, 1.);
  }`;
const UP = /* glsl */`
  uniform sampler2D tFrom; uniform float uSpread; varying vec2 vUv;
  void main() {
    vec2 p = 1. / vec2(textureSize(tFrom, 0));
    vec3 s = texture2D(tFrom, vUv).rgb * 4.;
    s += (texture2D(tFrom, vUv + p * vec2(1., 0.)).rgb + texture2D(tFrom, vUv - p * vec2(1., 0.)).rgb
        + texture2D(tFrom, vUv + p * vec2(0., 1.)).rgb + texture2D(tFrom, vUv - p * vec2(0., 1.)).rgb) * 2.;
    s += texture2D(tFrom, vUv + p).rgb + texture2D(tFrom, vUv - p).rgb
       + texture2D(tFrom, vUv + p * vec2(1., -1.)).rgb + texture2D(tFrom, vUv + p * vec2(-1., 1.)).rgb;
    gl_FragColor = vec4(s / 16., uSpread);
  }`;

/** Heights of the shrinking steps for a picture this high: halves until the fixed ones begin. */
export function glowSteps(height: number): number[] {
  const steps: number[] = [];
  for (let h = Math.round(height / 2); h > HEIGHTS[0] * 1.5; h = Math.round(h / 2)) steps.push(h);
  return [...steps, ...HEIGHTS.filter(h => h < height)];
}

/** A composer pass that goes between the camera's meter and the grade. It only fills the grade's tGlow. */
export function createSoftGlow(THREE: typeof ThreeTypes, grade: any) {
  const g = grade.uniforms;
  const material = (fragmentShader: string, uniforms: any, more = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...more });
  // The grade's own uniform objects, so both always work with the same exposure and knee.
  const down = material(DOWN, { tFrom: { value: null }, uFirst: { value: 1 }, uMeter: g.uMeter, uExposure: g.uExposure, uKnee: g.uGlowKnee });
  // Laid over the sharper size below it: this much of the wide one, the rest of the narrow one.
  const up = material(UP, { tFrom: { value: null }, uSpread: { value: .72 } }, { transparent: true, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), down); quad.frustumCulled = false;
  const stage = new THREE.Scene(); stage.add(quad); const eye = new THREE.Camera();
  let targets: any[] = [], size = "";
  const free = () => { for (const t of targets) t.dispose(); targets = []; size = ""; g.tGlow.value = null; };
  function fit(width: number, height: number) {
    if (size === width + "x" + height) return;
    free(); size = width + "x" + height;
    targets = glowSteps(height).map(h => new THREE.WebGLRenderTarget(Math.max(1, Math.round(h * width / height)), h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
  }
  function draw(renderer: any, read: any) {
    const was = renderer.getRenderTarget(), clears = renderer.autoClear;
    const step = (m: any, from: any, to: any) => { quad.material = m; m.uniforms.tFrom.value = from.texture; renderer.setRenderTarget(to); renderer.render(stage, eye); };
    renderer.autoClear = false;
    fit(read.width, read.height);
    targets.forEach((to, i) => { down.uniforms.uFirst.value = i ? 0 : 1; step(down, i ? targets[i - 1] : read, to); });
    // Back up to the first fixed size: the glow holds nothing finer than that.
    const top = targets.length - Math.min(HEIGHTS.length, targets.length);
    for (let i = targets.length - 1; i > top; i--) step(up, targets[i], targets[i - 1]);
    g.tGlow.value = targets[top]?.texture ?? null;
    renderer.autoClear = clears; renderer.setRenderTarget(was);
  }
  return {
    enabled: true, needsSwap: false, clear: false, renderToScreen: false,
    /** How much each wider size counts, 0..1. */
    set spread(v: number) { up.uniforms.uSpread.value = v; },
    setSize() {}, dispose() { free(); down.dispose(); up.dispose(); },
    /** Link both shaders during loading, so choosing Cinematic Mode later does not stutter. */
    warm(renderer: any) { const t = new THREE.WebGLRenderTarget(64, 36, { type: THREE.HalfFloatType, depthBuffer: false }); draw(renderer, t); t.dispose(); free(); },
    render(renderer: any, _write: any, read: any) { if (g.uGlow.value > 0) draw(renderer, read); else if (targets.length) free(); },
  };
}
