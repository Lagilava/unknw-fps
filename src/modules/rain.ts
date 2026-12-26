// Rain that knows the place it falls on.
//
// Once, when the map is built, everything is drawn from straight above into a height map: the first thing a
// falling drop would meet at every spot. Everything here and in the surface shaders reads it:
//   streaks and veils   end at whatever is below them, so it stays dry under decks, awnings, trees and cars
//   splashes            land on that surface: slab, crates, car roofs, the Pack-a-Punch, not only the ground
//   run-off             falls from the edges of roofs and awnings, found in the same map, and goes on dripping
//   surfaces and bodies (RB_WET_GLSL in environment.js) darken, shine and carry running drops where it reaches
//
// Four instanced draws, no lights, all motion in the vertex shaders. WebGL only.
import type * as ThreeTypes from "three";

/** World rectangle the height map covers, and metres per texel. */
const AREA = { x0: -76, z0: -43, w: 152, d: 277 }, TEXEL = .25, TOP = 70;
const FALL = 9.4; // m/s, a heavy drop's real speed
/** Balls the drops can burst on: head, shoulders, enemies. */
const BODIES = 10;

const COMMON = /* glsl */`
  attribute vec4 seed;
  uniform vec3 uEye, uAhead, uVel, uSmear, uTint, uLamp;
  uniform float uTime, uAmount, uPixel;
  uniform highp sampler2D uTop;
  uniform vec4 uBox;
  varying vec2 vP; varying float vA; varying vec3 vC;
  float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  vec2 h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float topAt(vec2 xz) { return texture2D(uTop, (xz - uBox.xy) * uBox.zw).r; }
  // Street lamps and shop lights catch the drops near them (positions: buildLampposts in exterior_map.js).
  vec3 lit(vec3 p) {
    if (uLamp.r <= 0. || p.z < 118. || p.z > 232.) return uTint;
    vec3 d = vec3(sign(p.x) * 35.7, 6.8, clamp(floor((p.z - 130.) / 18. + .5), 0., 5.) * 18. + 130.) - p;
    return uTint + uLamp / (1.2 + dot(d, d) * .35) * smoothstep(-.6, .8, d.y);
  }`;

// Thin and short, the length the eye smears a drop in 1/28 s, and slanted by your own running.
const STREAK = /* glsl */`${COMMON}
  void main() {
    vec3 box = vec3(24., 13., 24.), vel = uVel * (.88 + .24 * seed.w);
    vec3 p = mod(seed.xyz * box + vel * uTime - uEye + box * .5, box) - box * .5 + uEye;
    vec3 smear = (vel - uSmear) * (.02 + .012 * seed.w), to = p - uEye;
    float dist = length(to), len = length(smear);
    vec3 a = smear / len, side = normalize(cross(a, to));
    float thin = .0016 + .0016 * seed.w * seed.w, wide = max(thin, dist * uPixel * .9);
    vP = position.xy; vC = lit(p);
    vA = step(fract(seed.w * 91.7), uAmount) * step(topAt(p.xz) + len * .5, p.y) * smoothstep(.8, 3.6, dist) * (1. - smoothstep(9., 12., dist))
      * min(1., thin / wide * 2.4) * (1. - .5 * smoothstep(.1, .7, to.y / dist));
    p += a * position.y * len + side * position.x * wide * 2.;
    gl_Position = vA > .002 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.);
  }`;
const STREAK_INK = `void main() { float x = 1. - abs(vP.x) * 2.; gl_FragColor = vec4(vC, x * smoothstep(.5, .1, abs(vP.y)) * vA * .5);`;

// Further off single drops are finer than a pixel: whole handfuls hang in curtains that gusts push along.
const VEIL = /* glsl */`${COMMON}
  varying float vS;
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i).x, h21(i + vec2(1., 0.)).x, f.x), mix(h21(i + vec2(0., 1.)).x, h21(i + vec2(1.)).x, f.x), f.y); }
  void main() {
    vec3 box = vec3(84., 20., 84.), vel = uVel * (.92 + .16 * seed.w);
    vec3 p = mod(seed.xyz * box + vel * uTime - uEye + box * .5, box) - box * .5 + uEye;
    vec3 to = p - uEye; float dist = length(to);
    vec3 a = normalize(vel), side = normalize(cross(a, to));
    vP = position.xy + .5; vS = seed.w * 61. + seed.x * 17.; vC = lit(p);
    float gust = smoothstep(.25, .8, n2(p.xz * .06 - uVel.xz * uTime * .035));
    vA = uAmount * (.35 + .9 * gust) * step(topAt(p.xz), p.y) * smoothstep(8., 14., dist) * (1. - smoothstep(30., 41., dist)) * (1. - .55 * smoothstep(.1, .6, to.y / dist));
    p += a * position.y * 3.4 + side * position.x * 2.1;
    gl_Position = vA > .002 ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.);
  }`;
const VEIL_INK = `varying float vS;
  float h1(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  void main() {
    float u = vP.x * 23., c = floor(u), r = h1(c + vS * 7.), v = fract(vP.y * (1.6 + r) + r * 9.);
    float a = step(.45, h1(c * 3.1 + vS)) * (1. - abs(fract(u) - .5) * 2.) * smoothstep(0., .1, v) * smoothstep(.34, .2, v);
    vec2 e = smoothstep(vec2(0.), vec2(.22), vP) * smoothstep(vec2(0.), vec2(.22), 1. - vP);
    gl_FragColor = vec4(vC, a * e.x * e.y * vA * .2);`;

// Four instances share one hit: a burst of spray and three beads thrown out of it on real arcs.
const SPLASH = /* glsl */`${COMMON}
  uniform vec4 uBodies[${BODIES}];
  uniform float uBodyCount;
  varying float vKind; varying float vSeed;
  void main() {
    int part = gl_InstanceID % 4; float id = float(gl_InstanceID / 4);
    float life = uTime * (3.6 + 1.6 * h11(id + .3)) + h11(id * 1.7) * 9., k = fract(life), n = floor(life);
    vec2 r = h21(vec2(id, n)), r2 = h21(vec2(n + 7.7, id)), r3 = h21(vec2(id + float(part) * 31.1, n + 3.3));
    float t = k / (3.6 + 1.6 * h11(id + .3)), ang = r3.x * 6.2832;
    vec3 out_ = vec3(cos(ang), 0., sin(ang)), p; bool body = uBodyCount > .5 && h11(id * 2.3) < .014 * uBodyCount; // a dozen or two drops at a time each
    if (body) {
      vec4 b = uBodies[int(min(h11(id * 5.1 + n) * uBodyCount, uBodyCount - 1.))];
      float el = r.y * .9, y = sqrt(1. - el * el);
      vec3 on = vec3(cos(r.x * 6.2832) * el, y, sin(r.x * 6.2832) * el);
      p = b.xyz + on * b.w; out_ = normalize(out_ * .7 + on);
    } else {
      float rad = sqrt(r.x) * mix(4., 15., r2.x); // more of them close by, where they can be seen
      p = uAhead + vec3(cos(r.y * 6.2832), 0., sin(r.y * 6.2832)) * rad;
      p.y = topAt(p.xz) + .012;
    }
    // Rain only reaches a body that is not under something.
    float open = body ? step(topAt(p.xz + out_.xz * .5), p.y + .5) : 1.;
    float dist = distance(p, uEye), wide;
    vC = lit(p) * 1.12; vP = position.xy * 2.; vKind = part == 0 ? 1. : 0.; vSeed = r2.x * 57. + id;
    vA = step(r2.y, uAmount) * open * (1. - smoothstep(10., 17., dist)) * smoothstep(.4, 1., dist) * step(p.y, uEye.y + 3.);
    vec4 mv;
    if (part == 0) {
      float s = (.03 + .035 * r2.x * r2.x) * (.45 + 1.1 * sqrt(k)) * (body ? .38 : 1.);
      mv = viewMatrix * vec4(p + vec3(0., s * .55, 0.), 1.);
      mv.xy += position.xy * max(vec2(s * 2., s * 1.5), dist * uPixel * 1.6);
      vA *= (1. - k) * (1. - k) * (body ? .4 : .75);
    } else {
      vec3 v = (out_ * (.3 + .7 * r3.y) + vec3(0., .5 + 1.3 * r3.x * r2.x, 0.)) * (body ? .6 : 1.);
      p += v * t - vec3(0., 4.9 * t * t, 0.);
      vec3 sp = v - vec3(0., 9.8 * t, 0.);
      mv = viewMatrix * vec4(p, 1.);
      vec2 dir = (viewMatrix * vec4(sp, 0.)).xy; float sl = length(dir); dir = sl > 1e-3 ? dir / sl : vec2(0., 1.);
      wide = max(body ? .0026 : .0036, dist * uPixel * 1.1);
      mv.xy += dir * position.y * (wide + sl * .02) + vec2(-dir.y, dir.x) * position.x * wide;
      vA *= min(1., (body ? .0032 : .005) / wide) * (1. - k * k) * step(r3.y, .75);
    }
    gl_Position = vA > .004 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;
const SPLASH_INK = `varying float vKind; varying float vSeed;
  float hh(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
  void main() {
    float d = dot(vP, vP), a = max(0., 1. - d);
    if (vKind > .5) {
      // A ragged tuft of spray: jets of unequal length from one point, over a soft base. Never the same twice.
      vec2 q = vec2(vP.x, vP.y * .5 + .5); float r = length(q * vec2(1., .9)), g = atan(q.x, q.y + .06) * 3.4 + vSeed, i = floor(g), f = fract(g);
      float reach = mix(hh(i), hh(i + 1.), f * f * (3. - 2. * f));
      a = smoothstep(.25 + .75 * reach, .1 * reach, r) * (.35 + .65 * reach) * smoothstep(0., .08, q.y);
    }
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
      p.y -= 4.9 * t * t;
      float wide = max(.006, dist * uPixel * 1.05), len = max(wide, 9.8 * t * .024);
      mv = viewMatrix * vec4(p, 1.);
      vec4 b = viewMatrix * vec4(p + vec3(0., len, 0.), 1.);
      mv = mix(mv, b, position.y + .5); mv.x += position.x * wide;
      vA *= min(1., .011 / wide) * .85;
    } else {
      float k = min(1., (t - drop) / .13), s = .05 + .07 * k;
      p.y = edge.w + .015 + s * .4;
      mv = viewMatrix * vec4(p, 1.); mv.xy += position.xy * vec2(s * 2., s * 1.4);
      vKind = 1.; vA *= (1. - k) * .6;
    }
    vC = lit(p) * 1.15;
    gl_Position = vA > .004 ? projectionMatrix * mv : vec4(2., 2., 2., 1.);
  }`;

export function createRain(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, renderer: any, atmo: any, lite: boolean) {
  const box = { x: AREA.x0, y: AREA.z0 + AREA.d, z: 1 / AREA.w, w: -1 / AREA.d };
  const W = Math.round(AREA.w / TEXEL), H = Math.round(AREA.d / TEXEL);
  const top = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
  const before = renderer.getRenderTarget(), ink = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(top); renderer.setClearColor(0, 0); renderer.clear(); // empty = all open until capture()
  renderer.setRenderTarget(before); renderer.setClearColor(ink, alpha);

  const bodies = Array.from({ length: BODIES }, () => new THREE.Vector4());
  const shared: any = {
    uEye: { value: new THREE.Vector3() }, uAhead: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(2, -FALL, 1) }, uSmear: { value: new THREE.Vector3() },
    uTint: { value: new THREE.Color() }, uLamp: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPixel: { value: .0012 },
    uTop: { value: top.texture }, uBox: { value: new THREE.Vector4(box.x, box.y, box.z, box.w) }, uBodies: { value: bodies }, uBodyCount: { value: 0 },
  };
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
  const streaks = layer("rain", lite ? 2000 : 13000, STREAK, STREAK_INK, falling, 6);
  const veils = layer("rain curtains", lite ? 260 : 1100, VEIL, VEIL_INK, falling, 6);
  const splashes = layer("splashes", lite ? 900 : 4800, SPLASH, SPLASH_INK, falling, 5);
  const drips = layer("run-off", DRIPS, DRIP, SPLASH_INK, soaked, 5);
  const edges = new THREE.InstancedBufferAttribute(new Float32Array(DRIPS * 4), 4);
  drips.geometry.setAttribute("edge", edges);
  (drips.geometry as ThreeTypes.InstancedBufferGeometry).instanceCount = 0;

  // A cached classic environment.js can predate the rain uniforms. Keep any
  // existing wrappers intact because compiled surface materials share them.
  const wet = atmo.rain ??= {};
  wet.state ??= { value: new THREE.Vector4(0, 0, 0, 0) }; // soaked, falling, seconds, unused
  wet.top ??= { value: null };
  wet.box ??= { value: new THREE.Vector4() };
  wet.top.value = top.texture; Object.assign(wet.box.value, box);
  const last = new THREE.Vector3(NaN), motion = new THREE.Vector3(), forward = new THREE.Vector3();

  return {
    parts: [streaks, veils, splashes, drips],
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
      const h = (x: number, y: number) => seen[(y * W + x) * 4];
      renderer.setRenderTarget(target);
      const found: number[][] = [];
      for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
        const here = h(x, y);
        if (here < 2 || here > 13) continue;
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
    /** Balls (x, y, z, radius) that drops burst on. */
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
      if (!drips.visible) return;
      shared.uTime.value = time; shared.uEye.value.copy(eye);
      // How fast the eye moves slants the streaks. A cut or a respawn is not movement.
      if (dt > 0) {
        motion.copy(eye).sub(last).divideScalar(dt); last.copy(eye);
        if (!(motion.length() < 14)) motion.set(0, 0, 0);
        shared.uSmear.value.lerp(motion, Math.min(1, dt * 8));
      }
      forward.set(0, 0, -1);
      if (camera) { forward.transformDirection(camera.matrixWorld); shared.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(400, renderer.domElement.height); }
      forward.y = 0; if (forward.lengthSq() > .01) forward.normalize();
      shared.uAhead.value.copy(eye).addScaledVector(forward, 6);
      const bright = 1 + flash * 5;
      shared.uTint.value.copy(tint).multiplyScalar(bright);
      const lamp = Math.max(0, night - .3) * 9; shared.uLamp.value.set(lamp, lamp * .72, lamp * .42);
      shared.uVel.value.set(1 + wind * 3.4, -FALL, .5 + wind * 2);
    },
  };
}
