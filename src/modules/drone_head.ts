// The drones' heads: a helmet, a moulded face, eyes set into sockets, and a neck. Each kind has a face of its own:
//   warden  a knight: heavy gold brow, slanted eyes, a barred mouth, a pointed chin
//   seraph  a blade: narrow, no mouth, steep eyes, gills in the cheeks
//   cherub  a porcelain child: round, calm, almond eyes, a closed mouth and a line of light running down from each eye
//
// Everything is shaped by `skin`, one function that says how far the face stands out at a spot, so sockets, bars, brow and light
// all follow the same curve. Metres in the head's own space: +z is forward, the eyes are at about y = .09.
import type { FinishKind } from "./drone_finish.js";

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x: number, w: number) => Math.exp(-((x / w) ** 2));

interface Face { low: number; high: number; jaw: number; wide: number; full: number; slant: number; eye: number; open: number; ridge: number; deep: number }
const FACES: Record<FinishKind, Face> = {
  warden: { low: -.078, high: .172, jaw: .034, wide: .128, full: .60, slant: .30, eye: .082, open: .0135, ridge: .017, deep: .026 },
  seraph: { low: -.105, high: .185, jaw: .016, wide: .104, full: .72, slant: .52, eye: .070, open: .0105, ridge: .026, deep: .024 },
  cherub: { low: -.066, high: .190, jaw: .066, wide: .134, full: .42, slant: -.10, eye: .088, open: .0160, ridge: .007, deep: .022 },
};

/** Slots: 0 lacquer, 1 steel, 2 burnt alloy, 3 gold, 4 crystal. `visor` is the light of the eyes. */
export function droneHead(THREE: any, kind: FinishKind): { parts: [any, number][]; visor: any; neck: [any, number][] } {
  const f = FACES[kind], parts: [any, number][] = [];
  const middle = (x: number) => f.eye + f.slant * (Math.abs(x) - .055);                                    // height of the eye line here
  const half = (y: number) => f.jaw + (f.wide - f.jaw) * smooth(f.low, f.low + (f.high - f.low) * f.full, y) - .018 * smooth(f.high - .05, f.high, y);
  const socket = (x: number, y: number, room = 1) => { const a = Math.abs(x), d = (y - middle(x)) / (f.open * room); return Math.exp(-(d ** 4)) * smooth(.012, .026, a) * smooth(.104, .088, a); };
  const mouth = (x: number, y: number) => kind === "warden" ? smooth(.052, .043, Math.abs(x)) * smooth(-.050, -.042, y) * smooth(.030, .022, y) : 0;
  /** How far forward the face lies at (x, y). */
  const skin = (x: number, y: number, carved = true) => {
    const a = Math.abs(x);
    let z = .184 * Math.sqrt(Math.max(.02, 1 - (x / .178) ** 2)) - .55 * Math.max(0, -.01 - y) ** 1.4 - .9 * Math.max(0, y - .11) ** 1.5;
    z += f.ridge * bump(x, kind === "cherub" ? .020 : .013) * smooth(-.02, .05, y) * smooth(f.high + .02, f.high - .05, y);    // the nose
    if (kind === "cherub") {
      z += .010 * bump(a - .062, .034) * bump(y - .022, .040) + .009 * bump(x, .030) * bump(y + .046, .020);                    // cheeks, chin
      z += .0055 * bump(x, .026) * (bump(y + .004, .0075) + bump(y + .021, .0085)) - .008 * smooth(.036, .026, a) * bump(y + .0125 - 6 * x * x, .0030); // closed lips
    } else z += .010 * bump(a - .072, .020) * bump(y - .030, .034) + (kind === "warden" ? .012 * bump(x, .040) * smooth(-.040, -.062, y) : 0);           // cheekbones, chin
    if (!carved) return z;
    return z - f.deep * socket(x, y, 1.35) - .020 * mouth(x, y) + .006 * socket(x, y - f.open * 2.1, .75);                      // a lip over the eye
  };

  /** A sheet through fn(u, v), front side only unless it is given a thickness. */
  function sheet(fn: (u: number, v: number) => number[], us: number[], vs: number[], thick = 0) {
    const at: number[] = [], uv: number[] = [], index: number[] = [], n = us.length, m = vs.length;
    for (const v of vs) for (const u of us) { at.push(...fn(u, v)); uv.push((u - us[0]) / (us[n - 1] - us[0]), (v - vs[0]) / (vs[m - 1] - vs[0])); }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; index.push(a, b, d, a, d, c); }
    if (thick) {
      const front = new THREE.BufferGeometry(); front.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); front.setIndex(index.slice()); front.computeVertexNormals();
      const N = front.attributes.normal, all = n * m, faces = index.length;
      for (let i = 0; i < all; i++) { at.push(at[i * 3] - N.getX(i) * thick, at[i * 3 + 1] - N.getY(i) * thick, at[i * 3 + 2] - N.getZ(i) * thick); uv.push(uv[i * 2], uv[i * 2 + 1]); }
      for (let i = 0; i < faces; i += 3) index.push(index[i] + all, index[i + 2] + all, index[i + 1] + all);
      const rim = [...us.map((_, i) => i), ...vs.slice(1).map((_, j) => (j + 1) * n + n - 1), ...us.slice(1).map((_, i) => (m - 1) * n + n - 2 - i), ...vs.slice(2).map((_, j) => (m - 2 - j) * n)];
      rim.forEach((a, k) => { const b = rim[(k + 1) % rim.length]; index.push(b, a, a + all, b, a + all, b + all); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    return g;
  }
  const fine = (globalThis as any).__rbLite ? .5 : 1;                                                       // the lowest graphics level gets half the points
  const steps = (a: number, b: number, n: number) => Array.from({ length: (n = Math.max(1, Math.ceil(n * (n > 4 ? fine : 1)))) + 1 }, (_, i) => a + (b - a) * i / n);
  const flat = (outline: number[][], depth: number, bevel: number) => {                                    // a cut plate with bevelled edges, lying in xy
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1, curveSegments: 6 }).translate(0, 0, -depth / 2);
  };

  // The helmet: a real skull shape, longer behind, with a raised band over the crown.
  const skull = new THREE.SphereGeometry(1, 24, 15), p = skull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = smooth(-.1, .6, y);
    const w = .170 - .012 * smooth(0, -1, y), band = 1 + .035 * smooth(.20, .13, Math.abs(x)) * up;
    p.setXYZ(i, x * w, .118 + y * (y > 0 ? (kind === "cherub" ? .150 : .160) : .135) * band, -.006 + z * (z > 0 ? .160 : .182) * band);
  }
  parts.push([skull, kind === "cherub" ? 0 : 0]);

  // The face, with more rows where the eyes and the mouth are.
  const rows = [...steps(f.low, -.05, 3), ...steps(-.042, .034, kind === "seraph" ? 9 : 15), ...steps(.042, .130, 15), ...steps(.143, f.high, 3)];
  const cols = steps(-1, 1, 28).map(u => Math.sign(u) * Math.abs(u) ** .92);
  parts.push([sheet((u, y) => { const x = u * half(y); return [x, y, skin(x, y)]; }, cols, rows), 1]);
  parts[parts.length - 1][0].userData.moulded = true;                                                       // no edge in it is a corner that could chip
  // A gold rim along the jaw and temples.
  for (const s of [-1, 1]) {
    const ys = steps(f.low + .004, f.high - .012, 16);
    const rim = (a: number, y: number) => { const x = half(y) + .004 + .0065 * Math.cos(a), z = skin(half(y), y, false) - .006 + .0085 * Math.sin(a); return [s * x, y, z]; };
    parts.push([sheet(rim, s > 0 ? steps(3.3, -.5, 6) : steps(-.5, 3.3, 6), ys), 3]);
  }

  // The eyes: strips of light lying at the back of their sockets, pointed at both ends.
  const eyes: any[] = [];
  for (const s of [-1, 1]) eyes.push(sheet((u, v) => {
    const x = s * (.024 + .066 * u), open = f.open * (kind === "cherub" ? .82 : .62) * Math.sin(Math.PI * Math.min(1, .10 + .86 * u) ** (kind === "cherub" ? 1 : .8)) ** .7, y = middle(x) + v * open;
    return [x, y, skin(x, middle(x)) + .0042 - .002 * v * v];
  }, s > 0 ? steps(0, 1, 12) : steps(1, 0, 12), [-1, -.5, 0, .5, 1]));
  const visor = join(THREE, eyes);

  if (kind === "warden") {
    // A brow like the peak of a helmet, sweeping up past the temples.
    for (const s of [-1, 1]) parts.push([sheet((t, a) => {
      const x = .003 + .158 * t, y = .108 + .088 * t + .030 * t * t, tall = .021 * (1 - t) ** .5 + .006, z = skin(Math.min(x, .150), .125, false) + .012 - .030 * smooth(.75, 1, t);
      return [s * x, y + tall * Math.sin(a), z + (.016 - .008 * t) * Math.cos(a)];
    }, s > 0 ? steps(0, 1, 14) : steps(1, 0, 14), steps(-1.9, 1.9, 8)), 3]);
    // Mouth: a dark well with five bars curving round it.
    parts.push([sheet((x, y) => [x, y, skin(x, y) + .0012], steps(-.044, .044, 8), steps(-.043, .023, 3)), 2]);
    for (let i = -2; i <= 2; i++) {
      const c = i * .0185;
      parts.push([sheet((a, y) => { const x = c + .0048 * Math.sin(a); return [x, y, skin(c, y, false) - .010 + .0085 * Math.cos(a)]; }, steps(-1.7, 1.7, 5), steps(-.047, .027, 5)), 3]);
    }
    parts.push([crest(.030, .205, .012), 3]);
  } else if (kind === "seraph") {
    // The nose runs on over the crown as a blade, and three gills are cut into each cheek.
    parts.push([crest(.075, .235, .008), 3]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) parts.push([sheet((t, a) => {
      const x = .030 + .034 * t - i * .005, y = .018 - i * .021 + .020 * t; return [s * x, y + .0040 * Math.sin(a), skin(x, y, false) + .0040 * Math.cos(a) * Math.sin(Math.PI * (.06 + .88 * t)) ** .6];
    }, s > 0 ? steps(0, 1, 7) : steps(1, 0, 7), steps(-1.6, 1.6, 4)), 2]);
    for (const s of [-1, 1]) parts.push([sheet((t, a) => {                                                    // thin brows, close over the eyes
      const x = .010 + .100 * t, y = middle(x) + .0185 + .012 * t * t, tall = .0065 * (1 - .6 * t); return [s * x, y + tall * Math.sin(a), skin(x, y, false) + .005 + .008 * Math.cos(a)];
    }, s > 0 ? steps(0, 1, 12) : steps(1, 0, 12), steps(-1.8, 1.8, 6)), 3]);
  } else {
    // A crown band instead of a brow, and the light that runs down from the eyes.
    parts.push([sheet((x, a) => { const y = .163 - .9 * x * x; return [x, y + .011 * Math.sin(a), skin(x, y, false) + .003 + .008 * Math.cos(a)]; }, steps(-.128, .128, 26), steps(-1.8, 1.8, 6)), 3]);
    for (const s of [-1, 1]) parts.push([sheet((u, t) => { const y = middle(.056) - f.open * 1.25 - .078 * t, x = .056 + .004 * Math.sin(t * 3) + u * .0036 * (1 - .75 * t); return [s * x, y, skin(x, y) + .0022]; }, s > 0 ? [-1, 0, 1] : [1, 0, -1], steps(1, 0, 10)), 4]);
    parts.push([flat([[0, .017], [.0085, 0], [0, -.017], [-.0085, 0]], .008, .003).translate(0, .164, skin(0, .164, false) + .012), 4]);
  }
  /** A blade standing on the crown, front to back. */
  function crest(tall: number, reach: number, thick: number) {
    const arc: number[][] = [], n = 14;
    for (let i = 0; i <= n; i++) { const a = .30 + 2.0 * i / n; arc.push([Math.cos(a) * .168, .118 + Math.sin(a) * .160]); }
    for (let i = n; i >= 0; i--) { const t = i / n, a = .30 + 2.0 * t, out = tall * Math.sin(Math.PI * Math.min(1, .12 + t * .86)) ** .8 + .004; arc.push([Math.cos(a) * (.168 + out) - .02 * t, .118 + Math.sin(a) * (.160 + out)]); }
    void reach; return flat(arc, thick, .004).rotateY(-Math.PI / 2);
  }
  // Ear drums: turned, with a ring and a glass in the middle.
  for (const s of [-1, 1]) {
    const drum = (profile: number[][]) => new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 18).rotateZ(-s * Math.PI / 2).translate(s * .150, .095, -.012);
    parts.push([drum([[.060, -.02], [.060, .012], [.055, .019], [.043, .019], [.040, .013], [.030, .013]]), 2], [drum([[.044, .016], [.047, .025], [.041, .029], [.033, .026], [.030, .016]]), 3], [drum([[.030, .014], [.026, .021], [.014, .025], [.0001, .026]]), 4]);
  }
  // The neck: a bellows between the collar and the helmet, with two rods. It stands on the chest.
  const bellows: any[] = []; for (let i = 0; i <= 18; i++) bellows.push(new THREE.Vector2(.088 - .014 * (i / 18) + .0085 * Math.cos(i / 18 * Math.PI * 9), .50 + .15 * i / 18));
  const neck: [any, number][] = [[new THREE.LatheGeometry(bellows, 16), 2]];
  for (const s of [-1, 1]) neck.push([new THREE.CylinderGeometry(.011, .011, .15, 10).rotateX(.16).translate(s * .075, .575, .070), 1], [new THREE.CylinderGeometry(.017, .017, .07, 12).rotateX(.16).translate(s * .075, .545, .066), 3]);
  return { parts, visor, neck };
}

function join(THREE: any, list: any[]) {
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  for (const g of list) { const from = at.length / 3; at.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); for (const i of g.index.array) index.push(i + from); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
}
