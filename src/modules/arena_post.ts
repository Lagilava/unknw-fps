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
  uniform vec4 uState, uBox;  // wetness, rain, seconds, night / slab x0, z0, width, depth
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float ns(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 3; i++) { s += a * ns(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; } return s / .875; }
  float dep(vec2 uv) { return textureLod(tDepth, uv, 0.).r; }
  vec3 viewAt(vec2 uv, float d) { vec4 p = uInvProj * vec4(vec3(uv, d) * 2. - 1., 1.); return p.xyz / p.w; }
  // A half-size pixel sits on the corner between four depth texels, so read positions at a texel's
  // own centre: otherwise depth and place disagree and flat walls get stripes.
  vec2 texel(vec2 uv) { vec2 s = vec2(textureSize(tDepth, 0)); return (floor(uv * s + .01) + .5) / s; }
  vec3 posAt(vec2 uv) { uv = texel(uv); return viewAt(uv, dep(uv)); }
  void main() {
    oRefl = vec4(0.); oOcc = vec4(1., 1e4, 0., 1.);
    vec2 here = texel(vUv);
    float d = dep(here);
    if (d >= .999999) return;
    vec3 P = viewAt(here, d);
    vec2 px = 1. / vec2(textureSize(tDepth, 0));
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
    float pool = smoothstep(.5, .66, fbm(W.xz * .13 + 3.));
    float wet = uState.x * open * (.3 + .7 * pool);
    if (slab) wet = max(wet, textureLod(tSite, s, 0.).a);
    if (wet < .05) return;
    vec3 V = normalize(W - uCam[3].xyz);
    float rough = .035 * (1. - pool * open);
    vec3 n = normalize(vec3((ns(W.xz * 5. + uState.z * .5 * uState.y) - .5) * (rough + .03 * uState.y), 1., (ns(W.zx * 5. + 9.) - .5) * (rough + .03 * uState.y)));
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
      float sd = dep(uv), sz = viewAt(uv, sd).z;
      if (sd >= .999999) at = uv;
      else if (q.z < sz && q.z > sz - step_ * 1.4 - .25) {
        float lo = t - step_, hi = t;
        for (int j = 0; j < 4; j++) {
          float m = (lo + hi) * .5; vec3 qm = Pv + Dv * m; vec4 cm = uProj * vec4(qm, 1.); vec2 um = cm.xy / cm.w * .5 + .5;
          if (qm.z < viewAt(um, dep(um)).z) hi = m; else lo = m;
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
      uSize: { value: size }, uState: atmo.state, uBox: atmo.siteBox } });
  const shafts = new THREE.ShaderMaterial({ ...base, fragmentShader: SHAFTS,
    uniforms: { tColor: tex(), tDepth: tex(), uSun: { value: new THREE.Vector3() }, uAspect: { value: 1 } } });
  const blur = new THREE.ShaderMaterial({ ...twoOut, fragmentShader: SMOOTH,
    uniforms: { tRefl: { value: half.textures[0] }, tOcc: { value: half.textures[1] }, uHalf: { value: new THREE.Vector2(4, 4) } } });
  const join = new THREE.ShaderMaterial({ ...base, fragmentShader: JOIN,
    uniforms: { tColor: tex(), tRefl: { value: smooth.textures[0] }, tOcc: { value: smooth.textures[1] }, tShaft: tex(), uGlow: { value: new THREE.Color() },
      tDepth: tex(), uInvProj: mat4(), uCam: mat4(), uFront: { value: new THREE.Vector4() }, uHeld: { value: 0 }, uLine: { value: new THREE.Color() } } });
  const sun = new THREE.Vector3(), forward = new THREE.Vector3();

  class ArenaPost extends Pass {
    quad = new FullScreenQuad(gather);
    /** Slow time, written every frame by the game (see slow_time.ts). */
    slow = { strength: 0, reach: 0, centre: new THREE.Vector3() };
    setSize(w: number, h: number) {
      size.set(w, h);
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
      if (slow.strength > 0) {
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
