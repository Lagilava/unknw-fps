// The city around the arena: every tower in one mesh and one draw. Shapes are stacked tiers (setbacks,
// slabs, twins, spires). Their fronts are eight kinds of real building, baked as relief by
// src/scripts/bake-city-fronts.py; the shader looks into the reveals and lets the sun throw shadows across
// them, so a flat wall reads as having depth as you move. Nobody can reach these buildings.
import type * as ThreeTypes from "three";
import { createCityShade } from "./city_shade";

type Tier = { x: number; z: number; w: number; d: number; y0: number; y1: number };
type Tone = readonly [number, number, number];
/** One tower's front, its wall colour, and which ends (1 = ground floors, 2 = top storey, 0 = neither) a tier shows. */
type Look = { id: number; style: number; tone: Tone; ends: number };

/** Metres to a bay and to a storey, per kind of front. Must match FRONTS in bake-city-fronts.py. */
const FRONT_SIZES = [[3.4, 3.3], [3, 3.8], [4.2, 3.05], [3, 3.9], [3.8, 3.6], [3.2, 3.6], [4.6, 4], [3.3, 3.2]] as const;
const PREWAR = 0, DECO = 1, FLATS = 2, CURTAIN = 3, RIBBON = 4, PRECAST = 5, WORKS = 6, PANEL = 7;
const BARE = 8; // walls without windows; `ends` then says what they are made of
const BRICKWORK = 0, LOUVRES = 1, PLAIN = 2;
const LAYERS = 17, SHEET_COLUMNS = 4, SHEET_ROWS = 5;

const BRICKS: Tone[] = [[.60, .29, .20], [.47, .31, .22], [.80, .64, .45], [.56, .49, .42], [.68, .38, .26]];
const STONES: Tone[] = [[.84, .77, .65], [.66, .64, .60], [.78, .67, .52]];
const CASTS: Tone[] = [[.70, .67, .62], [.58, .57, .55], [.76, .69, .58]];
const PANELS: Tone[] = [[.34, .36, .38], [.72, .71, .68], [.46, .29, .20], [.24, .26, .27]];
const FRAMES: Tone[] = [[.75, .78, .80], [.42, .35, .28], [.30, .32, .34]];
const TONES: Tone[][] = [BRICKS, STONES, CASTS, FRAMES, [[.86, .82, .73], [.70, .54, .40], [.72, .70, .66]], CASTS, BRICKS, PANELS];

const FACADE = /* glsl */`
  float twHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Where a spot on the front (c = bays along, storeys up) lies in the baked layers.
  vec3 twAt(vec2 c, float turn) {
    float style = floor(vTower.y + .5), v = c.y + floor(turn * 4.), layer = style * 2.;
    if (abs(vTower.z - 1.) < .5 && c.y < 2.) { layer += 1.; v = max(c.y, .01); }
    if (vTower.z > 1.5 && vCell.w - c.y < 2.) { layer += 1.; v = min(4. - (vCell.w - c.y), 3.99); }
    return vec3(clamp(c.x, 0., vCell.z) * .25 + floor(turn * 7.) * .5, v * .25, layer);
  }`;

/** The baked sheets, cut into the layers of two array textures. `side` is the size a layer is kept at. */
async function loadFronts(THREE: typeof ThreeTypes, side: number) {
  const pixels = async (name: string) => {
    const image = await new THREE.ImageLoader().loadAsync(`../assets/textures/city/${name}.webp`);
    const canvas = document.createElement("canvas"); canvas.width = side; canvas.height = side * LAYERS;
    const pen = canvas.getContext("2d", { willReadFrequently: true })!, w = image.width / SHEET_COLUMNS, h = image.height / SHEET_ROWS;
    for (let i = 0; i < LAYERS; i++) pen.drawImage(image, i % SHEET_COLUMNS * w, Math.floor(i / SHEET_COLUMNS) * h, w, h, 0, i * side, side, side);
    return pen.getImageData(0, 0, side, side * LAYERS).data;
  };
  const [color, relief] = await Promise.all([pixels("fronts-color"), pixels("fronts-relief")]);
  const front = new Uint8Array(color.length), shape = new Uint8Array(color.length);
  for (let layer = 0; layer < LAYERS; layer++) {
    const [bay, storey] = FRONT_SIZES[layer >> 1] ?? [4, 4], ends = layer % 2 === 1 || layer === LAYERS - 1, top = layer * side * side;
    // A slope, from heights in 1/255ths of two metres.
    const alongX = 2 / 255 * side / (bay * 8), alongY = 2 / 255 * side / (storey * 8);
    for (let y = 0; y < side; y++) {
      const flip = side - 1 - y; // the sheet runs downwards, the texture upwards
      const up = ends ? Math.max(0, flip - 1) : (flip + side - 1) % side, down = ends ? Math.min(side - 1, flip + 1) : (flip + 1) % side;
      for (let x = 0; x < side; x++) {
        const from = (top + flip * side + x) * 4, to = (top + y * side + x) * 4;
        const height = (row: number, column: number) => relief[(top + row * side + column) * 4];
        const sx = (height(flip, (x + 1) % side) - height(flip, (x + side - 1) % side)) * alongX, sy = (height(up, x) - height(down, x)) * alongY;
        front[to] = color[from]; front[to + 1] = color[from + 1]; front[to + 2] = color[from + 2]; front[to + 3] = relief[from];
        shape[to] = 127.5 - 127.5 * Math.max(-1, Math.min(1, sx * .5)); shape[to + 1] = 127.5 - 127.5 * Math.max(-1, Math.min(1, sy * .5));
        shape[to + 2] = relief[from + 1]; shape[to + 3] = relief[from + 2];
      }
    }
  }
  return [layered(THREE, front, side, LAYERS), layered(THREE, shape, side, LAYERS)];
}

function layered(THREE: typeof ThreeTypes, data: Uint8Array<ArrayBuffer>, side: number, layers: number) {
  const texture = new THREE.DataArrayTexture(data, side, side, layers);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true;
  return texture;
}

/** `plain`: the WebGPU path cannot run the shader, so a small printed bay stands in for it. */
export function buildSkyline(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, plain = false) {
  if (scene.getObjectByName("DistantSkyline")) return null;
  const position: number[] = [], normal: number[] = [], wall: number[] = [], cell: number[] = [], tower: number[] = [], tones: number[] = [], index: number[] = [];
  let seed = 1337;
  const dice = (from: number) => () => { from ^= from << 13; from ^= from >>> 17; from ^= from << 5; return (from >>> 0) / 0xffffffff; };
  // Deals the plan of the city: where each tower stands and how big it is. Details have dice of their own.
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 0xffffffff; };

  const shade = createCityShade(THREE);
  /** One upright wall. Whole bays and storeys always fit between its ends. */
  const quad = (ax: number, az: number, bx: number, bz: number, y0: number, ya: number, yb: number, tax: number, taz: number, tbx: number, tbz: number, look: Look) => {
    const len = Math.hypot(bx - ax, bz - az), b = position.length / 3, top = Math.max(ya, yb), nx = -(bz - az) / len, nz = (bx - ax) / len;
    const [bay, storey] = FRONT_SIZES[look.style] ?? [4, 4], corner = look.style === BARE ? 0 : .4;
    const bays = look.style === BARE ? len / bay : Math.max(1, Math.round((len - corner * 2) / bay)), floors = look.style === BARE ? (top - y0) / storey : Math.max(1, Math.round((top - y0) / storey));
    const slip = corner * bays / Math.max(1, len - corner * 2); // the corners stay solid wall
    position.push(ax, y0, az, bx, y0, bz, tbx, yb, tbz, tax, ya, taz);
    for (let k = 0; k < 4; k++) { normal.push(nx, 0, nz); tower.push(look.id, look.style, look.ends); tones.push(...look.tone); }
    wall.push(0, y0, len, top, len, y0, len, top, len, yb, len, top, 0, ya, len, top);
    const up = (y: number) => (y - y0) / (top - y0) * floors;
    cell.push(-slip, 0, bays, floors, bays + slip, 0, bays, floors, bays + slip, up(yb), bays, floors, -slip, up(ya), bays, floors);
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const flat = (corners: number[][], look: Look, up = 1) => {
    const b = position.length / 3;
    for (const [x, y, z] of corners) { position.push(x, y, z); normal.push(0, up, 0); wall.push(0, 0, 0, 0); cell.push(0, 0, 1, 1); tower.push(look.id, look.style, look.ends); tones.push(...look.tone); }
    for (let i = 1; i < corners.length - 1; i++) index.push(b, b + i, b + i + 1);
  };
  const box = (t: Tier, look: Look) => {
    shade.add(t.x, t.z, t.w, t.d, t.y1);
    const x0 = t.x - t.w / 2, x1 = t.x + t.w / 2, z0 = t.z - t.d / 2, z1 = t.z + t.d / 2;
    for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]]) quad(ax, az, bx, bz, t.y0, t.y1, t.y1, ax, az, bx, bz, look);
    flat([[x0, t.y1, z1], [x1, t.y1, z1], [x1, t.y1, z0], [x0, t.y1, z0]], look);
    if (look.ends === PLAIN && t.y0 > 5) flat([[x0, t.y0, z0], [x1, t.y0, z0], [x1, t.y0, z1], [x0, t.y0, z1]], look, -1); // ledges are seen from below
  };
  // A tower on any outline: `top` gives the height of each corner, so a roof can be cut at a slant.
  const prism = (outline: [number, number][], y0: number, top: number[], look: Look, taper = 1) => {
    const n = outline.length, cx = outline.reduce((a, p) => a + p[0], 0) / n, cz = outline.reduce((a, p) => a + p[1], 0) / n;
    const upper = outline.map(([x, z]) => [cx + (x - cx) * taper, cz + (z - cz) * taper]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      quad(outline[i][0], outline[i][1], outline[j][0], outline[j][1], y0, top[i], top[j], upper[i][0], upper[i][1], upper[j][0], upper[j][1], look);
    }
    flat(upper.map(([x, z], i) => [x, top[i], z]), look);
    const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
    shade.add(cx, cz, (Math.max(...xs) - Math.min(...xs)) * .92, (Math.max(...zs) - Math.min(...zs)) * .92, top.reduce((a, y) => a + y, 0) / n);
  };
  const ring = (x: number, z: number, r: number, n = 12): [number, number][] => Array.from({ length: n }, (_, i) => [x + Math.sin(i / n * 2 * Math.PI) * r, z + Math.cos(i / n * 2 * Math.PI) * r]);

  let id = 0;
  const raise = (x: number, z: number, w: number, d: number, h: number, shape: number, style: number, near: boolean) => {
    id++;
    const own = dice(id * 7919 + 13), [, storey] = FRONT_SIZES[style], tone = TONES[style][Math.floor(own() * TONES[style].length)].map((v) => v * (.88 + .2 * own())) as unknown as Tone;
    const masonry = style === PREWAR || style === DECO || style === WORKS, me = id;
    const steel: Tone = [.17, .17, .17], dull: Tone = [tone[0] * .7, tone[1] * .7, tone[2] * .7];
    const trimTone: Tone = masonry ? (style === WORKS ? tone : [.62, .57, .49]) : style === CURTAIN ? [.2, .21, .22] : [tone[0] * .85, tone[1] * .85, tone[2] * .85];
    const tier = (dx: number, dz: number, tw: number, td: number, y0: number, y1: number, ends = 2, front = style, colour = tone) =>
      box({ x: x + dx, z: z + dz, w: tw, d: td, y0, y1 }, { id: me, style: front, tone: colour, ends });
    /** The edge of a roof: a cornice that really stands out on the old ones, a plain coping on the new. */
    const edge = (dx: number, dz: number, tw: number, td: number, y: number) => {
      if (style === PREWAR || style === WORKS) { if (near) tier(dx, dz, tw + .8, td + .8, y - 1.05, y - .75, PLAIN, BARE, trimTone); tier(dx, dz, tw + 1.4, td + 1.4, y - .75, y - .4, PLAIN, BARE, trimTone); tier(dx, dz, tw + .2, td + .2, y - .4, y + .6, BRICKWORK, BARE); tier(dx, dz, tw + .2, td + .2, y + .6, y + .85, PLAIN, BARE, trimTone); }
      else tier(dx, dz, tw + .36, td + .36, y - .25, y + .9, PLAIN, BARE, trimTone);
    };
    const tank = (dx: number, dz: number, y: number) => {
      const wood: Tone = [.21, .15, .10];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tier(dx + i * 1.2, dz + j * 1.2, .2, .2, y, y + 3.4, PLAIN, BARE, steel);
      tier(dx, dz, 3, 3, y + 3.4, y + 3.6, PLAIN, BARE, steel);
      prism(ring(x + dx, z + dz, 1.75), y + 3.6, Array(12).fill(y + 7), { id: me, style: BARE, tone: wood, ends: PLAIN }, .96);
      prism(ring(x + dx, z + dz, 1.95), y + 7, Array(12).fill(y + 8.3), { id: me, style: BARE, tone: [.14, .13, .12], ends: PLAIN }, .06);
    };
    /** What stands on a roof: lift housing, machines behind louvres, cooling towers, ducts, a mast. */
    const roof = (dx: number, dz: number, tw: number, td: number, y: number) => {
      edge(dx, dz, tw, td, y);
      const at = (k: number) => (own() - .5) * k;
      const bx = dx + at(tw * .3), bz = dz + at(td * .3), bw = tw * (.26 + own() * .16), bd = td * (.28 + own() * .16), bh = 3.4 + own() * 2;
      tier(bx, bz, bw, bd, y, y + bh, masonry ? BRICKWORK : LOUVRES, BARE, masonry ? dull : [.75, .75, .74]); tier(bx, bz, bw + .3, bd + .3, y + bh, y + bh + .25, PLAIN, BARE, trimTone);
      tier(bx + bw * .2, bz, 2.2, 2.6, y + bh, y + bh + 2.4, BRICKWORK, BARE, dull);
      for (let i = 0; i < 2; i++) { const s = 1.8 + own() * 1.4, ux = dx + at(tw - 5), uz = dz + at(td - 5); tier(ux, uz, s * 1.4, s, y + .4, y + .4 + s * .8, LOUVRES, BARE, [.8, .8, .79]); prism(ring(x + ux, z + uz, s * .36, 8), y + s * .8, Array(8).fill(y + s * .8 + .8), { id: me, style: BARE, tone: steel, ends: PLAIN }); }
      tier(dx + at(tw * .5), dz + at(td * .5), .5, td * .3, y + .8, y + 1.3, PLAIN, BARE, [.4, .41, .42]);
      if ((masonry || style === RIBBON) && h < 75) tank(dx + (bx > dx ? -1 : 1) * tw * .28, dz + at(td * .4), y);
      if (own() < .6) { const mx = bx - bw * .3, m = 5 + own() * 6; tier(mx, bz, .16, .16, y + bh, y + bh + m, PLAIN, BARE, steel); for (const k of [.55, .75, .9]) tier(mx, bz, 1.3, .06, y + bh + m * k, y + bh + m * k + .06, PLAIN, BARE, steel); }
    };
    const foot = storey * 2;
    if (shape === 5) { // glass: cut corners, a slanted crown or a lantern
      const cut = (tw: number, td: number, c: number): [number, number][] => {
        const a = tw / 2, b = td / 2;
        return [[x - a + c, z + b], [x + a - c, z + b], [x + a, z + b - c], [x + a, z - b + c], [x + a - c, z - b], [x - a + c, z - b], [x - a, z - b + c], [x - a, z + b - c]];
      };
      const level = (y: number) => Array(8).fill(y), corner = Math.min(w, d) * (.12 + .16 * own()), glass: Look = { id: me, style, tone, ends: 0 }, band: Look = { id: me, style: BARE, tone: trimTone, ends: PLAIN };
      const vents: Look = { id: me, style: BARE, tone: [.7, .72, .74], ends: LOUVRES };
      tier(0, 0, w + 2, d + 2, 0, foot, 1); tier(0, 0, w + 2.4, d + 2.4, foot, foot + .5, PLAIN, BARE, trimTone);
      if (me % 2) { // one shaft, its roof cut at a slant
        const drop = 8 + own() * 16, turn = own() < .5 ? 1 : -1, plan = cut(w, d, corner);
        prism(plan, foot, plan.map(([px]) => h - drop * (.5 + turn * (px - x) / w)), glass, .9);
      } else { // two stages and a lantern, with a floor of machines between them
        const waist = h * (.55 + .2 * own());
        prism(cut(w, d, corner), foot, level(waist), glass); prism(cut(w - .5, d - .5, corner), waist, level(waist + 4), vents); prism(cut(w + .5, d + .5, corner), waist + 4, level(waist + 4.6), band);
        prism(cut(w * .78, d * .78, corner), waist + 4.6, level(h), glass); prism(cut(w * .78 + .5, d * .78 + .5, corner), h, level(h + 1), band);
        prism(cut(w * .4, d * .4, corner * .4), h, level(h + 7), vents); tier(0, 0, .7, .7, h + 7, h + 24, PLAIN, BARE, steel);
      }
      return;
    }
    tier(0, 0, w + 1.2, d + 1.2, 0, foot, 1); tier(0, 0, w + 1.7, d + 1.7, foot, foot + .45, PLAIN, BARE, trimTone);
    if (shape === 0) { // stepped back three times, then a mast
      const s = [1, .78, .56, .34], y = [0, .5, .76, .92, 1.04];
      for (let i = 0; i < 4; i++) { tier(0, 0, w * s[i], d * s[i], i ? h * y[i] : foot, h * y[i + 1]); edge(0, 0, w * s[i], d * s[i], h * y[i + 1]); }
      if (h < 60) tank(w * .33, -d * .3, h * .76);
      tier(0, 0, w * .2, d * .2, h * 1.04, h * 1.04 + 4, LOUVRES, BARE, [.8, .78, .72]);
      prism(ring(x, z, w * .1, 8), h * 1.04 + 4, Array(8).fill(h * 1.14), { id: me, style: BARE, tone: trimTone, ends: PLAIN }, .3); tier(0, 0, .4, .4, h * 1.12, h * 1.3, PLAIN, BARE, steel);
    } else if (shape === 1) { // slab with a service core standing proud at one end
      const along = w >= d, tw = along ? w : w * .7, td = along ? d * .7 : d;
      tier(0, 0, tw, td, foot, h);
      tier(along ? w * .5 : 0, along ? 0 : d * .5, along ? 4 : w * .3, along ? d * .3 : 4, 0, h + 5, BRICKWORK, BARE); tier(along ? w * .5 : 0, along ? 0 : d * .5, (along ? 4 : w * .3) + .3, (along ? d * .3 : 4) + .3, h + 5, h + 5.3, PLAIN, BARE, trimTone);
      roof(0, 0, tw, td, h);
    } else if (shape === 2) { // two towers and a bridge
      tier(-w * .28, 0, w * .4, d, foot, h); tier(w * .28, d * .1, w * .4, d * .8, foot, h * .82);
      tier(0, 0, w * .3, d * .3, h * .55, h * .55 + storey * 2, 0);
      roof(-w * .28, 0, w * .4, d, h); roof(w * .28, d * .1, w * .4, d * .8, h * .82);
    } else if (shape === 3) { // cross plan: the corners fall away
      tier(0, 0, w, d * .62, foot, h * .94); edge(0, 0, w, d * .62, h * .94); tier(0, 0, w * .62, d, foot, h * .94 - .2); edge(0, 0, w * .62, d, h * .94 - .2);
      tier(0, 0, w * .5, d * .5, h * .94, h, LOUVRES, BARE, [.8, .8, .78]); roof(0, 0, w * .5, d * .5, h);
    } else { // plain block, with its roofline broken by one lower wing
      tier(-w * .14, 0, w * .72, d, foot, h); tier(w * .32, 0, w * .36, d * .84, foot, h * .66);
      roof(-w * .14, 0, w * .72, d, h); edge(w * .32, 0, w * .36, d * .84, h * .66); if (near && masonry) tank(w * .33, d * .2, h * .66);
    }
  };
  // The plan was dealt when roofs still drew from the same dice: keep every tower where it stands.
  const skip = (shape: number) => { for (let i = 0; i < 17 * [0, 1, 2, 1, 1][shape]; i++) rnd(); };

  // The near ring stands right behind the arena walls (x = +-68, z = -38), its roofs at uneven heights.
  for (let i = 0; i < 7; i++) {
    const shape = [4, 3, 1, 0, 4, 2, 3][i], x = -66 + i * 22;
    raise(x, -56 - rnd() * 5, 15 + rnd() * 5, 13 + rnd() * 4, 24 + ((i * 37) % 5) * 8, shape, [WORKS, FLATS, PREWAR, DECO, RIBBON, PREWAR, PRECAST][i], true); skip(shape);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const shape = [3, 4, 0, 1, 4][(i + (s > 0 ? 1 : 0)) % 5], style = (s < 0 ? [PREWAR, PANEL, DECO, FLATS, WORKS] : [RIBBON, PREWAR, CURTAIN, PRECAST, FLATS])[i];
    raise(s * (85 + rnd() * 5), -24 + i * 30, 14 + rnd() * 4, 19 + rnd() * 5, 22 + ((i * 3 + (s > 0 ? 2 : 0)) % 5) * 8.5, shape, style, true); skip(shape);
  }
  // Then the city proper, thinning into the haze. South of the street it starts behind the district.
  for (let i = 0; i < 74; i++) {
    const a = i / 74 * Math.PI * 2 + rnd() * .07, south = Math.sin(a) > .15;
    const r = south ? 370 + rnd() * 50 : 135 + rnd() * 200;
    const x = Math.cos(a) * r, z = 40 + Math.sin(a) * r, w = 15 + rnd() * 22, d = 15 + rnd() * 20;
    const h = 34 + rnd() * rnd() * 130 + (r > 240 ? 26 : 0), shape = Math.floor(rnd() * 5), pick = Math.floor(rnd() * 5);
    const glass = shape !== 0 && h > 55 && i % 5 < 3;
    if (glass) raise(x, z, Math.min(w, 26), Math.min(d, 26), h, 5, i % 5 === 1 ? PRECAST : CURTAIN, false);
    else raise(x, z, w, d, h, shape, shape === 0 ? [DECO, PREWAR][pick % 2] : (h < 60 ? [PREWAR, WORKS, FLATS, RIBBON, PANEL] : [RIBBON, PREWAR, FLATS, PRECAST, DECO])[pick], false);
    skip(shape);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("wall", new THREE.Float32BufferAttribute(wall, 4));   // metres along, height, width, top
  geometry.setAttribute("cell", new THREE.Float32BufferAttribute(cell, 4));   // bays along, storeys up, how many of each
  geometry.setAttribute("tower", new THREE.Float32BufferAttribute(tower, 3)); // id, kind of front, ends
  geometry.setAttribute("tone", new THREE.Float32BufferAttribute(tones, 3));
  geometry.setIndex(index);

  const material = new THREE.MeshStandardMaterial({ color: plain ? 0xb9b4aa : 0xffffff, roughness: .86, metalness: 0 });
  material.name = "Skyline";
  if (plain) {
    const bay = document.createElement("canvas"); bay.width = bay.height = 64;
    const g = bay.getContext("2d")!;
    g.fillStyle = "#d8d3c8"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#3a4650"; g.fillRect(17, 14, 30, 35); g.fillStyle = "#efeade"; g.fillRect(15, 49, 34, 3);
    const map = new THREE.CanvasTexture(bay); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const uv = new Float32Array(position.length / 3 * 2);
    for (let i = 0; i < uv.length / 2; i++) if (tower[i * 3 + 1] !== BARE && normal[i * 3 + 1] < .5) { uv[i * 2] = cell[i * 4]; uv[i * 2 + 1] = cell[i * 4 + 1]; }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    material.map = map;
  }
  const environment = (window as any).RoomBreachEnvironment, arena = environment.atmoGLSL, air = environment.atmo.air;
  // Until the sheets have arrived: grey wall, no relief.
  const uFront = { value: layered(THREE, new Uint8Array([200, 200, 200, 64]), 1, 1) }, uShape = { value: layered(THREE, new Uint8Array([128, 128, 0, 255]), 1, 1) };
  const ready = plain ? Promise.resolve() : loadFronts(THREE, (window as any).__rbLite ? 256 : 512)
    .then(([front, shape]) => { uFront.value.dispose(); uShape.value.dispose(); uFront.value = front; uShape.value = shape; })
    .catch((error) => console.warn("[skyline] the city's fronts did not load", error));
  material.customProgramCacheKey = () => "skyline-v4";
  material.onBeforeCompile = (shader) => {
    arena.use(shader);
    Object.assign(shader.uniforms, { rbAirMid: air.mid, rbAirZenith: air.zenith, rbAirSun: air.sun, uCity: { value: shade.texture }, uCityBox: { value: shade.box }, uFront, uShape });
    shader.vertexShader = "attribute vec4 wall, cell; attribute vec3 tower, tone;\nvarying vec4 vWall, vCell; varying vec3 vTower, vTone, vTwPos, vTwNormal;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWall = wall; vCell = cell; vTower = tower; vTone = tone; vTwPos = position; vTwNormal = normal;");
    shader.fragmentShader = `#define RB_CITY_AIR\nprecision highp sampler2DArray;\nuniform vec4 rbAirMid, rbAirZenith, rbAirSun, uCityBox; uniform sampler2D uCity; uniform sampler2DArray uFront, uShape;
varying vec4 vWall, vCell; varying vec3 vTower, vTone, vTwPos, vTwNormal;\n${arena.lines}\n${FACADE}\n` + shader.fragmentShader
      .replace("#include <map_fragment>", `
        float twId = floor(vTower.x + .5), twGlass = 0., twBlur = 1., twSun = 1., twLit = 1., twBlind = 0.;
        vec2 twCell = vec2(0.), twBump = vec2(0.), twSpot = vCell.xy;
        vec3 twN = vTwNormal, twT = vec3(vTwNormal.z, 0., -vTwNormal.x);
        bool twFront = vTower.y < 7.5 && vTwNormal.y < .5;
        diffuseColor.rgb = vTone * .8;
        float stain = twHash(vec2(floor(vWall.x * 1.3), twId)) * smoothstep(5., 0., vWall.w - vWall.y);
        if (vTwNormal.y > .5) diffuseColor.rgb = vec3(.13) * (.8 + .4 * twHash(floor(vTwPos.xz * .4)));
        else if (twFront) {
          vec2 cells = vec2(vCell.z / max(vWall.z - .8, 1.), 0.);                 // bays and storeys to the metre
          vec2 gx = dFdx(vCell.xy), gy = dFdy(vCell.xy), mx = vec2(dFdx(vWall.x), dFdy(vWall.x)), my = vec2(dFdx(vWall.y), dFdy(vWall.y));
          float foot = length(mx) + length(my);                                   // metres of wall in a pixel
          cells.y = (abs(gx.y) + abs(gy.y)) / max(abs(my.x) + abs(my.y), 1e-5); 
          float turn = twHash(vec2(twId, 5.));
          vec3 V = normalize(vTwPos - cameraPosition);
          vec2 slide = vec2(dot(V, twT), V.y) / max(-dot(V, vTwNormal), .16);
          #define TW_READ(tex, c) textureGrad(tex, twAt(c, turn), gx * .25, gy * .25)
          // Heights are read from one plain level of the picture: the walks below ask for many of them.
          float level = log2(max(.5 * (length(gx) + length(gy)) * .25 * float(textureSize(uFront, 0).x), 1.));
          #define TW_HEIGHT(c) (textureLod(uFront, twAt(c, turn), level).a * 2. - .5)
          float high = 0., most = abs(vTower.y - 2.) < .5 ? 1.3 : .4;
          if (foot < .16) {
            // Close enough to look into it: walk the eye's ray in from the front of the balconies to the wall.
            float walk = most > 1. ? 9. : 5., stride = (most + .45) / walk, last = most, lastGap = 0.; high = most;
            for (float i = 0.; i < walk; i++) {
              float there = TW_HEIGHT(vCell.xy - slide * high * cells), gap = there - high;
              if (gap >= 0.) { high = mix(high, last, gap / max(gap - lastGap, 1e-4)); break; }
              last = high; lastGap = gap; high -= stride;
            }
            twSpot = vCell.xy - slide * high * cells;
          }
          vec4 front = TW_READ(uFront, twSpot), shape = TW_READ(uShape, twSpot);
          float here = front.a * 2. - .5;
          twGlass = shape.b; twBump = (shape.rg * 2. - 1.) * 2.;
          twBlur = smoothstep(.3, .9, max(length(gx), length(gy)));
          // The sun's shadow of every ledge, pier and balcony on the wall behind it.
          vec3 S = rbAirSun.xyz; float out_ = dot(S, vTwNormal);
          twLit = smoothstep(-2.5, 2.5, vTwPos.y - texture2D(uCity, (vTwPos.xz + vTwNormal.xz * 3.4 - uCityBox.xy) / uCityBox.zw).r * 200.);
          if (out_ > .01 && twLit > .01 && foot < .5) {
            vec2 lean = vec2(dot(S, twT), S.y) / max(out_, .12) * cells; float hid = 0.;
            for (float i = 0.; i < 4.; i++) {
              float up = most * (.12 + .28 * i);
              hid = max(hid, smoothstep(.0, .1, TW_HEIGHT(twSpot + lean * up) - here - up));
            }
            // The cornice itself is real geometry, a stride out from the wall.
            float eave = vTower.y < .5 || vTower.y > 5.5 && vTower.y < 6.5 ? .7 : .18, below = vWall.w - .75 - vWall.y;
            hid = max(hid, step(1.5, vTower.z) * (1. - smoothstep(-.1, .12, below - min(eave * S.y / max(out_, .12), 4.))));
            twSun = 1. - hid;
          }
          // Which window this is: some bays hold two, the bands of the office block three.
          float split = vTower.y < .5 ? 2. - mod(floor(twSpot.x), 2.) : vTower.y < 3.5 ? 2. : vTower.y < 4.5 ? 3. : vTower.y < 5.5 ? 2. : 1.;
          twCell = vec2(floor(twSpot.x) * 3. + floor(fract(twSpot.x) * split), floor(twSpot.y) + floor(turn * 4.));
          vec3 paint = front.rgb * front.rgb;
          diffuseColor.rgb = paint * mix(vec3(1.), vTone, shape.a) * (1. - .2 * stain) * mix(.72, 1., smoothstep(0., 12., vWall.y));
          diffuseColor.rgb *= .94 + .1 * twHash(vec2(floor(twSpot.x * .25), floor(twSpot.y / 6.) + twId)); // cleaned and mended at different times
          // Behind the glass: a dark room, or a blind pulled some of the way down.
          float who = twHash(twCell.yx * 1.3 + twId), office = step(2.5, vTower.y) * step(vTower.y, 5.5);
          float drawn = who < .42 - .14 * office ? .18 + .62 * twHash(twCell + 11.) : 0.;
          twBlind = mix(step(.86 - drawn * .72, fract(twSpot.y)), .22, twBlur) * step(.1, drawn + twBlur) * step(1.99, twSpot.y);
          vec3 cloth = mix(vec3(.36, .33, .27), vec3(.27, .28, .28), office) * (.75 + .5 * twHash(twCell + 23.));
          vec3 pane = mix(vec3(.022, .028, .033), vec3(.05, .06, .065), twHash(twCell + 3.));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pane, cloth * .62, twBlind), twGlass);
        } else if (vTower.z < 1.5) {
          float vents = step(.5, vTower.z); vec2 at = vec2(vWall.x / 16., fract(vWall.y / 8.) * .496 + .002 + .5 * vents), gx = dFdx(vWall.xy / 16.), gy = dFdy(vWall.xy / 16.);
          vec4 front = textureGrad(uFront, vec3(at, 16.), gx, gy), shape = textureGrad(uShape, vec3(at, 16.), gx, gy);
          twBump = (shape.rg * 2. - 1.) * 2.;
          diffuseColor.rgb = front.rgb * front.rgb * mix(vec3(1.), vTone, max(shape.a, vents)) * (1. - .3 * stain);
        } else diffuseColor.rgb = vTone * .78 * (1. - .25 * stain);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .1, twGlass);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .3, twGlass * (1. - .7 * twBlind));")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        {
          // Towers stand in each other's shadow, and the streets between them see little sky.
          vec2 city = texture2D(uCity, (vTwPos.xz + vTwNormal.xz * 3.4 - uCityBox.xy) / uCityBox.zw).rg * 200.;
          float sunlit = smoothstep(-2.5, 2.5, vTwPos.y - city.r) * twSun;
          float open = mix(.34, 1., smoothstep(0., 1., max(vTwPos.y, 0.) / (city.g * 1.5 + 8.)));
          reflectedLight.directDiffuse *= sunlit; reflectedLight.directSpecular *= sunlit;
          reflectedLight.indirectDiffuse *= open * (vTwNormal.y < -.5 ? 2.2 : 1.); // light comes up off the wall under a ledge
          // Glass mirrors the rest of the city low down and only the sky higher up.
          vec3 out3 = reflect(normalize(vTwPos - cameraPosition), normalize(vTwNormal + vec3(twHash(twCell + twId) - .5, twHash(twCell.yx + twId) - .5, twHash(twCell + 7.) - .5) * .05 * (1. - twBlur)));
          float line = .05 + .3 * twHash(vec2(floor(atan(out3.z, out3.x) * 14.), 3.)) * smoothstep(120., 0., vTwPos.y);
          reflectedLight.indirectSpecular *= mix(open, mix(.3, 1.15, smoothstep(line - .03, line + .03, out3.y)), twGlass);
        }`)
      // The relief turns the wall's normal; and no two panes hang quite true, so the sky breaks up from window to window.
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(vTwNormal + twT * twBump.x * (1. - twGlass) + vec3(0., twBump.y * (1. - twGlass), 0.), 0.)).xyz
          + (vec3(twHash(twCell + twId), twHash(twCell.yx + twId + 5.), 0.) - vec3(.5, .5, 0.)) * .09 * twGlass * (1. - twBlur));`)
      .replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        if (twFront) {
          // Night: offices leave whole floors on, homes one room here and there, shops their windows.
          float home = 1. - step(2.5, vTower.y) * step(vTower.y, 5.5), h = twHash(twCell + twId * 3.1), whole = step(.84, twHash(vec2(twCell.y, twId + 3.))) * (1. - home);
          vec3 lamp = mix(vec3(1., .64, .34), mix(vec3(1., .86, .66), vec3(.66, .86, 1.), step(.6, twHash(vec2(twCell.y, twId)))), max(1. - home, step(.9, twHash(twCell.yx + twId))));
          float shop = step(twSpot.y, 1.2) * step(.5, vTower.z) * step(vTower.z, 1.5);
          float on = mix(max(max(step(.8 - .06 * home, h), whole * step(.2, h)), shop * step(.3, h)), .3, twBlur * .8);
          float room = mix(.45 + .8 * smoothstep(.25, .85, fract(twSpot.y)), 1., twBlur) * mix(1., .6, twBlind); // the ceiling is what you see from below
          totalEmissiveRadiance += lamp * twGlass * on * room * rbState.w * rbState.w * (.2 + .95 * twHash(twCell + 41.));
          float edge = step(min(vWall.x, vWall.z - vWall.x), .22 + fwidth(vWall.x)) * step(.62, twHash(vec2(twId, 9.)));
          totalEmissiveRadiance += rbLines.rgb * rbLines.w * edge * rbState.w * (.9 + 5. * pow(fract(vWall.y * .011 - rbState.z * .13 + twId * .37), 18.));
        } else if (vTwPos.y > 70. && abs(vTwNormal.y) < .5) {
          totalEmissiveRadiance += vec3(1., .08, .05) * step(.6, sin(rbState.z * 2.4 + twId)) * step(vWall.w - vWall.y, 1.2) * step(vWall.z, .8) * 3. * rbState.w; // aircraft lamps
        }`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.hides = true; // see skipHiddenSurfaces
  mesh.userData.ready = ready;
  mesh.name = "DistantSkyline"; mesh.frustumCulled = false; mesh.receiveShadow = false; // it has its own, city_shade.ts
  mesh.castShadow = true; // on the map: a low sun must not shine through the towers
  mesh.userData.shades = shade.blocks;
  shade.finish();
  if (!plain) mesh.onBeforeRender = () => shade.follow(air.sun.value);
  scene.add(mesh);
  return mesh;
}
