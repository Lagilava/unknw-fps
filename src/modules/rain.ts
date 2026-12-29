// Rain that knows the place it falls on.
//
// Once, when the map is built, everything is drawn from straight above into a height map: the first thing a
// falling drop would meet at every spot. Everything here and in the surface shaders reads it:
//   drops and sheets    end at whatever is below them, so it stays dry under decks, awnings, trees and cars
//   splashes            land on that surface: slab, crates, car roofs, the Pack-a-Punch, not only the ground
//   run-off             falls from the edges of roofs and awnings, found in the same map, and goes on dripping
//   bodies              keep the rain off whatever is behind them; what bursts on them and runs off them comes from
//                       wet_bodies.ts, one real drop at a time, through `drop`
//   surfaces and bodies (RB_WET_GLSL in environment.js) darken, shine and carry running drops where it reaches
//
// Every drop belongs to the WORLD, never to the view: the camera only picks which part of the endless rain is drawn.
// So nothing here may be placed, turned or slanted by where the camera looks or how it moves. It was once (splashes
// laid out ahead of the view, streaks tilted by the camera's swing, sheets facing it) and it read as a screen overlay.
//
// Five instanced draws, no lights, all motion in the vertex shaders. WebGL only.
import type * as ThreeTypes from "three";

/** World rectangle the height map covers, and metres per texel. */
const AREA = { x0: -76, z0: -43, w: 152, d: 277 }, TEXEL = .25, TOP = 70;
const FALL = 9.4; // m/s, a heavy drop's real speed
/** Balls that keep the rain off what is under them: head, chest and hips, enemies. */
const BODIES = 10;
/** Drops thrown by bodies, feet and slides that can be in the air at once. */
const THROWN = 3600;

const FLOODS = 11; // SITE_FLOODS in environment.js

/** What the lamps throw on a drop or a speck: the site's floodlights (SITE_FLOODS in environment.js), then the street lamps
 *  (buildLampposts in exterior_map.js). Needs `uLamp`; the uniforms are `createRain(...).lamps`. */
export const LAMP_GLSL = /* glsl */`
  #ifndef FLOODS
  #define FLOODS ${FLOODS}
  #endif
  uniform vec4 uFloodAt[FLOODS]; uniform vec3 uFloodWay[FLOODS];
  vec3 lampLight(vec3 p) {
    if (uLamp.r <= 0. || p.z > 232.) return vec3(0.);
    if (p.z < 118.) {
      float glow = 0.;
      for (int i = 0; i < FLOODS; i++) {
        vec3 d = p - uFloodAt[i].xyz; float far = length(d);
        glow += uFloodAt[i].w * smoothstep(.62, .93, dot(d, uFloodWay[i]) / far) / (6. + far * far * .11);
      }
      return uLamp * glow;
    }
    vec3 d = vec3(sign(p.x) * 35.7, 6.8, clamp(floor((p.z - 130.) / 18. + .5), 0., 5.) * 18. + 130.) - p;
    return uLamp / (1.2 + dot(d, d) * .35) * smoothstep(-.6, .8, d.y);
  }`;

const COMMON = /* glsl */`
  attribute vec4 seed;
  uniform vec3 uEye, uVel, uDrift, uTint, uLamp; // uDrift: how far the air has carried and dropped the rain so far
  uniform float uTime, uAmount, uPixel, uFaint;
  uniform highp sampler2D uTop;
  uniform vec4 uBox;
  varying vec2 vP; varying float vA; varying vec3 vC;
  float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  vec2 h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float topAt(vec2 xz) { return texture2D(uTop, (xz - uBox.xy) * uBox.zw).r; }
  uniform vec4 uBodies[${BODIES}]; uniform float uBodyCount;
  // Drops outside the picture are not worked out. A generous margin: what is drawn is the same.
  bool unseen(vec3 p) { vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.); return c.w < -.6 || max(abs(c.x), abs(c.y)) > c.w * 1.05 + 1.5; }
  // 0 where a body took the drop on its way down: rain must not come out again at someone's knees.
  float missed(vec3 p) {
    vec3 up = -uVel / length(uVel); float m = 1.;
    for (int i = 0; i < ${BODIES}; i++) {
      if (float(i) >= uBodyCount) break;
      vec3 d = uBodies[i].xyz - p; float along = dot(d, up); vec3 off = d - up * along;
      if (along > 0. && along < 2.6 && dot(off, off) < uBodies[i].w * uBodies[i].w) m = 0.;
    }
    return m;
  }
${LAMP_GLSL}
  // Rain is only as bright as what shines through it: the sky, or a lamp when a drop crosses its light.
  vec3 lit(vec3 p) { return uTint + lampLight(p); }`;

// One drop, smeared over the 1/60 s a frame lasts, so in the next frame it starts where it ended: longer strokes are
// seen two or three times over and hang there like scratches. All of them fall the same way; only the wind slants them.
// A drop is a wide-angle lens: seen against the sky it is bright, seen from above it holds the dark ground and is
// nearly gone. Each one is faint and there are a great many. Close to the eye they are out of focus.
const STREAK = /* glsl */`${COMMON}
  void main() {
    float heavy = pow(fract(seed.w * 37.3), 5.);
    vec3 box = vec3(22., 10., 22.), own = vec3(.95 + .1 * seed.y, .8 + .22 * heavy + .1 * seed.w, .95 + .1 * seed.y), mid = uEye + vec3(0., 2.2, 0.);
    vec3 p = mod(seed.xyz * box + uDrift * own - mid + box * .5, box) - box * .5 + mid;
    if (unseen(p) || distance(p, uEye) > 10.8) { gl_Position = vec4(2., 2., 2., 1.); vP = vec2(0.); vA = 0.; vC = vec3(0.); return; } // most of the 64000, before any reading
    vec3 smear = uVel * own * (.017 + .006 * fract(seed.w * 7.9)), to = p - uEye;
    float dist = length(to), len = length(smear);
    vec3 a = smear / len, side = normalize(cross(a, to));
    float thin = .0011 + .0017 * heavy, blur = .0034 * smoothstep(2.8, .9, dist), wide = max(length(vec2(thin, blur)), dist * uPixel);
    vP = position.xy;
    vA = step(fract(seed.w * 91.7), uAmount) * step(topAt(p.xz) + len * .5, p.y) * smoothstep(.9, 1.7, dist) * (1. - smoothstep(7.5, 10.8, dist))
      * (1. - smoothstep(5., 7.2, to.y)) * (.09 + .22 * heavy) * min(1., thin / wide * 3.4) * mix(.22, 1., smoothstep(-.5, .06, to.y / dist));
    if (vA > .002) vA *= missed(p);
    vC = vA > .002 ? lit(p) : uTint;
    vA *= mix(uFaint, 1., clamp((vC.r - uTint.r) * 2.5, 0., 1.)); // at night rain is only there where a lamp finds it
    p += a * position.y * len + side * position.x * wide * 2.4;
    gl_Position = vA > .002 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.);
  }`;
const STREAK_INK = `void main() { float x = 1. - abs(vP.x) * 2., y = 1. - abs(vP.y) * 2.; gl_FragColor = vec4(vC, x * x * (3. - 2. * x) * smoothstep(0., .55, y) * vA);`;

// Further off no single drop can be seen. What shows is sheets: fine falling lines, thick where a gust drives
// the rain together and nearly gone between gusts. Lines finer than a pixel melt into an even haze.
const VEIL = /* glsl */`${COMMON}
  varying float vS;
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i).x, h21(i + vec2(1., 0.)).x, f.x), mix(h21(i + vec2(0., 1.)).x, h21(i + vec2(1.)).x, f.x), f.y); }
  void main() {
    vec3 box = vec3(84., 22., 84.), own = vec3(.95 + .1 * seed.y, .94 + .12 * seed.w, .95 + .1 * seed.y);
    vec3 p = mod(seed.xyz * box + uDrift * own - uEye + box * .5, box) - box * .5 + uEye;
    vec3 to = p - uEye; float dist = length(to);
    // Each sheet hangs at its own angle and keeps it as you walk round it; one seen edge on is not drawn.
    float turn = seed.w * 311.; vec3 a = normalize(uVel * own), face = vec3(cos(turn), 0., sin(turn)), side = normalize(cross(a, face));
    vP = position.xy + .5; vS = seed.w * 61. + seed.x * 17.;
    float gust = smoothstep(.3, .75, n2(p.xz * .07 - uDrift.xz * .05) * .7 + .3 * n2(p.xz * .23 - uDrift.xz * .12));
    vA = uAmount * (.22 + 1.1 * gust) * step(topAt(p.xz), p.y) * smoothstep(10., 21., dist) * (1. - smoothstep(30., 41., dist)) * smoothstep(.15, .6, abs(dot(face, to)) / dist)
      * (1. - smoothstep(.2, .45, abs(to.y) / dist)); // from below a sheet is a feather hanging in the sky: only the drops show there
    vC = vA > .002 ? lit(p) : uTint; vA *= .4 + .35 * uFaint;
    p += a * position.y * 5. + side * position.x * 3.;
    gl_Position = vA > .002 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.);
  }`;
const VEIL_INK = `varying float vS; uniform float uTime;
  float h1(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  // One set of lines: columns across, each with its own length, start and strength. The mean is .17.
  float lines(float u, float v, float k) {
    float c = floor(u), r = h1(c + k), r2 = h1(c * 1.7 + k + 3.1), y = fract(v * (.8 + .7 * r) + r2 * 9.), x = 1. - abs(fract(u) - .5) * 2.;
    return mix(.17, x * x * smoothstep(0., .3, y) * smoothstep(.9, .5, y) * r2 * r2 * 2.6, smoothstep(1.1, .45, fwidth(u)));
  }
  void main() {
    float a = lines(vP.x * 210., vP.y * 13., vS) + lines(vP.x * 149. + 7., vP.y * 9. + uTime * .5, vS + 19.);
    vec2 e = smoothstep(vec2(0.), vec2(.5, .45), vP) * smoothstep(vec2(0.), vec2(.5, .45), 1. - vP); // no edge anywhere, or it shows as a patch
    gl_FragColor = vec4(vC, a * e.x * e.y * vA * .24);`;

// Where drops land. Drawn after footage of real downpours: this, not the drops in the air, is what heavy rain looks like.
// The whole ground is alive with small pale marks out to where the haze takes it: most are flat flecks, the light on a
// ring as it opens, and between them stand crowns a few centimetres high. Each is over within a tenth of a second.
const SPLASH = /* glsl */`${COMMON}
  varying float vKind; varying float vSeed;
  void main() {
    float id = float(gl_InstanceID), pace = 5.5 + 3. * h11(id + .3), life = uTime * pace + h11(id * 1.7) * 9., k = fract(life), n = floor(life);
    vec2 r = h21(vec2(id, n)), r2 = h21(vec2(n + 7.7, id)); float kind = h11(id * 5.3), share = h11(id * 3.9), big = .45 + .85 * r2.x * r2.x * r2.x;
    // A fixed spot on the ground for the whole splash. Three patches, thinner the wider: far ones close up by themselves.
    float size = share < .32 ? 11. : share < .64 ? 24. : 50.;
    vec2 off = mod(r * size - uEye.xz + size * .5, size) - size * .5; vec3 p;
    p.xz = uEye.xz + off; float edge = 1. - smoothstep(.72, 1., max(abs(off.x), abs(off.y)) / size * 2.);
    p.y = topAt(p.xz) + .006;
    vec3 to = p - uEye; float dist = length(to), t = min(1., k * 1.6), px = dist * uPixel;
    vP = position.xy * 2.; vSeed = r2.x * 57. + id; vKind = kind < .3 ? 1. : 0.;
    vA = step(r2.y, uAmount) * edge * smoothstep(.5, 1.2, dist) * step(p.y, uEye.y + 3.) * step(k, .625);
    if (vA > .004 && unseen(p)) vA = 0.;
    if (vA > .004 && dist < 14.) vA *= missed(p);
    vC = vA > .004 ? lit(p) : uTint; vA *= .75 + .25 * uFaint;
    vec4 mv; vec2 s;
    if (vKind > .5) {
      s = vec2(.03 + .034 * sqrt(t), .02 + .05 * sin(min(t * 2.2, 2.2))) * big;
      mv = viewMatrix * vec4(p + vec3(0., s.y * .5, 0.), 1.);
      vA *= (1. - t * t) * (.4 + .34 * h11(id + n * .37)) * mix(.55, 1., smoothstep(1.5, 5., dist));
    } else {
      s = vec2(.014 + .04 * t) * big; s.y *= max(.12, abs(to.y) / dist) * .5; mv = viewMatrix * vec4(p, 1.);
      vA *= (1. - t) * .6;
    }
    vec2 seen = max(s, px * vec2(1.5, 1.2)); vA *= sqrt(min(1., s.x * s.y / (seen.x * seen.y)));
    mv.xyz *= .988; // paving is drawn a hair nearer than it lies (layerSurface) and used to cover every splash on it
    mv.xy += position.xy * seen;
    gl_Position = vA > .004 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;
const SPLASH_INK = `varying float vKind; varying float vSeed;
  float hh(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  // Water thrown up, from the side: a low soft foot, one to three wisps leaning any way, and loose drops over them. Never
  // the same twice and never a neat crown: that read as a stamp.
  float spray(vec2 q, float s) {
    float a = exp(-(q.x * q.x * 7. + q.y * q.y * 22.)) * .7;
    for (int i = 0; i < 3; i++) {
      float f = float(i), u = hh(s + f * 5.7), v = hh(s + f * 9.1), lean = (u - .5) * 1.7, tall = .2 + .55 * v, w = .13 + .1 * hh(s + f * 3.3);
      float x = (q.x - lean * (.12 + q.y * q.y * .8 + q.y * .35)) / w; a += exp(-x * x) * smoothstep(tall, tall * .1, q.y) * .55 * step(.35, hh(s + f * 11.7));
      vec2 o = (q - vec2(lean * .7, .35 + .5 * hh(s + f * 13.1))) * vec2(10., 8.); a += exp(-dot(o, o)) * .6 * v;
    }
    return min(a, 1.) * smoothstep(1., .7, abs(q.x)) * smoothstep(0., .1, q.y) * smoothstep(1., .85, q.y);
  }
  void main() {
    float d = dot(vP, vP), a = max(0., 1. - d);
    if (vKind > .5) a = spray(vec2(vP.x, vP.y * .5 + .5), vSeed);
    gl_FragColor = vec4(vC, a * vA);`;

// Water off the edges of roofs, decks and awnings: hangs, lets go, falls and bursts.
const DRIP = /* glsl */`${COMMON}
  attribute vec4 edge; // x, z, edge height, ground height
  varying float vKind; varying float vSeed;
  void main() {
    float fall = edge.z - edge.w, drop = sqrt(fall / 4.9), pace = drop + .12 + (.25 + 2.6 * seed.x * seed.x) / max(uAmount, .08);
    float cyc = uTime / pace + seed.y, t = fract(cyc) * pace, n = floor(cyc);
    vec2 j = (h21(vec2(n, seed.z * 97.)) - .5) * .5;
    vec3 p = vec3(edge.x + j.x, edge.z - .05, edge.y + j.y);
    float dist = distance(p, uEye);
    vP = position.xy * 2.; vKind = 0.; vSeed = n + seed.x * 40.;
    vA = step(seed.w, .25 + uAmount) * (1. - smoothstep(24., 34., dist));
    vec4 mv;
    if (t < drop) {
      p.y -= 4.9 * t * t; p.xz += uVel.xz * t * t * .22;
      float wide = max(.0036, dist * uPixel), len = max(wide, 9.8 * t * .016);
      mv = viewMatrix * vec4(p, 1.);
      vec4 b = viewMatrix * vec4(p + vec3(0., len, 0.), 1.);
      mv = mix(mv, b, position.y + .5); mv.x += position.x * wide;
      vA *= min(1., .006 / wide) * .6;
    } else {
      float k = min(1., (t - drop) / .13), s = .016 + .03 * k;
      p.y = edge.w + .015 + s * .4;
      mv = viewMatrix * vec4(p, 1.); mv.xyz *= .988; mv.xy += position.xy * vec2(s * 2., s * 1.4);
      vKind = 1.; vA *= (1. - k) * .6;
    }
    vC = lit(p) * 1.15;
    gl_Position = vA > .004 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;

// What bodies, feet and slides throw (wet_bodies.ts). Each drop is told once where it starts, how fast and for how long;
// the rest is a real throw. A bead is clear water smeared along its way, a tuft a ragged sheet of spray that stands
// on the surface it left, mist the finest of it.
const THROW = /* glsl */`${COMMON}
  uniform vec3 uPace; // the player's own speed: the eye follows them, so a drop that flies along with them is not smeared
  attribute vec4 from, go, what; // place, time of birth; speed, size; life, kind, floor, a number of its own
  varying float vKind; varying float vSeed;
  void main() {
    float t = uTime - from.w, k = t / what.x, dist, wide;
    vP = position.xy * 2.; vSeed = what.w; vA = step(0., t) * step(k, 1.);
    vec3 p = from.xyz, v = go.xyz; vec4 mv = vec4(0.);
    if (what.y < .5) {
      float slow = exp(-1.1 * t); p += v * (1. - slow) / 1.1 - vec3(0., 4.6 * t * t, 0.); v = v * slow - vec3(0., 9.2 * t, 0.);
      dist = distance(p, uEye); vKind = 0.; vA *= step(what.z, p.y) * (1. - k * k * k);
      mv = viewMatrix * vec4(p, 1.); vec2 dir = (viewMatrix * vec4(v - uPace, 0.)).xy; float sl = length(dir); dir = sl > 1e-3 ? dir / sl : vec2(0., 1.);
      wide = max(go.w, dist * uPixel);
      mv.xy += dir * position.y * (wide * 1.2 + min(sl, 5.) * .009) + vec2(-dir.y, dir.x) * position.x * wide * 1.25;
      vA *= min(1., go.w * 1.8 / wide) * .75;
    } else {
      bool mist = what.y > 1.5; float s = go.w * (.4 + .95 * sqrt(clamp(k, 0., 1.)));
      p += v * t - vec3(0., (mist ? .3 : 3.) * t * t, 0.); dist = distance(p, uEye); vKind = mist ? 2. : 1.;
      // A tuft stands along the way it is thrown, so spray leaves a shoulder sideways and a hat upwards.
      vec2 up = (viewMatrix * vec4(normalize(v + vec3(0., mist ? 1. : .35 * length(v) + .02, 0.)), 0.)).xy; up = normalize(up + vec2(0., 1e-3));
      mv = viewMatrix * vec4(p, 1.); wide = max(s, dist * uPixel * 2.);
      mv.xy += up * (position.y + (mist ? 0. : .4)) * wide * (mist ? 2. : 1.7) + vec2(-up.y, up.x) * position.x * wide * 2.;
      vA *= mist ? (go.w < .03 ? .3 : .13) * (1. - k) * min(1., k * 6.) : .6 * (1. - k) * (1. - k * .5) * min(1., s / (dist * uPixel * 2.));
    }
    vA *= smoothstep(.25, .6, dist) * (1. - smoothstep(16., 24., dist));
    vC = vA > .003 ? lit(p) : uTint;
    gl_Position = vA > .003 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;
const THROW_INK = SPLASH_INK.replace("if (vKind > .5) {", "if (vKind > 1.5) a *= a; else if (vKind > .5) {");

export function createRain(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, renderer: any, atmo: any, lite: boolean) {
  const box = { x: AREA.x0, y: AREA.z0 + AREA.d, z: 1 / AREA.w, w: -1 / AREA.d };
  const W = Math.round(AREA.w / TEXEL), H = Math.round(AREA.d / TEXEL);
  const top = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const before = renderer.getRenderTarget(), ink = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(top); renderer.setClearColor(0, 0); renderer.clear(); // empty = all open until capture()
  renderer.setRenderTarget(before); renderer.setClearColor(ink, alpha);

  const bodies = Array.from({ length: BODIES }, () => new THREE.Vector4());
  const floods: any[] = (window as any).RoomBreachEnvironment?.SITE_FLOODS || [];
  const floodAt = Array.from({ length: FLOODS }, (_, i) => floods[i] ? new THREE.Vector4(...floods[i].at, floods[i].power / 30) : new THREE.Vector4(0, -999, 0, 0));
  const floodWay = Array.from({ length: FLOODS }, (_, i) => floods[i] ? new THREE.Vector3(...floods[i].to).sub(floodAt[i] as any).normalize() : new THREE.Vector3(0, -1, 0));
  const shared: any = {
    uFloodAt: { value: floodAt }, uFloodWay: { value: floodWay },
    uEye: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(2, -FALL, 1) }, uDrift: { value: new THREE.Vector3() },
    uTint: { value: new THREE.Color() }, uLamp: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPixel: { value: .0012 }, uFaint: { value: 1 },
    uTop: { value: top.texture }, uBox: { value: new THREE.Vector4(box.x, box.y, box.z, box.w) }, uBodies: { value: bodies }, uBodyCount: { value: 0 }, uPace: { value: new THREE.Vector3() },
  };
  // Everything else that asks what is under cover (lamp_light.ts).
  atmo.roofs = { map: shared.uTop, box: shared.uBox };
  const seeds = (count: number) => {
    const a = new Float32Array(count * 4); let s = 7919;
    for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; }
    return new THREE.InstancedBufferAttribute(a, 4);
  };
  const layer = (name: string, count: number, vertexShader: string, body: string, amount: any, order: number) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("seed", seeds(count)); g.instanceCount = count;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...shared, uAmount: amount }, vertexShader, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      fragmentShader: `varying vec2 vP; varying float vA; varying vec3 vC; ${body}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    mesh.name = `Weather / ${name}`; mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false; mesh.userData.noInstancing = true;
    scene.add(mesh);
    return mesh;
  };
  const falling = { value: 0 }, soaked = { value: 0 };
  const DRIPS = lite ? 500 : 2600;
  const streaks = layer("rain", lite ? 4200 : 64000, STREAK, STREAK_INK, falling, 6);
  const veils = layer("rain curtains", lite ? 220 : 1000, VEIL, VEIL_INK, falling, 6);
  const splashes = layer("splashes", lite ? 2200 : 26000, SPLASH, SPLASH_INK, falling, 5);
  const drips = layer("run-off", DRIPS, DRIP, SPLASH_INK, soaked, 5);
  const edges = new THREE.InstancedBufferAttribute(new Float32Array(DRIPS * 4), 4);
  drips.geometry.setAttribute("edge", edges);
  (drips.geometry as ThreeTypes.InstancedBufferGeometry).instanceCount = 0;

  const thrown = lite ? 900 : THROWN;
  const throws = layer("thrown water", thrown, THROW, THROW_INK, soaked, 6);
  const [from, go, what] = ["from", "go", "what"].map((name) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(thrown * 4), 4); a.setUsage(THREE.DynamicDrawUsage);
    throws.geometry.setAttribute(name, a); return a;
  });
  for (let i = 0; i < thrown; i++) from.array[i * 4 + 3] = -1e4;
  let turn = 0, fresh = 0, lastThrow = -1e4;
  const heights = new Float32Array(W * H); // the same map for the game's own questions

  // A cached classic environment.js can predate the rain uniforms. Keep any
  // existing wrappers intact because compiled surface materials share them.
  const wet = atmo.rain ??= {};
  wet.state ??= { value: new THREE.Vector4(0, 0, 0, 0) }; // soaked, falling, seconds, unused
  wet.top ??= { value: null };
  wet.box ??= { value: new THREE.Vector4() };
  wet.top.value = top.texture; Object.assign(wet.box.value, box);

  return {
    parts: [streaks, veils, splashes, drips, throws],
    /** For LAMP_GLSL in another shader. */
    lamps: { uLamp: shared.uLamp, uFloodAt: shared.uFloodAt, uFloodWay: shared.uFloodWay },
    /** One thrown drop: where, how fast, metres across, seconds, 0 bead / 1 tuft / 2 mist, and the floor it ends on. */
    drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: number, floor: number) {
      const i = turn * 4, time = shared.uTime.value;
      (from.array as any).set([x, y, z, time], i); (go.array as any).set([vx, vy, vz, size], i); (what.array as any).set([life, kind, floor, Math.random() * 57], i);
      turn = (turn + 1) % thrown; fresh++; lastThrow = time;
    },
    /** Height of the first thing below the sky; 0 over open ground. */
    topAt(x: number, z: number) {
      const px = Math.floor((x - AREA.x0) / TEXEL), py = Math.floor((AREA.z0 + AREA.d - z) / TEXEL);
      return px < 0 || py < 0 || px >= W || py >= H ? 0 : heights[py * W + px];
    },
    /** The player's speed. */
    pace(x: number, z: number) { shared.uPace.value.set(x, 0, z); },
    lean: shared.uVel.value as ThreeTypes.Vector3,
    /** Send this frame's drops to the graphics chip: only the ones that are new. */
    flush() {
      throws.visible = shared.uTime.value - lastThrow < 1;
      if (!fresh) return;
      const count = Math.min(fresh, thrown), start = (turn - count + thrown) % thrown; fresh = 0;
      for (const a of [from, go, what]) {
        // three forgets the ranges once they are sent. Frames that were not drawn pile up: then send it all.
        if (a.updateRanges.length > 12) { a.clearUpdateRanges(); a.addUpdateRange(0, thrown * 4); a.needsUpdate = true; continue; }
        a.addUpdateRange(start * 4, Math.min(count, thrown - start) * 4);
        if (start + count > thrown) a.addUpdateRange(0, (start + count - thrown) * 4);
        a.needsUpdate = true;
      }
    },
    /** Photograph the finished map from above. Call when everything that stands still is in the scene. */
    capture() {
      const LAYER = 30, chosen: any[] = [], cam = new THREE.OrthographicCamera(-AREA.w / 2, AREA.w / 2, AREA.d / 2, -AREA.d / 2, 1, TOP + 6);
      cam.position.set(AREA.x0 + AREA.w / 2, TOP, AREA.z0 + AREA.d / 2); cam.up.set(0, 0, -1);
      cam.lookAt(cam.position.x, 0, cam.position.z); cam.updateMatrixWorld(); cam.layers.set(LAYER);
      const walk = (o: any) => {
        // Bodies move, and glows, nets and sky are nothing a drop could land on.
        if (!o.visible || o.userData.rbActor || o.isSkinnedMesh) return;
        const m = o.material;
        if (o.isMesh && m && !Array.isArray(m) && !m.isShaderMaterial && !m.transparent && m.depthWrite && m.side !== THREE.BackSide) { chosen.push(o); o.layers.enable(LAYER); }
        for (const c of o.children) walk(c);
      };
      scene.updateMatrixWorld(); walk(scene);
      const material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: false,
        vertexShader: `varying float vY; void main() { vec4 p = vec4(position, 1.);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          p = modelMatrix * p; vY = p.y; gl_Position = projectionMatrix * viewMatrix * p; }`,
        fragmentShader: "varying float vY; void main() { gl_FragColor = vec4(max(vY, 0.), 0., 0., 1.); }" });
      const target = renderer.getRenderTarget(), background = scene.background, override = scene.overrideMaterial, auto = renderer.autoClear;
      renderer.getClearColor(ink); const a = renderer.getClearAlpha();
      scene.background = null; scene.overrideMaterial = material; renderer.autoClear = true;
      renderer.setClearColor(0, 0); renderer.setRenderTarget(top);
      try { renderer.render(scene, cam); } finally {
        for (const o of chosen) o.layers.disable(LAYER);
        scene.background = background; scene.overrideMaterial = override; renderer.autoClear = auto; renderer.setClearColor(ink, a);
      }
      // Edges that water runs off: solid behind, a clear drop in front, low enough to be seen.
      const seen = new Float32Array(W * H * 4), gl = renderer.getContext();
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, seen); // the one pair every chip allows for float targets
      for (let i = 0; i < heights.length; i++) heights[i] = seen[i * 4];
      const h = (x: number, y: number) => seen[(y * W + x) * 4];
      renderer.setRenderTarget(target);
      const found: number[][] = [];
      for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
        const here = h(x, y);
        if (here < 2 || here > 7) continue; // from a crane it is only rain again by the time it lands
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const under = h(x + dx * 2, y + dy * 2);
          if (here - under < 1.4 || Math.abs(h(x + dx, y + dy) - under) > .5 || Math.abs(h(x - dx * 3, y - dy * 3) - here) > .5) continue;
          found.push([AREA.x0 + (x + .5 + dx * .9) * TEXEL, AREA.z0 + AREA.d - (y + .5 + dy * .9) * TEXEL, here, under]);
          break;
        }
      }
      let s = 4241; const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const count = Math.min(DRIPS, found.length);
      for (let i = 0; i < count; i++) {
        const j = i + Math.floor(next() * (found.length - i)); [found[i], found[j]] = [found[j], found[i]];
        edges.array.set(found[i], i * 4);
      }
      edges.needsUpdate = true; (drips.geometry as ThreeTypes.InstancedBufferGeometry).instanceCount = count;
      material.dispose();
      return { surfaces: chosen.length, edges: found.length, drips: count };
    },
    /** Balls (x, y, z, radius) that keep the rain off what is below them. */
    setBodies(list: ArrayLike<number>, count: number) {
      const n = shared.uBodyCount.value = Math.min(BODIES, count);
      for (let i = 0; i < n; i++) bodies[i].fromArray(list as any, i * 4);
    },
    /** Skip the soaking: menu, first wave, tests. */
    settle(rain: number) { wet.state.value.x = rain > .05 ? 1 : 0; },
    update(dt: number, time: number, eye: ThreeTypes.Vector3, camera: any, rain: number, wind: number, tint: ThreeTypes.Color, night: number, flash: number) {
      const w = wet.state.value, soak = rain > .05 ? 1 : 0;
      w.x += (soak - w.x) * Math.min(1, dt / (soak > w.x ? 6 : 40)); // soaked in seconds, dry in minutes
      if (w.x < .004 && !soak) w.x = 0;
      w.y = rain; w.z = time;
      falling.value = rain; soaked.value = w.x * (.3 + .7 * rain);
      streaks.visible = veils.visible = splashes.visible = rain > .01;
      drips.visible = w.x > .02;
      shared.uTime.value = time; shared.uEye.value.copy(eye); // feet throw water out of puddles in dry weather too
      // Added up step by step: speed times the clock would throw every drop sideways whenever the wind changed.
      shared.uVel.value.set(1 + wind * 3.4, -FALL, .5 + wind * 2);
      if (drips.visible) shared.uDrift.value.addScaledVector(shared.uVel.value, dt); else shared.uDrift.value.set(0, 0, 0);
      if (camera) shared.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(400, Math.min(1440, renderer.domElement.height)); // at 4K a drop one pixel wide would be gone
      shared.uFaint.value = Math.min(1, 1 - .6 * night + flash); // lightning shows all of it
      const bright = 1 + flash * 5;
      shared.uTint.value.copy(tint).multiplyScalar(bright);
      const lamp = Math.max(0, night - .3) * 9; shared.uLamp.value.set(lamp, lamp * .72, lamp * .42);
    },
  };
}
