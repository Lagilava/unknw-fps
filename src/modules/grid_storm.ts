// The main switch is thrown and the whole grid goes through the arena (map_objects.ts says when that may happen): current runs
// from the generators to the crane, lightning strikes it, and from there it goes through everybody on the map. `linkBodies` is who
// it reaches from whom and when; `createBolts` draws it all in one draw call, no lights. The game carries it out (updateStorm).
import type * as ThreeTypes from "three";

/** Seconds since the switch. grid_storm in build-things.py is composed to these. */
export const STORM = { run: .3, strike: 1.5, web: 1.95, linked: 3.05, hush: 4.1, end: 4.5, ended: 5.05, home: 5.55, seconds: 5.9 };
/** A bolt from body to body goes no further than this; whoever stands alone gets one from the crane's top. */
const HOP = 15;

export interface Link { /** Another body in the list, or -1: from the crane. */ from: number; /** When the current reaches it. */ at: number; /** When it dies. */ end: number }
/** Every body is reached, from its nearest neighbour that already is. Crowds become chains, loners get a bolt of their own. */
export function linkBodies(bodies: Array<{ x: number; z: number }>, crane: { x: number; z: number }, plan: { web: number; linked: number; end: number; ended: number } = STORM): Link[] {
  const out: Link[] = new Array(bodies.length), left = new Set(bodies.keys()), order: number[] = [];
  const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  while (left.size) {
    let to = -1, from = -1, best = Infinity;
    for (const i of left) for (const j of order) { const d = far(bodies[i], bodies[j]); if (d < HOP && d < best) { best = d; to = i; from = j; } }
    if (to < 0) for (const i of left) { const d = far(bodies[i], crane); if (d < best) { best = d; to = i; } }
    left.delete(to); order.push(to); out[to] = { from, at: 0, end: 0 };
  }
  const n = Math.max(1, order.length - 1);
  // Few of them go one by one; many overlap, so it never takes longer.
  const step = Math.min(.24, (plan.linked - plan.web) / n), fall = Math.min(.09, (plan.ended - plan.end) / n);
  order.forEach((i, k) => { out[i].at = plan.web + k * step; out[i].end = plan.end + k * fall; });
  return out;
}

/**
 * The camera in the middle of it. It answers to the electricity as a real one does: the picture is blown out for an instant by each
 * strike, the iris shuts fast against the light, and opens again slowly once it is dark. `lit`: how many of the bodies burn, 0 to 1. `bright`: how strongly it answers.
 */
export function createIris(plan: typeof STORM = STORM, bright = 1) {
  let open = 1;
  const glare = (since: number) => since < 0 ? 0 : Math.exp(-since * 7);
  return (dt: number, t: number, lit: number) => {
    const light = bright * (t < plan.run ? .3 : t < plan.strike ? .3 + .6 * (t - plan.run) / (plan.strike - plan.run) : t < plan.hush ? 1 + .7 * lit : t < plan.end ? .15 : t < plan.ended ? 2.3 : 0);
    const want = 1 / (1 + 1.1 * light), speed = want < open ? 7 : t < plan.ended ? 1.8 : 3.8;
    open += (want - open) * (1 - Math.exp(-dt * speed));
    return open * (1 + 1.5 * bright * Math.max(glare(t - plan.strike), glare(t - plan.end)));
  };
}

/** The same jagged path for a given seed, so a bolt holds still between two flickers. */
const hash = (a: number, b: number, c: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const MOST = 5200, SIDES = 2;

type Point = { x: number; y: number; z: number };
export function createBolts(THREE: typeof ThreeTypes) {
  const attribute = (size: number) => { const a = new THREE.BufferAttribute(new Float32Array(MOST * SIDES * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const geometry = new THREE.BufferGeometry(), position = attribute(3), along = attribute(3), trait = attribute(3), index = new Uint16Array(MOST * 6);
  geometry.setAttribute("position", position); geometry.setAttribute("along", along); geometry.setAttribute("trait", trait);
  const indices = new THREE.BufferAttribute(index, 1); indices.setUsage(THREE.DynamicDrawUsage); geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    name: "Grid storm / bolts", transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */`
      attribute vec3 along; attribute vec3 trait; // across -1..1, half width in metres, brightness
      varying float vX, vGain;
      void main() {
        vec3 look = position - cameraPosition; float far = length(look), w = clamp(trait.y, far * .0019, far * .006); // never a ribbon across the lens
        vec3 p = position + normalize(cross(normalize(along + vec3(1e-5)), look / far) + vec3(1e-5)) * trait.x * w * 9.;
        vX = trait.x; vGain = trait.z * min(1., trait.y / w + .35) * smoothstep(1.2, 3.6, far);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      varying float vX, vGain;
      void main() {
        float x = abs(vX), core = exp(-x * x * 420.), halo = exp(-x * x * 30.) * .16 + pow(1. - x, 3.) * .05;
        gl_FragColor = vec4((vec3(.86, .93, 1.) * core * 9. + vec3(.30, .48, 1.) * halo * 7.) * vGain, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Grid storm / bolts"; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.noInstancing = true; mesh.visible = false;
  let points = 0, corners = 0;
  const P = position.array as Float32Array, A = along.array as Float32Array, T = trait.array as Float32Array;

  /** One jagged line. `wild`: how far it strays, as a share of its length. `lift`: how high it bows. `grown`: how much of it is there yet. */
  function bolt(a: Point, b: Point, wide: number, bright: number, { seed = 0, wild = .1, lift = 0, parts = 14, grown = 1 } = {}) {
    const n = Math.max(2, Math.ceil(parts * Math.min(1, grown)));
    if (points + n + 1 > MOST || grown <= 0) return;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, long = Math.hypot(dx, dy, dz) || 1, stray = long * wild, first = points;
    for (let i = 0; i <= n; i++) {
      const k = i / parts, pinch = Math.min(1, Math.min(k, 1 - k) * 5);
      // A few wide bends with small breaks in them.
      const c = k * 4, c0 = Math.floor(c), f = c - c0;
      const off = (axis: number) => ((hash(seed, c0, axis) * (1 - f) + hash(seed, c0 + 1, axis) * f) * .75 + hash(seed, i + 9, axis + 3) * .38) * stray * Math.max(0, pinch);
      const x = a.x + dx * k + off(0), y = Math.max(.04, a.y + dy * k + Math.sin(Math.PI * Math.min(1, k)) * lift + off(1) * .7), z = a.z + dz * k + off(2);
      for (let s = 0; s < 2; s++) {
        const at = (points * 2 + s) * 3;
        P[at] = x; P[at + 1] = y; P[at + 2] = z;
        T[at] = s ? 1 : -1; T[at + 1] = wide; T[at + 2] = bright;
      }
      if (i) { const v = points * 2; index.set([v - 2, v - 1, v, v, v - 1, v + 1], corners); corners += 6; }
      points++;
    }
    for (let i = first; i < points; i++) {
      const p = Math.max(first, i - 1) * 6, q = Math.min(points - 1, i + 1) * 6;
      for (let s = 0; s < 2; s++) for (let c = 0; c < 3; c++) A[(i * 2 + s) * 3 + c] = P[q + c] - P[p + c];
    }
  }
  return {
    mesh, bolt,
    /** A thick bolt with thinner ones breaking off it. */
    forked(a: Point, b: Point, wide: number, bright: number, forks: number, options: { seed?: number; wild?: number; lift?: number; parts?: number; grown?: number } = {}) {
      bolt(a, b, wide, bright, options);
      const long = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), seed = options.seed ?? 0;
      for (let i = 0; i < forks; i++) {
        const k = .15 + .7 * (i + .5 + hash(seed, i, 20) * .4) / forks;
        if (k > (options.grown ?? 1)) continue;
        const from = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k + Math.sin(Math.PI * k) * (options.lift ?? 0), z: a.z + (b.z - a.z) * k }, reach = long * .2;
        bolt(from, { x: from.x + (b.x - a.x) * .1 + hash(seed, i, 21) * reach, y: from.y + (b.y - a.y) * .1 + hash(seed, i, 22) * reach * .5, z: from.z + (b.z - a.z) * .1 + hash(seed, i, 23) * reach }, wide * .45, bright * .6, { seed: seed + 31 + i, parts: 7, wild: .16 });
      }
    },
    begin() { points = corners = 0; },
    end() {
      mesh.visible = points > 0;
      geometry.setDrawRange(0, corners);
      position.needsUpdate = along.needsUpdate = trait.needsUpdate = indices.needsUpdate = true;
    },
    get points() { return points; },
  };
}
export type Bolts = ReturnType<typeof createBolts>;
