// Standing water that answers to whoever goes through it.
//
// A small picture of the water round the player (10 m across, 4 cm a dot), stepped forward sixty times a second on the
// graphics chip: red is how high the water stands, green how high it stood a step ago, blue how far the film has been
// wiped off the ground. Feet, slides, falls and bullets press into it, and the waves run out, cross and die by themselves.
// The ground's shader (environment.js, `rbWakeAt`) and the reflections (arena_post.ts) both read it.
// It covers the world, not the view: when the player walks on, the picture is shifted by whole dots.
import type * as ThreeTypes from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const DOTS = 256, DOT = .04, SIZE = DOTS * DOT, STEP = 1 / 60, PRESSES = 12;

export function createWaterWake(THREE: typeof ThreeTypes, renderer: any, atmo: any) {
  const wake = atmo.wake ??= {};
  wake.map ??= { value: null }; wake.box ??= { value: new THREE.Vector4() };
  const target = () => new THREE.WebGLRenderTarget(DOTS, DOTS, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  let now = target(), next = target();
  const from = Array.from({ length: PRESSES }, () => new THREE.Vector4()), how = Array.from({ length: PRESSES }, () => new THREE.Vector3());
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uNow: { value: null }, uShift: { value: new THREE.Vector2() }, uCorner: { value: new THREE.Vector2() }, uRefill: { value: 0 }, uFrom: { value: from }, uHow: { value: how }, uCount: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D uNow; uniform vec2 uShift, uCorner; uniform float uRefill;
      uniform vec4 uFrom[${PRESSES}]; uniform vec3 uHow[${PRESSES}]; uniform int uCount; // from x, z to x, z; radius, push, wipe
      vec4 at(vec2 o) { vec2 u = vUv + uShift + o / ${DOTS}.; return any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.))) ? vec4(0.) : textureLod(uNow, u, 0.); }
      void main() {
        vec4 c = at(vec2(0.));
        float l = at(vec2(-1., 0.)).r, r = at(vec2(1., 0.)).r, d = at(vec2(0., -1.)).r, u = at(vec2(0., 1.)).r;
        float h = c.r + (c.r - c.g) * .975 + (l + r + d + u - 4. * c.r) * .13;
        h *= .994; float wipe = max(0., c.b - uRefill);
        vec2 p = uCorner + vUv * ${SIZE.toFixed(2)};
        for (int i = 0; i < ${PRESSES}; i++) {
          if (i >= uCount) break;
          vec2 a = p - uFrom[i].xy, b = uFrom[i].zw - uFrom[i].xy; float q = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-5), 0., 1.)) / uHow[i].x;
          h -= uHow[i].y * (1. - q * q) * exp(-q * q); // pressed down in the middle and up round it: no water is made
          wipe = max(wipe, uHow[i].z * (1. - smoothstep(.55, 1., q)));
        }
        vec2 e = smoothstep(vec2(0.), vec2(.05), vUv) * smoothstep(vec2(0.), vec2(.05), 1. - vUv);
        gl_FragColor = vec4(clamp(h, -.08, .08) * e.x * e.y, c.r * e.x * e.y, wipe, 1.);
      }`,
  });
  const quad = new FullScreenQuad(material), waiting: number[][] = [];
  const spot = { x: 1e6, z: 1e6 }; let owed = 0, calm = 1e3, clean = true;
  wake.map.value = now.texture;

  return {
    /** Something from (ax, az) to (bx, bz) goes through the water: how wide, how hard it presses (metres), and how much of the film it takes along. */
    press(ax: number, az: number, bx: number, bz: number, radius: number, push: number, wipe = 0) {
      if (waiting.length < 40) waiting.push([ax, az, bx, bz, radius, push, wipe]);
    },
    update(dt: number, x: number, z: number, rain: number) {
      calm = waiting.length ? 0 : calm + dt;
      // Nothing has moved for a while: the picture is flat, so nobody has to look at it.
      const on = calm < 7;
      if (!on) { waiting.length = 0; wake.box.value.w = 0; owed = 0; clean = true; return; }
      owed = Math.min(owed + dt, STEP * 3);
      const before = renderer.getRenderTarget(), u = material.uniforms;
      if (clean) {
        const ink = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
        renderer.setClearColor(0, 0); for (const t of [now, next]) { renderer.setRenderTarget(t); renderer.clear(); } renderer.setClearColor(ink, alpha);
        spot.x = spot.z = 1e6; clean = false;
      }
      while (owed >= STEP) {
        owed -= STEP;
        const cx = Math.round(x / DOT) * DOT - SIZE / 2, cz = Math.round(z / DOT) * DOT - SIZE / 2;
        u.uShift.value.set(spot.x > 1e5 ? 0 : (cx - spot.x) / SIZE, spot.x > 1e5 ? 0 : (cz - spot.z) / SIZE); spot.x = cx; spot.z = cz;
        u.uCorner.value.set(cx, cz); u.uRefill.value = STEP * (.12 + .4 * rain); u.uNow.value = now.texture;
        const list = waiting.splice(0, PRESSES); u.uCount.value = list.length;
        list.forEach((w, i) => { from[i].set(w[0], w[1], w[2], w[3]); how[i].set(w[4], w[5], w[6]); });
        renderer.setRenderTarget(next); quad.material = material; quad.render(renderer);
        [now, next] = [next, now];
      }
      renderer.setRenderTarget(before);
      wake.map.value = now.texture; Object.assign(wake.box.value, { x: spot.x, y: spot.z, z: 1 / SIZE, w: spot.x > 1e5 ? 0 : 1 }); // a plain object or a vector, by who made it
    },
    /** So its program is linked while the game loads. */
    warm() { this.press(0, 0, 0, 0, .1, 0); this.update(STEP, 0, 0, 1); clean = true; calm = 1e3; wake.box.value.w = 0; },
  };
}
