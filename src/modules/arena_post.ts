// Screen-space light for the WebGL composer: contact shading, reflections on wet ground and
// shafts of light from the sun. Runs right after the scene, in linear HDR.
//
//   half size:    occlusion + reflection (two targets, one draw), then smoothed
//   quarter size: light shafts
//   full size:    join them onto the frame
//
// It needs the scene's depth, so prepareDepth() must be called on the composer.
import type * as ThreeTypes from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

export function prepareDepth(THREE: typeof ThreeTypes, composer: any) {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    target.depthTexture = new THREE.DepthTexture(target.width, target.height, THREE.UnsignedIntType);
    target.dispose(); // rebuilt with the depth texture on next use
  }
}

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

const GATHER = /* glsl */`
  layout(location = 0) out vec4 oRefl;
  layout(location = 1) out vec4 oOcc;
  in vec2 vUv;
  uniform sampler2D tColor, tDepth, tSite, tSky;
  uniform mat4 uProj, uInvProj, uCam, uView;
  uniform vec2 uSize;         // full-size pixels
  uniform highp sampler2D tWake; uniform vec4 uWake; // waves round the player (water_wake.ts)
  uniform vec4 uState, uBox;  // wetness, rain, seconds, night / slab x0, z0, width, depth
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float ns(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 3; i++) { s += a * ns(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; } return s / .875; }
  float dep(vec2 uv) { return textureLod(tDepth, uv, 0.).r; }
  // The inverse of a perspective matrix is mostly zeros, and this runs dozens of times per pixel: only the terms that count.
  float zAt(float d) { return uInvProj[3][2] / (uInvProj[2][3] * (d * 2. - 1.) + uInvProj[3][3]); }
  vec3 viewAt(vec2 uv, float d) { vec2 c = uv * 2. - 1.; return vec3(uInvProj[0][0] * c.x + uInvProj[3][0], uInvProj[1][1] * c.y + uInvProj[3][1], uInvProj[3][2]) / (uInvProj[2][3] * (d * 2. - 1.) + uInvProj[3][3]); }
  // A half-size pixel sits on the corner between four depth texels, so read positions at a texel's
  // own centre: otherwise depth and place disagree and flat walls get stripes.
  vec2 texel(vec2 uv) { return (floor(uv * uSize + .01) + .5) / uSize; }
  vec3 posAt(vec2 uv) { uv = texel(uv); return viewAt(uv, dep(uv)); }
  void main() {
    oRefl = vec4(0.); oOcc = vec4(1., 1e4, 0., 1.);
    vec2 here = texel(vUv);
    float d = dep(here);
    if (d >= .999999) return;
    vec3 P = viewAt(here, d);
    vec2 px = 1. / uSize;
    // Normal from depth, taking the nearer neighbour on each axis so edges stay clean.
    vec3 r = posAt(here + vec2(px.x, 0.)) - P, l = P - posAt(here - vec2(px.x, 0.));
    vec3 u = posAt(here + vec2(0., px.y)) - P, b = P - posAt(here - vec2(0., px.y));
    vec3 N = cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b);
    float nl = length(N);
    if (!(nl > 1e-12)) return;
    N /= nl;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));

    // Contact shading: a tight radius for feet and seams, a wide one for corners.
    float occ = 0., z = -P.z;
    if (z < 90.) {
      float R = 1.1, scr = min(R * uProj[1][1] * .5 / z, .22);
      for (int i = 0; i < AO_TAPS; i++) {
        float k = (float(i) + ign) / float(AO_TAPS), a = float(i) * 2.399963 + ign * 6.2831853;
        vec2 q = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * scr * k * k;
        vec3 v = posAt(q) - P;
        float vv = dot(v, v);
        occ += max(0., dot(v, N) - .015 - z * .0012) / (vv + .02) * smoothstep(R * R * 1.6, 0., vv);
      }
      occ = occ * 1.7 / float(AO_TAPS) * (1. - smoothstep(55., 90., z));
    }
    oOcc = vec4(clamp(1. - occ, 0., 1.), z, 0., 1.);

    // Reflections: flat ground only, where it is wet. Matches the wetness in environment.js.
    vec3 W = (uCam * vec4(P, 1.)).xyz, Nw = mat3(uCam) * N;
    if (W.y > .25 || W.y < -.4 || Nw.y < .9 || z > 95.) return;
    vec2 s = (W.xz - uBox.xy) / uBox.zw;
    bool slab = s.x > 0. && s.y > 0. && s.x < 1. && s.y < 1.;
    float open = slab ? smoothstep(.12, .45, textureLod(tSky, s, 0.).r) : 1.;
    float puddle = slab ? textureLod(tSite, s, 0.).a : 0.;
    if (max(uState.x * open, puddle) < .05) return; // dry, whatever the pattern says
    float pool = smoothstep(.5, .66, fbm(W.xz * .13 + 3.));
    float wet = max(uState.x * open * (.3 + .7 * pool), puddle);
    if (wet < .05) return;
    vec2 wk = (W.xz - uWake.xy) * uWake.z, lean = vec2(0.);
    if (uWake.w > .5 && min(wk.x, wk.y) > .01 && max(wk.x, wk.y) < .99) {
      vec4 c = textureLod(tWake, wk, 0.); float d = 1. / 256.;
      lean = vec2(c.r - textureLod(tWake, wk + vec2(d, 0.), 0.).r, c.r - textureLod(tWake, wk + vec2(0., d), 0.).r) * 25. * clamp(wet, .25, 1.);
      wet *= 1. - .7 * c.b * (1. - max(pool * open, puddle)); // the film is wiped off there
    }
    vec3 V = normalize(W - uCam[3].xyz);
    float rough = .035 * (1. - pool * open);
    vec3 n = normalize(vec3((ns(W.xz * 5. + uState.z * .5 * uState.y) - .5) * (rough + .03 * uState.y), 1., (ns(W.zx * 5. + 9.) - .5) * (rough + .03 * uState.y)));
    n = normalize(n + vec3(lean.x, 0., lean.y));
    vec3 D = reflect(V, n);
    D.y = abs(D.y);
    float t = .12 + z * .004, step_ = t; bool hit = false; vec2 at = vec2(-1.);
    vec3 Pv = P, Dv = mat3(uView) * D;
    t *= .6 + ign * .8;
    for (int i = 0; i < SSR_TAPS; i++) {
      vec3 q = Pv + Dv * t;
      if (q.z > -.05) break;
      vec4 c = uProj * vec4(q, 1.); vec2 uv = c.xy / c.w * .5 + .5;
      if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
      float sd = dep(uv), sz = zAt(sd);
      if (sd >= .999999) at = uv;
      else if (q.z < sz && q.z > sz - step_ * 1.4 - .25) {
        float lo = t - step_, hi = t;
        for (int j = 0; j < 4; j++) {
          float m = (lo + hi) * .5; vec3 qm = Pv + Dv * m; vec4 cm = uProj * vec4(qm, 1.); vec2 um = cm.xy / cm.w * .5 + .5;
          if (qm.z < zAt(dep(um))) hi = m; else lo = m;
          uv = um;
        }
        at = uv; hit = true; break;
      } else at = vec2(-1.);
      step_ = t * SSR_GROWTH; t += step_;
    }
    if (at.x < 0.) return;
    float fres = .10 + .9 * pow(1. - clamp(dot(-V, n), 0., 1.), 4.);
    vec2 e = smoothstep(vec2(0.), vec2(.09), at) * smoothstep(vec2(0.), vec2(.09), 1. - at);
    float k = clamp(fres * wet * 1.15, 0., .85) * e.x * e.y * (1. - smoothstep(60., 95., z)) * (hit ? 1. : .7);
    oRefl = vec4(min(textureLod(tColor, at, 0.).rgb, vec3(1.8)) * k, k);
  }`;

const SHAFTS = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tColor, tDepth;
  uniform vec3 uSun;   // screen position, visibility
  uniform float uAspect;
  void main() {
    vec2 step_ = (uSun.xy - vUv) / 26. * .92;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec2 p = vUv + step_ * ign; float sum = 0., w = 1.;
    for (int i = 0; i < 26; i++) {
      vec2 o = (p - uSun.xy) * vec2(uAspect, 1.);
      sum += step(.999999, textureLod(tDepth, p, 0.).r) * exp(-dot(o, o) * 7.) * w * min(dot(textureLod(tColor, p, 0.).rgb, vec3(.33)), 1.6);
      w *= .955; p += step_;
    }
    gl_FragColor = vec4(vec3(sum / 26. * uSun.z), 1.);
  }`;

// Evens out the grain of the shading and the reflections, never across a depth edge. Half size too:
// it is a blur, and at full size it was the dearest part of the whole effect.
const SMOOTH = /* glsl */`
  layout(location = 0) out vec4 oRefl;
  layout(location = 1) out vec4 oOcc;
  in vec2 vUv;
  uniform sampler2D tRefl, tOcc;
  uniform vec2 uHalf;
  void main() {
    vec2 o0 = textureLod(tOcc, vUv, 0.).rg;
    float occ = o0.r, w = 1.;
    vec4 re = textureLod(tRefl, vUv, 0.);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .7854; vec2 q = vUv + vec2(cos(a), sin(a)) * (mod(float(i), 2.) < .5 ? 1.2 : 2.3) / uHalf;
      vec2 s = textureLod(tOcc, q, 0.).rg;
      float k = exp(-abs(s.g - o0.g) * 9. / (1. + o0.g * .12));
      occ += s.r * k; w += k;
      re += textureLod(tRefl, q, 0.);
    }
    oRefl = re / 9.; oOcc = vec4(occ / w, o0.g, 0., 1.);
  }`;

const JOIN = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tColor, tRefl, tOcc, tShaft;
  uniform vec3 uGlow;
  // Slow time: where the player stands and how far the front has got, how far in we are, the arena's line colour.
  uniform sampler2D tDepth;
  uniform mat4 uInvProj, uCam;
  uniform vec4 uFront;
  uniform float uHeld;
  uniform vec3 uLine;
  vec3 slowTime(vec3 c) {
    float d = textureLod(tDepth, vUv, 0.).r;
    vec4 v = uInvProj * vec4(vec3(vUv, d) * 2. - 1., 1.);
    vec3 w = (uCam * vec4(v.xyz / v.w, 1.)).xyz;
    bool sky = d >= .999999;
    float away = sky ? 170. : min(distance(w, uFront.xyz), 170.), behind = uFront.w - away;
    // Colour drains from everything but the player, who is still in their own time. What gives off
    // coloured light keeps it: cores, warnings on the ground and gunfire have to be readable.
    float held = smoothstep(0., 3., behind) * smoothstep(1.15, 1.9, away) * uHeld;
    float l = dot(c, vec3(.2126, .7152, .0722)), hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
    float lit = smoothstep(.5, .8, (hi - lo) / max(hi, 1e-4)) * smoothstep(.2, .8, hi);
    c = mix(c, l * vec3(.74, .93, .90), held * (.88 - .75 * lit));
    // The front: the grid shows through for a moment as it passes, the way it draws a body in.
    if (!sky && behind > -1. && away > 1.) {
      vec3 cell = w * .5 + .19, wide = max(fwidth(cell), vec3(1e-4));
      vec3 ink = (1. - min(abs(fract(cell) - .5) / wide, 1.)) * (1. - smoothstep(.12, .4, wide));
      float line = max(ink.x, max(ink.y, ink.z));
      c += uLine * uHeld * (line * 1.1 * exp(-max(behind, 0.) / (2. + away * .12)) * step(0., behind) + .22 * exp(-abs(behind) * 2.5));
    }
    return c;
  }
  // The dark the drones bring (wave 40's opening, modules/blackouts.ts): a wall of black smoke that rolls over the site,
  // or closes in round one spot. Marched through, so it has a face, a height and light inside it.
  uniform vec4 uDark;      // wall: the way it travels (x, z), how far it has come. ring: its centre (x, z), its radius. w: 1 = ring
  uniform vec4 uDarkState; // how much of it there is, its height in metres, seconds, how far its shadow falls ahead of it
  uniform vec4 uCores[6];  // lights inside it: x, y, z, strength
  uniform float uCoreFall; // how quickly that light dies away
  uniform vec3 uDarkDay;   // the daylight on its face
  float h13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float within(vec3 p) { return uDark.w > .5 ? distance(p.xz, uDark.xy) - uDark.z : uDark.z - dot(p.xz, uDark.xy); }
  vec3 rollAt(vec3 p) { float s = uDarkState.y > 15. ? .085 : .34; vec3 q = p * s; q.y -= uDarkState.z * .22 * (s > .2 ? 1.6 : 1.); q.xz += uDarkState.z * .07; return q; }
  float rolls(vec3 q) { float a = n3(q); return a * .62 + n3(q * 2.3 + 7.1 + a * .8) * .38; } // big rolls that turn over at the face, small ones on them
  vec3 theDark(vec3 c) {
    float d = textureLod(tDepth, vUv, 0.).r;
    vec4 v = uInvProj * vec4(vec3(vUv, d) * 2. - 1., 1.);
    vec3 w = (uCam * vec4(v.xyz / v.w, 1.)).xyz, eye = uCam[3].xyz, ray = w - eye;
    float len = length(ray), H = uDarkState.y, big = H > 15. ? 1. : .3; ray /= len;
    // What it is about to reach is already in its shadow. What stands higher than it is still in daylight.
    if (d >= .999999) len = 520.;
    else c *= mix(1., H > 15. ? .36 : .22, smoothstep(-uDarkState.w, 0., within(w)) * (1. - smoothstep(H * .8, H * 1.7, w.y) * step(15., H)) * uDarkState.x);
    float t0 = 0., run = H > 15. ? 62. : 15.;
    if (uDark.w < .5) { float s0 = within(eye), rate = -dot(ray.xz, uDark.xy); if (s0 < -9.) { if (rate < 1e-3) return c; t0 = (-9. - s0) / rate; } }
    else {
      if (eye.y > H + 2.) { if (ray.y > -1e-3) return c; t0 = (eye.y - H - 2.) / -ray.y; }
      vec2 o = eye.xz - uDark.xy; float R = max(uDark.z - 3., 0.), a = dot(ray.xz, ray.xz), b = dot(o, ray.xz), k = dot(o, o) - R * R;
      if (k < 0. && a > 1e-5) t0 = max(t0, (-b + sqrt(max(b * b - a * k, 0.))) / a);
    }
    if (t0 >= len) return c;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float step_ = min(run, len - t0) / float(DARK_TAPS), through = 1.; vec3 lit = vec3(0.);
    for (int i = 0; i < DARK_TAPS; i++) {
      float t = t0 + (float(i) + ign) * step_; vec3 p = eye + ray * t;
      vec3 q = rollAt(p); float s = within(p), r = rolls(q), b = r * .8 + .12 * n3(q * 5.1 + 3.3 - uDarkState.z * .1) + .08 * n3(q * 11.3 + 1.7);
      // Some of it towers and some of it lags, or its crest is a hedge.
      float tower = big > .5 ? .62 + .8 * n3(vec3(p.xz * .021, uDarkState.z * .05).xzy) : 1., top = H * tower * (1. - exp(-max(s + 6. * big, 0.) / (9. * big))) + (b - .5) * H * .6;
      float dens = smoothstep(0., 5. * big, s + (b - .5) * 26. * big) * smoothstep(0., big > .5 ? 11. : 1.6, top - p.y);
      if (dens < .004) continue;
      // Ash, lit from the sky: a roll is pale on top and dark beneath, and the light is gone a few metres in.
      float deep = exp(-max(min(s, top - p.y), 0.) / (9. * big)), shade = clamp(.42 + (r - rolls(q + vec3(0., .5, -.28))) * 2.4, 0., 1.);
      vec3 col = uDarkDay * (.006 + .15 * shade * shade * deep * (.3 + .7 * clamp(p.y / H, 0., 1.)));
      if (big > .5) col = mix(col, uDarkDay * .15, 1. - exp(-t * .0024)); // the air between it and us
      for (int k = 0; k < 6; k++) { vec3 o = p - uCores[k].xyz; col += vec3(.2, .46, .88) * uCores[k].w * (.2 + b * b * 1.6) / (1. + dot(o, o) * uCoreFall); }
      float gone = 1. - exp(-dens * step_ * (big > .5 ? .55 : 1.5));
      lit += col * gone * through; through *= 1. - gone;
      if (through < .01) break;
    }
    // Deep in it there is nothing left to see, however thinly it was sampled.
    vec3 end = eye + ray * min(t0 + run, len);
    through *= 1. - smoothstep(4. * big, 14. * big, within(end)) * step(end.y, H * .8);
    return mix(c, c * through + lit, uDarkState.x);
  }
  void main() {
    vec4 c = texture2D(tColor, vUv);
    if (any(isnan(c)) || any(isinf(c))) c = vec4(0., 0., 0., 1.); // bloom would spread one bad pixel over the frame
    float occ = textureLod(tOcc, vUv, 0.).r;
    vec4 re = textureLod(tRefl, vUv, 0.);
    // Light sources are not darkened by what stands near them.
    float l = dot(c.rgb, vec3(.2126, .7152, .0722));
    c.rgb *= mix(mix(vec3(occ), vec3(pow(occ, .8), occ, pow(occ, .92)), .3), vec3(1.), smoothstep(1.2, 2.6, l));
    c.rgb = c.rgb * (1. - re.a * .75) + re.rgb;
    c.rgb += uGlow * texture2D(tShaft, vUv).r;
    if (uDarkState.x > 0.) c.rgb = theDark(c.rgb);
    if (uHeld > 0.) c.rgb = slowTime(c.rgb);
    gl_FragColor = c;
  }`;

export interface ArenaPostSource {
  camera: () => ThreeTypes.PerspectiveCamera;
  sunDir: () => ThreeTypes.Vector3 | null;
  shaft: () => number;
  glow: () => ThreeTypes.Color | null;
}

export function createArenaPost(THREE: typeof ThreeTypes, atmo: any, source: ArenaPostSource, high: boolean) {
  const half = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false } as any);
  const smooth = half.clone();
  const quarter = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const mat4 = () => ({ value: new THREE.Matrix4() }), tex = () => ({ value: null as any });
  const base = { vertexShader: VERTEX, depthTest: false, depthWrite: false, toneMapped: false };
  const size = new THREE.Vector2(4, 4);
  const twoOut = { ...base, glslVersion: THREE.GLSL3, vertexShader: "out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }" };
  const gather = new THREE.ShaderMaterial({ ...twoOut, fragmentShader: GATHER,
    defines: { AO_TAPS: high ? 14 : 9, SSR_TAPS: high ? 26 : 18, SSR_GROWTH: high ? ".24" : ".36" },
    uniforms: { tColor: tex(), tDepth: tex(), tSite: atmo.siteMap, tSky: atmo.siteSky, uProj: mat4(), uInvProj: mat4(), uCam: mat4(), uView: mat4(),
      uSize: { value: size }, uState: atmo.state, uBox: atmo.siteBox, tWake: atmo.wake?.map ?? tex(), uWake: atmo.wake?.box ?? { value: new THREE.Vector4() } } });
  const shafts = new THREE.ShaderMaterial({ ...base, fragmentShader: SHAFTS,
    uniforms: { tColor: tex(), tDepth: tex(), uSun: { value: new THREE.Vector3() }, uAspect: { value: 1 } } });
  const blur = new THREE.ShaderMaterial({ ...twoOut, fragmentShader: SMOOTH,
    uniforms: { tRefl: { value: half.textures[0] }, tOcc: { value: half.textures[1] }, uHalf: { value: new THREE.Vector2(4, 4) } } });
  const join = new THREE.ShaderMaterial({ ...base, fragmentShader: JOIN, defines: { DARK_TAPS: high ? 26 : 16 },
    uniforms: { tColor: tex(), tRefl: { value: smooth.textures[0] }, tOcc: { value: smooth.textures[1] }, tShaft: tex(), uGlow: { value: new THREE.Color() },
      tDepth: tex(), uInvProj: mat4(), uCam: mat4(), uFront: { value: new THREE.Vector4() }, uHeld: { value: 0 }, uLine: { value: new THREE.Color() },
      uDark: { value: new THREE.Vector4() }, uDarkState: { value: new THREE.Vector4() }, uDarkDay: { value: new THREE.Color() }, uCoreFall: { value: 1 }, uCores: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) } } });
  const sun = new THREE.Vector3(), forward = new THREE.Vector3();

  class ArenaPost extends Pass {
    quad = new FullScreenQuad(gather);
    /** Slow time, written every frame by the game (see slow_time.ts). */
    slow = { strength: 0, reach: 0, centre: new THREE.Vector3() };
    /** The dark a film brings on (blackouts.ts), written by the game while one plays. `amount` 0 is off. */
    dark = { amount: 0, ring: false, x: 0, z: 0, reach: 0, height: 40, shadow: 20, coreFall: 1, time: 0, day: join.uniforms.uDarkDay.value as ThreeTypes.Color, cores: join.uniforms.uCores.value as ThreeTypes.Vector4[] };
    setSize(w: number, h: number) {
      size.set(Math.floor(w), Math.floor(h));
      const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2));
      half.setSize(hw, hh); smooth.setSize(hw, hh); blur.uniforms.uHalf.value.set(hw, hh);
      quarter.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
    }
    render(renderer: any, writeBuffer: any, readBuffer: any) {
      const cam = source.camera(), g = gather.uniforms;
      const draw = (material: ThreeTypes.ShaderMaterial, target: any) => {
        this.quad.material = material; renderer.setRenderTarget(target); this.quad.render(renderer);
      };
      g.tColor.value = readBuffer.texture; g.tDepth.value = readBuffer.depthTexture;
      g.uProj.value.copy(cam.projectionMatrix); g.uInvProj.value.copy(cam.projectionMatrixInverse);
      g.uCam.value.copy(cam.matrixWorld); g.uView.value.copy(cam.matrixWorldInverse);
      draw(gather, half);
      draw(blur, smooth);

      const dir = source.sunDir(), s = shafts.uniforms;
      let strength = 0;
      if (dir) {
        cam.getWorldDirection(forward);
        strength = source.shaft() * Math.max(0, forward.dot(dir) - .15) * 1.3;
        sun.setFromMatrixPosition(cam.matrixWorld).addScaledVector(dir, 300).project(cam);
      }
      s.tColor.value = readBuffer.texture; s.tDepth.value = readBuffer.depthTexture;
      s.uSun.value.set(sun.x * .5 + .5, sun.y * .5 + .5, strength); s.uAspect.value = size.x / size.y;
      if (strength > 0) draw(shafts, quarter);

      const j = join.uniforms;
      j.tColor.value = readBuffer.texture;
      j.tShaft.value = quarter.texture;
      j.uGlow.value.setRGB(0, 0, 0);
      if (strength > 0 && source.glow()) j.uGlow.value.copy(source.glow()!);
      const slow = this.slow;
      j.uHeld.value = slow.strength;
      j.tDepth.value = readBuffer.depthTexture;
      const dark = this.dark;
      j.uDark.value.set(dark.x, dark.z, dark.reach, dark.ring ? 1 : 0); j.uDarkState.value.set(dark.amount, dark.height, dark.time, dark.shadow); j.uCoreFall.value = dark.coreFall;
      if (slow.strength > 0 || dark.amount > 0) {
        j.uInvProj.value.copy(cam.projectionMatrixInverse); j.uCam.value.copy(cam.matrixWorld);
        j.uFront.value.set(slow.centre.x, slow.centre.y, slow.centre.z, slow.reach);
        const line = atmo.lines.value;
        j.uLine.value.setRGB(line.x, line.y, line.z);
      }
      draw(join, this.renderToScreen ? null : writeBuffer);
    }
  }
  return new ArenaPost();
}
