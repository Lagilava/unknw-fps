// modules/arc_fx.ts — electricity in the air: bolts, forks, crawling arcs and the ring a drone throws off.
// A real discharge is a sequence: a dim leader feels its way down and forks, the stroke runs back up it and
// for one frame everything is overexposed, the forks die at once, the main channel is lit again two or three
// times on the SAME path, then cools from white to its colour and breaks into beads while the wind bends it.
// Its path is jagged at every scale (halved and pushed aside, over and over), never a row of equal zigzags.
//
// Everything is one mesh and one draw call: ribbons that face the camera, a thin core and a wide soft glow.
// One light, there from the start (light-count invariant, CLAUDE.md). WebGL only.
//
// It has to suit the light it is in, or it looks drawn on. A lens stopped down for the sun shows a thin, nearly white
// line and no glow; opened up for the night the same channel blooms and lights the street; in fog and dust the glow is
// wide and has the colour of the air. All of that is read off the scene's fog, so it follows the weather by itself.
import type { ParticleFX } from "./particle_fx";

type P3 = { x: number; y: number; z: number };
const MOST = 14000; // points on all ribbons together

const VERT = /* glsl */ `
attribute vec3 along;
attribute vec4 trait;   // across -1..1, half width in metres, brightness, heat 0..1
attribute vec4 tint;    // colour, 1 for the soft glow
varying float vX, vGain, vHeat, vSoft, vAir;
varying vec3 vTint;
uniform float uBright, uThick;
uniform float uPixel;   // metres one pixel covers at one metre
void main() {
  vec3 look = position - cameraPosition; float far = length(look);
  // A core never gets thinner than a pixel and a half: it gets dimmer instead, so it cannot crawl.
  // An eye or lens opened up for the dark blooms: the same channel is a hair at noon and a rope at night.
  // In thick air the glow is wide, because the light is thrown about on its way.
  float own = trait.y * mix(mix(1.15, .5, uBright), mix(1., .6, uBright) * (1. + uThick * 95.), tint.w);
  float least = far * uPixel * 1.5, w = mix(max(own, least), own, tint.w);
  vec3 side = cross(normalize(along + vec3(1e-5)), look / far);
  vec3 p = position + side / max(length(side), .25) * trait.x * w * mix(3.2, 1., tint.w);
  vX = trait.x; vHeat = trait.w; vSoft = tint.w; vTint = tint.rgb;
  // The brighter it is around, the less a weak fork can be told from what is behind it.
  float weak = mix(1., smoothstep(0., .75, trait.z), .8 * uBright * (1. - tint.w));
  vGain = trait.z * weak * mix(sqrt(min(1., own / w)), 1., tint.w) * smoothstep(.25, mix(1.4, 3.2, tint.w), far); // the glow must not fill the lens
  vAir = 1. - exp(-uThick * uThick * far * far * 1.4 - uThick * far * .5);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const FRAG = /* glsl */ `
varying float vX, vGain, vHeat, vSoft, vAir;
varying vec3 vTint;
uniform float uBright, uThick;
uniform vec3 uAir;
void main() {
  float x2 = vX * vX, grey = dot(vTint, vec3(.25, .5, .25)), cover = 0.;
  // Burning air is nearly white. Its colour is only seen where it is not overexposed, and least of all in daylight.
  vec3 pale = mix(vTint, vec3(grey), .34) / max(grey, .05) * .62, light;
  if (vSoft > .5) {
    // A clear noon shows no glow at all; mist, dust and rain are lit by it, in their own colour.
    float thick = min(1., uThick * 95.);
    vec3 air = mix(pale, pale * pow(uAir, vec3(1.7)) * 1.7, thick);
    light = air * max(0., exp(-x2 * 5.) - .0067) * vGain * mix(mix(1., .1, uBright), mix(1.1, .45, uBright), thick);
  } else {
    float core = exp(-x2 * mix(30., 46., uBright)), sheath = max(0., exp(-x2 * 6.) - .0025);
    light = (mix(pale * 1.5, vec3(1.) + pale * .12, vHeat) * core * mix(6.5, 8.5, uBright) + pale * sheath * mix(1.35, .22, uBright)) * vGain;
    // Behind a hot channel in daylight nothing else is seen, so it stays a line and not a tint.
    cover = core * min(1., vGain * 1.4) * .85 * uBright;
    light = light * (1. - vAir) + uAir * vAir * core * min(1., vGain) * .25; cover *= 1. - vAir;
  }
  gl_FragColor = vec4(light, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = cover;
}`;

/** One jagged line. Points are kept as they were born; what moves them is worked out as they are drawn. */
interface Strand {
  p: Float32Array; n: number;
  wide: number; gain: number;
  /** 0 the channel itself, 1 a fork, 2 a twig. */ level: number;
  /** Where on the main channel it leaves, 0..1: the leader gets there first. */ from: number;
  seed: number;
}
interface Discharge {
  strands: Strand[]; age: number; life: number; tint: readonly number[];
  /** Brightness of a strand at an age; heat is how white. */ lit(s: Strand, age: number): number;
  hot(age: number): number;
  /** Share of the channel that is there yet. */ grown(age: number): number;
  glow: number; drift: number; power: number; at?: P3;
}

/** How bright it is behind a discharge, 0 night to 1 full sun, read off the colour of the air. `day` is for a scene without fog. */
export function airLight(scene: any, day = 1): number {
  const c = scene.fog?.color; if (!c) return day;
  const t = Math.max(0, Math.min(1, (.2126 * c.r + .7152 * c.g + .0722 * c.b - .07) / .3));
  return t * t * (3 - 2 * t);
}
/** The street's paving lies a little higher than the slab. */
const floorAt = (z: number) => z > 122 ? .05 : 0;
const rnd = (a = 1, b?: number) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
const noise = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Halved and pushed aside `deep` times: 2^deep pieces, as rough close up as from afar. */
function jagged(a: P3, b: P3, deep: number, rough: number, floor = -1e3): Float32Array {
  const n = 1 << deep, p = new Float32Array((n + 1) * 3);
  p[0] = a.x; p[1] = a.y; p[2] = a.z; p[n * 3] = b.x; p[n * 3 + 1] = b.y; p[n * 3 + 2] = b.z;
  for (let step = n; step > 1; step >>= 1) {
    const h = step >> 1;
    for (let i = h; i < n; i += step) {
      const l = (i - h) * 3, r = (i + h) * 3, o = i * 3;
      const dx = p[r] - p[l], dy = p[r + 1] - p[l + 1], dz = p[r + 2] - p[l + 2], long = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
      // Pushed square to the line, by a share of its own length.
      let ux = bell(), uy = bell(), uz = bell(); const d = (ux * dx + uy * dy + uz * dz) / (long * long);
      ux -= dx * d; uy -= dy * d; uz -= dz * d;
      const k = rough * long;
      p[o] = (p[l] + p[r]) / 2 + ux * k; p[o + 1] = Math.max(floor, (p[l + 1] + p[r + 1]) / 2 + uy * k); p[o + 2] = (p[l + 2] + p[r + 2]) / 2 + uz * k;
    }
  }
  return p;
}

export function createArcFX(THREE: any, scene: any, particles: () => ParticleFX | null | undefined, { light = null as any, low = false } = {}) {
  const dynamic = (size: number) => { const a = new THREE.BufferAttribute(new Float32Array(MOST * 2 * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const geometry = new THREE.BufferGeometry(), aPos = dynamic(3), aAlong = dynamic(3), aTrait = dynamic(4), aTint = dynamic(4);
  geometry.setAttribute("position", aPos); geometry.setAttribute("along", aAlong); geometry.setAttribute("trait", aTrait); geometry.setAttribute("tint", aTint);
  const index = new THREE.BufferAttribute(new Uint16Array(MOST * 6), 1); index.setUsage(THREE.DynamicDrawUsage); geometry.setIndex(index); geometry.setDrawRange(0, 0);
  const uniforms = { uPixel: { value: .0012 }, uBright: { value: 1 }, uThick: { value: .003 }, uAir: { value: new THREE.Color(1, 1, 1) } };
  /** What the light here does to a discharge, read off the air itself, so it follows every weather and the dark by itself. */
  function readLight() {
    const fog = scene.fog; if (!fog?.color) return;
    const c = fog.color, most = Math.max(c.r, c.g, c.b, .01);
    uniforms.uBright.value = airLight(scene); uniforms.uThick.value = fog.density || 0;
    uniforms.uAir.value.setRGB(c.r / most, c.g / most, c.b / most);
  }
  const material = new THREE.ShaderMaterial({ name: "Arcs", uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Arcs"; mesh.frustumCulled = false; mesh.renderOrder = 36; mesh.raycast = () => {}; scene.add(mesh);
  // The game hands over the one it always had for its bolts.
  if (!light) { light = new THREE.PointLight(0xffffff, 0, 24, 1.6); light.name = "ArcLight"; scene.add(light); }

  const live: Discharge[] = [];
  const colour = new THREE.Color(), rgb = (hex: number) => { colour.setHex(hex); return [colour.r, colour.g, colour.b] as const; };
  let points = 0, corners = 0, lastCorners = 0, clock = 0;
  const P = aPos.array as Float32Array, A = aAlong.array as Float32Array, T = aTrait.array as Float32Array, C = aTint.array as Float32Array, I = index.array as Uint16Array;

  function corner(x: number, y: number, z: number, ax: number, ay: number, az: number, wide: number, gain: number, heat: number, tint: readonly number[], soft: number, joined: boolean) {
    if (points >= MOST) return;
    for (let s = 0; s < 2; s++) {
      const v = points * 2 + s, i = v * 3, j = v * 4;
      P[i] = x; P[i + 1] = y; P[i + 2] = z; A[i] = ax; A[i + 1] = ay; A[i + 2] = az;
      T[j] = s * 2 - 1; T[j + 1] = wide; T[j + 2] = gain; T[j + 3] = heat;
      C[j] = tint[0]; C[j + 1] = tint[1]; C[j + 2] = tint[2]; C[j + 3] = soft;
    }
    if (joined) { const v = points * 2; I[corners] = v - 2; I[corners + 1] = v - 1; I[corners + 2] = v; I[corners + 3] = v; I[corners + 4] = v - 1; I[corners + 5] = v + 1; corners += 6; }
    points++;
  }

  const bent = new Float32Array(3 * 1025), spread = new Float32Array(3 * 1025); // scratch: one strand at a time
  /** Lays one strand down as a core, and (glow > 0) as a wide soft ribbon along its larger bends. */
  function lay(s: Strand, gain: number, heat: number, tint: readonly number[], grown: number, glow: number, age: number, drift: number, wideNow = 1) {
    // In a crowd the twigs go first, or the last bolts would not fit.
    if (gain < .012 || points > MOST * .6 && s.level > 1 || points > MOST * .8 && s.level) return;
    const p = s.p, last = s.n, reach = Math.min(1, grown) * last, end = Math.min(last, Math.ceil(reach));
    if (end < 1) return;
    const cold = 1 - Math.min(1, heat * 2.2);
    // Where the points are now. The air the channel hangs in moves, more in the middle than where it is held.
    let q = p;
    if (drift) {
      q = bent;
      const s1 = s.seed * 20, s2 = s.seed * 50, far = drift * age;
      for (let i = 0, o = 0; i <= last; i++, o += 3) {
        const f = i / last, sway = far * Math.min(1, Math.min(f, s.level ? 1 : 1 - f) * 4);
        q[o] = p[o] + (Math.sin(f * 9 + s1) + .6 * Math.sin(f * 23 + s2)) * sway;
        q[o + 1] = p[o + 1] + (Math.sin(f * 9 + s1 + 2.1) + .6 * Math.sin(f * 23 + s2 + 1)) * sway;
        q[o + 2] = p[o + 2] + (Math.sin(f * 9 + s1 + 4.2) + .6 * Math.sin(f * 23 + s2 + 2)) * sway;
      }
    }
    for (let i = 0; i <= end; i++) {
      const a = Math.max(0, i - 1), b = Math.min(end, i + 1), f = i / last;
      const taper = s.level ? 1 - .8 * f : 1, tip = Math.max(0, Math.min(1, reach - i + 1));
      // Cooling, it goes dark in places first and hangs there as beads.
      const bead = cold > 0 ? 1 - cold * Math.max(0, Math.min(1, (noise(s.seed * 91, i >> 2) - .25) * 2.2)) : 1;
      const o = i * 3, A3 = a * 3, B3 = b * 3;
      corner(q[o], q[o + 1], q[o + 2], q[B3] - q[A3], q[B3 + 1] - q[A3 + 1], q[B3 + 2] - q[A3 + 2],
        s.wide * wideNow * (.45 + .55 * taper), gain * (s.level ? taper : 1) * tip * bead, heat, tint, 0, i > 0);
    }
    if (glow <= 0) return;
    const step = Math.max(1, last >> 3); let first = true;
    for (let i = 0; i <= end; i += step) {
      const a = Math.max(0, i - step), b = Math.min(last, i + step), o = i * 3, A3 = a * 3, B3 = b * 3, own = i === 0 || i === last ? 1 : .5, side = (1 - own) / 2;
      corner(q[o] * own + (q[A3] + q[B3]) * side, q[o + 1] * own + (q[A3 + 1] + q[B3 + 1]) * side, q[o + 2] * own + (q[A3 + 2] + q[B3 + 2]) * side,
        q[B3] - q[A3], q[B3 + 1] - q[A3 + 1], q[B3 + 2] - q[A3 + 2], glow, gain * .24 * Math.min(1, reach - i + .2) * (s.level ? 1 - i / last : 1), 0, tint, 1, !first);
      first = false;
    }
  }

  const strand = (p: Float32Array, wide: number, gain: number, level = 0, from = 0): Strand => ({ p, n: p.length / 3 - 1, wide, gain, level, from, seed: Math.random() });
  /** Forks leave at a slant in the direction the channel runs, shorter the later they leave, and fork again. */
  function forks(main: Strand, count: number, share: number, out: Strand[], floor: number, depth = 1, late = 1.15) {
    const n = main.n, p = main.p, long = Math.hypot(p[n * 3] - p[0], p[n * 3 + 1] - p[1], p[n * 3 + 2] - p[2]);
    for (let c = 0; c < count; c++) {
      const f = .06 + .8 * Math.pow((c + rnd()) / count, late), i = Math.max(1, Math.min(n - 2, Math.round(f * n))), j = Math.min(n, i + Math.max(2, n >> 3));
      let dx = p[j * 3] - p[i * 3], dy = p[j * 3 + 1] - p[i * 3 + 1], dz = p[j * 3 + 2] - p[i * 3 + 2]; const d = Math.hypot(dx, dy, dz) || 1;
      const wide = rnd(.45, 1.05); dx = dx / d + bell() * wide; dy = dy / d + bell() * wide; dz = dz / d + bell() * wide;
      const e = Math.hypot(dx, dy, dz) || 1, len = long * share * rnd(.35, 1) * (1 - f * .55) / e, a = { x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2] };
      const b = { x: a.x + dx * len, y: Math.max(floor, a.y + dy * len), z: a.z + dz * len };
      const s = strand(jagged(a, b, depth === 1 ? 5 : 4, .17, floor), main.wide * rnd(.35, .6), main.gain * rnd(.35, .75), depth, depth === 1 ? f : main.from);
      out.push(s);
      if (depth < 2 && !low) forks(s, 1 + Math.round(rnd(2)), .5, out, floor, depth + 1);
    }
  }
  function add(d: Partial<Discharge> & Pick<Discharge, "strands" | "life" | "tint" | "lit">) {
    if (live.length > 40) live.shift();
    live.push({ age: 0, hot: age => Math.exp(-age * 9), grown: () => 1, glow: .3, drift: 0, power: 0, ...d });
  }

  /** The faint feeler before the stroke. Its path is kept: the stroke goes up the same one. */
  let feeler: { a: P3; b: P3; strands: Strand[]; at: number } | null = null;
  function build(a: P3, b: P3, power: number): Strand[] {
    const long = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), out: Strand[] = [];
    const main = strand(jagged(a, b, long > 14 ? 8 : power < 1 ? 6 : 7, long > 14 ? .105 : .15, .03), .011 + .007 * power, 1);
    out.push(main); forks(main, (long > 14 ? 12 : power < 1 ? 4 : 7) >> (low ? 1 : 0), long > 14 ? .24 : .36, out, .03, 1, long > 14 ? .6 : 1.15);
    return out;
  }
  function leader(a: P3, b: P3, color: number, seconds: number, power = 1.8) {
    const strands = build(a, b, power); feeler = { a, b: { x: b.x, y: b.y, z: b.z }, strands, at: clock };
    add({ strands, life: seconds, tint: rgb(color), glow: .22, hot: () => .25, grown: age => age / seconds * 1.05, lit: s => .16 * s.gain });
  }

  /** A stroke from `a` to `b`. */
  function strike(a: P3, b: P3, color: number, { power = 1.8, lamp = true } = {}) {
    const same = feeler && clock - feeler.at < .3 && Math.hypot(feeler.b.x - b.x, feeler.b.z - b.z) < .1;
    const strands = same ? feeler!.strands : build(a, b, power); feeler = null;
    const again = [rnd(.065, .1), rnd(.15, .2), rnd(.25, .32)].slice(0, power > 1.5 ? 3 : 1), tint = rgb(color);
    const flash = (age: number) => { let v = 2.6 * Math.exp(-age * 26) + .34 * Math.exp(-age * 6.5); again.forEach((t, i) => { if (age >= t) v += (1.5 - i * .35) * Math.exp(-(age - t) * 32); }); return v; };
    add({ strands, life: .75, tint, drift: .16, glow: .28 + .16 * power, power, at: lamp ? { x: b.x, y: b.y, z: b.z } : undefined,
      hot: age => { let v = Math.exp(-age * 7); for (const t of again) if (age >= t) v = Math.max(v, Math.exp(-(age - t) * 14)); return v; },
      lit: (s, age) => s.level === 0 ? flash(age) : s.gain * (2.1 * Math.exp(-age * 24) + (age >= again[0] ? .35 * Math.exp(-(age - again[0]) * 38) : 0)) });
    // Into a body or the sky it has no floor to run out over.
    if (b.y > .35) return;
    crawl(b, color, .9 + power * .75, 4 + Math.round(power * 2), .1);
    if (power < 1 || low) return;
    crawl(b, color, .6 + power * .45, 4, .3, again[0]);
    const fx = particles(), key = `arc${color.toString(16)}`;
    if (fx) {
      if (!known.has(key)) { known.add(key); fx.definePreset(key, { layer: "add", shape: 14, clip: [.3, .95], life: [.5, 1.1], size: [.12, .75], sizePow: .6, color: [color, color], alpha: .16, gravity: -.25, drag: 1.5, attack: .1 }); }
      // The air it burned stays a moment.
      const p = strands[0].p, n = strands[0].n;
      for (let i = 0; i < 16; i++) { const o = Math.floor(n * (1 - Math.pow(rnd(), 1.6) * .8)) * 3; fx.spawn(key, p[o], p[o + 1], p[o + 2], bell() * .5, bell() * .5, bell() * .5); }
    }
  }
  const known = new Set<string>();

  /** Current running out over the floor from a point, hugging it and hopping. */
  function crawl(at: P3, color: number, radius: number, arms: number, life: number, wait = 0) {
    const strands: Strand[] = [], turn = rnd(6.283), low0 = floorAt(at.z);
    for (let i = 0; i < arms; i++) {
      const a = turn + (i + rnd(-.35, .35)) / arms * 6.283, r = radius * rnd(.45, 1.1), b = { x: at.x + Math.cos(a) * r, y: .035, z: at.z + Math.sin(a) * r };
      const p = jagged({ x: at.x, y: .05, z: at.z }, b, 6, .2, .03), n = p.length / 3 - 1, hops = 1 + Math.floor(rnd(3)), high = radius * rnd(.02, .09);
      for (let k = 0; k <= n; k++) p[k * 3 + 1] = low0 + .03 + Math.abs(Math.sin(k / n * Math.PI * hops)) * high * (1 - k / n * .5) + Math.max(0, p[k * 3 + 1] - .03) * .25;
      const s = strand(p, .009, rnd(.6, 1), 1); strands.push(s); forks(s, 2, .45, strands, .03, 2);
    }
    add({ strands, life: wait + life * 2.2, tint: rgb(color), glow: .16, hot: age => Math.exp(-Math.max(0, age - wait) * 8), grown: age => (age - wait) / .05,
      lit: (s, age) => age < wait ? 0 : s.gain * 1.5 * Math.exp(-(age - wait) / life * 2.2) * (noise(s.seed, Math.floor(age * 34)) > .22 ? 1 : .25) });
  }

  // ── The ring: a front of current, made of many short arcs that keep breaking and catching again ──
  interface Front { x: number; y: number; z: number; radius: number; age: number; life: number; tint: readonly number[]; color: number; arcs: Array<{ a: number; span: number; lift: number; next: number; s: Strand[]; off: number }>; power: number; zone?: any }
  const fronts: Front[] = [];
  function ring(x: number, y: number, z: number, radius: number, color: number, life = .42, power = 1) {
    const count = Math.round(9 + radius * 2), arcs = Array.from({ length: count }, (_, i) => ({ a: (i + rnd(-.4, .4)) / count * 6.283, span: rnd(.2, .8), lift: rnd(), next: 0, s: [] as Strand[], off: rnd(-.16, .06) }));
    if (fronts.length > 14) fronts.shift();
    fronts.push({ x, y, z, radius, age: 0, life, tint: rgb(color), color, arcs, power });
  }
  /** Arcs that hop along the rim of a warning while it fills. */
  function warn(zone: any) {
    const count = Math.round(5 + zone.radius * 3);
    fronts.push({ x: zone.x, y: 0, z: zone.z, radius: zone.radius, age: 0, life: 30, tint: rgb(zone.color), color: zone.color, power: .5, zone,
      arcs: Array.from({ length: count }, () => ({ a: rnd(6.283), span: rnd(.25, .6), lift: rnd(), next: 0, s: [], off: 0 })) });
  }
  function runFronts(dt: number) {
    for (let f = fronts.length - 1; f >= 0; f--) {
      const w = fronts[f]; w.age += dt;
      if (!w.zone && w.age < w.life * .6) { // it drives the dust along in front of it
        const fx = particles(), R = w.radius * (1 - Math.pow(1 - w.age / w.life, 2.6));
        for (let i = 0; fx && i < 7; i++) { const a = rnd(6.283), v = w.radius * 1.9 * Math.pow(1 - w.age / w.life, 1.6); fx.spawn("strikeDustRing", w.x + Math.cos(a) * R, .15, w.z + Math.sin(a) * R, Math.cos(a) * v, rnd(.1, .5), Math.sin(a) * v, 0, 0, .4); }
      }
      const t = w.age / w.life, z = w.zone;
      if (t >= 1 || (z && z.progress >= 1) || z?.gone) { fronts.splice(f, 1); continue; }
      if (z) { w.x = z.x; w.z = z.z; w.radius = z.radius; }
      const R = z ? w.radius : w.radius * (1 - Math.pow(1 - t, 2.6)) + .25, high = z ? 0 : w.y * Math.max(0, 1 - t * 2.4);
      const dim = z ? .15 + .5 * z.progress : Math.pow(1 - t, 1.5) * 1.7 * w.power;
      for (const c of w.arcs) {
        c.next -= dt;
        if (c.next <= 0) {
          // It breaks and catches again a little further round.
          c.next = z ? rnd(.05, .16) : rnd(.03, .06); c.s.length = 0; c.lift = rnd();
          if (z) { c.a = rnd(6.283); c.span = rnd(.2, .55); if (rnd() > .3 + .7 * z.progress) continue; } else c.a += rnd(-.12, .12);
          const r = 1 + c.off + (z ? 0 : rnd(-.03, .03)), at = (k: number) => ({ x: Math.cos(c.a + k * c.span) * r, y: 0, z: Math.sin(c.a + k * c.span) * r });
          // Unit ring: scaled up as the front runs out.
          const p = jagged(at(0), at(1), z ? 5 : 6, z ? .15 : .17), n = p.length / 3 - 1;
          for (let i = 0; i <= n; i++) { // bent round the ring, and arched over the floor
            const k = i / n, chord = Math.cos(c.span / 2) / Math.cos((k - .5) * c.span), out = 1 / Math.max(.6, chord);
            p[i * 3] *= out; p[i * 3 + 2] *= out; p[i * 3 + 1] = Math.abs(p[i * 3 + 1]) * .5 + Math.sin(k * Math.PI) * (z ? .03 : .16) * c.lift * c.lift;
          }
          const strong = Math.pow(rnd(), 2.2), s = strand(p, z ? .006 : .004 + .011 * strong, z ? rnd(.4, 1) : .16 + 1.1 * strong, 1); s.level = 0; c.s.push(s);
          const fork: Strand[] = []; forks(s, z ? 1 : 2, .6, fork, z ? 0 : -.05, 2);
          c.s.push(...fork);
          if (!z && rnd() < .3) { // and now and then a finger of it runs on ahead over the floor
            const a = c.a + rnd() * c.span, b = a + rnd(-.12, .12), far = r + rnd(.1, .34), one = strand(jagged({ x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r }, { x: Math.cos(b) * far, y: 0, z: Math.sin(b) * far }, 5, .2), .009, rnd(.5, 1), 1);
            one.level = 2; c.s.push(one);
          }
        }
        for (const s of c.s) {
          const q: Strand = { p: spread, n: s.n, wide: s.wide, gain: s.gain, level: s.level, from: s.from, seed: s.seed }; const up = z ? w.radius : R * .8;
          for (let i = 0; i <= s.n; i++) { q.p[i * 3] = w.x + s.p[i * 3] * R; q.p[i * 3 + 2] = w.z + s.p[i * 3 + 2] * R; q.p[i * 3 + 1] = floorAt(w.z) + Math.max(.03, .04 + high + s.p[i * 3 + 1] * up); }
          lay(q, s.gain * dim * (s.level ? .5 : 1), z ? .45 : Math.max(.1, 1 - t * 1.6) * Math.min(1, .3 + s.gain), w.tint, 1, s.level ? 0 : z ? .07 : .3, 0, 0);
        }
      }
    }
  }

  /** The Warden throws everything out round itself: a front of current with bolts running down into it. */
  function nova(at: P3, core: P3, radius: number, color: number) {
    ring(at.x, .9, at.z, radius, color, .5, 1.15); ring(at.x, .4, at.z, radius * .72, color, .4, .7);
    const n = 6, turn = rnd(6.283);
    for (let i = 0; i < n; i++) { const a = turn + (i + rnd(-.3, .3)) / n * 6.283, r = radius * rnd(.45, .95); strike(core, { x: at.x + Math.cos(a) * r, y: .05, z: at.z + Math.sin(a) * r }, color, { power: .8, lamp: false }); }
    strike(core, { x: at.x, y: .05, z: at.z }, color, { power: 1.6 });
  }
  /** Streamers standing off a body the instant it lets go. */
  function corona(at: P3, color: number, reach: number, count = 11) {
    const strands: Strand[] = [];
    for (let i = 0; i < count; i++) {
      const y = 1 - (i + .5) / count * 1.7, c = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4 + rnd(-.3, .3), r = reach * rnd(.5, 1);
      const p = (k: number) => ({ x: at.x + Math.cos(a) * c * k, y: Math.max(.05, at.y + y * k), z: at.z + Math.sin(a) * c * k });
      const s = strand(jagged(p(.25), p(r), 5, .17, .03), .008, rnd(.6, 1), 1); strands.push(s); forks(s, 3, .5, strands, .03, 2);
    }
    add({ strands, life: .3, tint: rgb(color), glow: .22, hot: age => Math.exp(-age * 12), grown: age => .35 + age / .04, lit: (s, age) => s.gain * 1.7 * Math.exp(-age * 13) * (noise(s.seed, Math.floor(age * 40)) > .2 ? 1 : .3) });
  }

  // ── A charge building: arcs climb between two points as in a Jacob's ladder, snap, and start again ──
  const waiting: Array<{ s: Strand; gain: number; tint: readonly number[] }> = [];
  const ladders = new Map<unknown, Array<{ age: number; life: number; s: Strand[]; a: number; b: number }>>();
  function charge(id: unknown, body: { core: P3; tips: P3[]; hands: P3[] }, color: number, amount: number, dt = 1 / 60) {
    let list = ladders.get(id); if (!list) { if (amount <= .05) return; ladders.set(id, list = []); }
    const ends = [...body.tips, ...body.hands, body.core], tint = rgb(color), core = ends.length - 1;
    if (amount > .05 && rnd() < dt * (10 + 60 * amount) && list.length < (4 + 8 * amount) * (low ? .5 : 1)) {
      const i = Math.floor(rnd(body.tips.length)), hand = rnd() < .45, b = hand || !body.tips.length ? core : Math.min(body.tips.length - 1, i + 1), a = hand ? body.tips.length + Math.floor(rnd(body.hands.length)) : i;
      if (a !== b) { const s = strand(jagged({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 5, .16), .007, rnd(.6, 1)); list.push({ age: 0, life: rnd(.07, .2), s: [s], a, b }); }
    }
    if (!list.length && amount <= .05) { ladders.delete(id); return; }
    for (let k = list.length - 1; k >= 0; k--) {
      const l = list[k]; l.age += dt; if (l.age > l.life || amount <= 0) { list.splice(k, 1); continue; }
      const a = ends[l.a], b = ends[l.b], t = l.age / l.life, s = l.s[0], q: Strand = { ...s, p: new Float32Array(s.p.length) };
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, long = Math.hypot(dx, dy, dz) || 1, mx = (a.x + b.x) / 2 - body.core.x, my = (a.y + b.y) / 2 - body.core.y + .25, mz = (a.z + b.z) / 2 - body.core.z, m = Math.hypot(mx, my, mz) || 1;
      for (let i = 0; i <= s.n; i++) {
        const u = s.p[i * 3], v = s.p[i * 3 + 1] * long, w = s.p[i * 3 + 2] * long, bow = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * (.06 + .32 * t) * long;
        q.p[i * 3] = a.x + dx * u + mx / m * bow + v; q.p[i * 3 + 1] = a.y + dy * u + my / m * bow + w; q.p[i * 3 + 2] = a.z + dz * u + mz / m * bow - v * .6;
      }
      // Bodies move after this frame's ribbons are laid: laying it here would write over them.
      waiting.push({ s: q, gain: s.gain * (.35 + .75 * amount) * (noise(s.seed, Math.floor(l.age * 45)) > .15 ? 1 : .3), tint });
    }
  }

  function update(dt: number, camera: any, height = 1080) {
    points = corners = 0; clock += dt;
    readLight(); uniforms.uPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height;
    for (const w of waiting) lay(w.s, w.gain, .55, w.tint, 1, .16, 0, 0);
    if (dt > 0) waiting.length = 0;
    let best = 0; runFronts(dt);
    for (let i = live.length - 1; i >= 0; i--) {
      const d = live[i];
      if (d.age >= d.life) { live.splice(i, 1); continue; }
      const heat = d.hot(d.age), grown = d.grown(d.age), end = 1 - Math.max(0, (d.age / d.life - .7) / .3);
      for (const s of d.strands) lay(s, d.lit(s, d.age) * end, heat, d.tint, s.level && d.power === 0 && grown < 1 ? Math.max(0, (grown - s.from) * 2.5) : grown, s.level > 1 ? 0 : d.glow * (s.level ? .55 : 1), d.age, d.drift, .8 + .9 * heat);
      if (d.power && d.at) { const v = d.lit(d.strands[0], d.age) * end * (16 + 14 * d.power); if (v > best) { best = v; light.color.setRGB(...(d.tint as [number, number, number])).lerp(colour.setRGB(1, 1, 1), .5 + .3 * heat); light.position.set(d.at.x, d.at.y + 1.1, d.at.z); } }
      d.age += dt;
    }
    // The sun drowns it; at night it lights the whole street.
    light.intensity = best * (1.25 - 1.05 * uniforms.uBright.value);
    geometry.setDrawRange(0, corners);
    if (!corners && !lastCorners) return; // nothing to send
    lastCorners = corners;
    for (const a of [aPos, aAlong, aTrait, aTint]) { a.clearUpdateRanges(); a.addUpdateRange(0, points * 2 * a.itemSize); a.needsUpdate = true; }
    index.clearUpdateRanges(); index.addUpdateRange(0, corners); index.needsUpdate = true;
  }
  return { mesh, leader, strike, crawl, ring, warn, nova, corona, charge, update, get bright() { return uniforms.uBright.value; }, get points() { return points; }, get live() { return live.length + fronts.length; },
    clear() { live.length = fronts.length = waiting.length = 0; ladders.clear(); light.intensity = 0; geometry.setDrawRange(0, 0); } };
}
export type ArcFX = ReturnType<typeof createArcFX>;
