// The city around the arena: every tower in one mesh and one draw. Shapes are stacked tiers (setbacks,
// slabs, twins, spires); the fronts are drawn in the shader with the window reveals worked out from the
// view angle, so a flat wall reads as having depth as you move. Nobody can reach these buildings.
import type * as ThreeTypes from "three";
import { createCityShade } from "./city_shade";

type Tier = { x: number; z: number; w: number; d: number; y0: number; y1: number };

const FACADE = /* glsl */`
  float twHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Where the glass is in one bay: x = glass (0..1), y = shade inside the reveal, z = slab line, w = id.
  vec4 twBay(vec2 p, vec3 view, float kind, out vec2 id, out float blur) {
    vec2 cell = kind < .5 ? vec2(3.1, 3.5) : kind < 1.5 ? vec2(6.4, 3.7) : kind < 2.5 ? vec2(1.7, 3.8) : kind < 3.5 ? vec2(2.3, 3.6) : kind < 4.5 ? vec2(4.4, 3.3) : vec2(1.55, 3.9);
    vec4 box = kind < .5 ? vec4(.27, .24, .73, .78) : kind < 1.5 ? vec4(.03, .30, .97, .78) : kind < 2.5 ? vec4(.05, .05, .95, .95) : kind < 3.5 ? vec4(.24, .08, .82, .92) : kind < 4.5 ? vec4(.12, .10, .88, .84) : vec4(.05, .22, .95, .97);
    float deep = kind < .5 ? .38 : kind < 1.5 ? .30 : kind < 2.5 ? .10 : kind < 3.5 ? .60 : kind < 4.5 ? 1.1 : .06;
    vec2 g = p / cell, aa = fwidth(g) + 1e-4, f = fract(g);
    id = floor(g); blur = smoothstep(.25, .8, max(aa.x, aa.y));
    vec2 lo = smoothstep(box.xy - aa, box.xy + aa, f), hi = smoothstep(box.zw + aa, box.zw - aa, f);
    float open = lo.x * lo.y * hi.x * hi.y;
    // Follow the eye to the back of the reveal: if it lands outside the opening we see the side of it.
    vec2 q = f + view.xy / max(view.z, .12) * deep / cell;
    vec2 lo2 = smoothstep(box.xy - aa, box.xy + aa, q), hi2 = smoothstep(box.zw + aa, box.zw - aa, q);
    float back = lo2.x * lo2.y * hi2.x * hi2.y;
    float area = (box.z - box.x) * (box.w - box.y);
    return vec4(mix(open * back, area * .85, blur), mix(open * (1. - back), area * .15, blur), (1. - smoothstep(.02, .05 + aa.y, abs(f.y - .02))) * (1. - blur), 0.);
  }`;

/** `plain`: the WebGPU path cannot run the shader, so a small printed bay stands in for it. */
export function buildSkyline(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, plain = false) {
  if (scene.getObjectByName("DistantSkyline")) return null;
  const position: number[] = [], normal: number[] = [], wall: number[] = [], tower: number[] = [], index: number[] = [];
  let seed = 1337;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 0xffffffff; };

  const shade = createCityShade(THREE);
  let measuring = false; // true while a tower is only being dealt, not built
  const box = (t: Tier, id: number, kind: number) => {
    if (measuring) return;
    shade.add(t.x, t.z, t.w, t.d, t.y1);
    // Near towers share one draw with their sun fins and projecting slab edges.
    if (id <= 17 && kind < 8 && t.y1 - t.y0 > 12 && t.w > 6 && t.d > 6) {
      const bottom = Math.max(t.y0, 6.5);
      const side = id > 7;
      const span = side ? t.d : t.w;
      const depth = side ? t.w : t.d;
      const trim = (u: number, width: number, projection: number, y0: number, y1: number) => {
        const offset = (side ? -Math.sign(t.x) : 1) * (depth / 2 + projection / 2 - .04);
        box({ x: t.x + (side ? offset : u), z: t.z + (side ? u : offset),
              w: side ? projection : width, d: side ? width : projection, y0, y1 }, id, 9);
      };
      if (kind === 3 || kind === 2) {
        const bays = Math.max(3, Math.round(span / 2.4));
        for (let i = 1; i < bays; i++) trim(span * (i / bays - .5), .23, .72, bottom, t.y1);
      } else {
        const interval = kind === 0 ? 7 : kind === 1 ? 3.7 : 6.6;
        for (let y = bottom + interval; y < t.y1 - 1; y += interval)
          trim(0, span + .36, kind === 4 ? 1.24 : .68, y, y + .32);
      }
    }
    const x0 = t.x - t.w / 2, x1 = t.x + t.w / 2, z0 = t.z - t.d / 2, z1 = t.z + t.d / 2;
    const sides: [number, number, number, number, number, number, number][] = [
      [x0, z1, x1, z1, 0, 1, t.w], [x1, z1, x1, z0, 1, 0, t.d], [x1, z0, x0, z0, 0, -1, t.w], [x0, z0, x0, z1, -1, 0, t.d]];
    for (const [ax, az, bx, bz, nx, nz, len] of sides) {
      const b = position.length / 3;
      position.push(ax, t.y0, az, bx, t.y0, bz, bx, t.y1, bz, ax, t.y1, az);
      for (let i = 0; i < 4; i++) { normal.push(nx, 0, nz); tower.push(id, kind); }
      wall.push(0, t.y0, len, t.y1, len, t.y0, len, t.y1, len, t.y1, len, t.y1, 0, t.y1, len, t.y1);
      index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const b = position.length / 3;
    position.push(x0, t.y1, z1, x1, t.y1, z1, x1, t.y1, z0, x0, t.y1, z0);
    for (let i = 0; i < 4; i++) { normal.push(0, 1, 0); wall.push(0, 0, 0, 0); tower.push(id, kind); }
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  // A tower on any outline: `top` gives the height of each corner, so a roof can be cut at a slant.
  const prism = (outline: [number, number][], y0: number, top: number[], id: number, kind: number, taper = 1) => {
    const n = outline.length, cx = outline.reduce((a, p) => a + p[0], 0) / n, cz = outline.reduce((a, p) => a + p[1], 0) / n;
    const upper = outline.map(([x, z]) => [cx + (x - cx) * taper, cz + (z - cz) * taper]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [ax, az] = outline[i], [bx, bz] = outline[j], len = Math.hypot(bx - ax, bz - az), b = position.length / 3;
      const nx = -(bz - az) / len, nz = (bx - ax) / len, peak = Math.max(top[i], top[j]);
      position.push(ax, y0, az, bx, y0, bz, upper[j][0], top[j], upper[j][1], upper[i][0], top[i], upper[i][1]);
      for (let k = 0; k < 4; k++) { normal.push(nx, 0, nz); tower.push(id, kind); }
      wall.push(0, y0, len, peak, len, y0, len, peak, len, top[j], len, peak, 0, top[i], len, peak);
      index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const b = position.length / 3;
    upper.forEach(([x, z], i) => { position.push(x, top[i], z); normal.push(0, 1, 0); wall.push(0, 0, 0, 0); tower.push(id, kind); });
    for (let i = 1; i < n - 1; i++) index.push(b, b + i, b + i + 1);
    const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
    shade.add(cx, cz, (Math.max(...xs) - Math.min(...xs)) * .92, (Math.max(...zs) - Math.min(...zs)) * .92, top.reduce((a, y) => a + y, 0) / n);
  };
  const BLANK = 9; // machinery, parapets, masts: no windows
  let id = 0;
  const GLASS = 5;
  /** The far city's glass towers: cut corners, slanted crowns and slim shafts, in place of plain boxes. */
  const raiseGlass = (x: number, z: number, w: number, d: number, h: number, id: number) => {
    const cut = (tw: number, td: number, c: number): [number, number][] => {
      const a = tw / 2, b = td / 2;
      return [[x - a + c, z + b], [x + a - c, z + b], [x + a, z + b - c], [x + a, z - b + c], [x + a - c, z - b], [x - a + c, z - b], [x - a, z - b + c], [x - a, z + b - c]];
    };
    const level = (y: number) => Array(8).fill(y), corner = Math.min(w, d) * (.12 + .16 * rnd());
    box({ x, z, w: w + 2, d: d + 2, y0: -1, y1: 8 }, id, 1);
    if (id % 2) { // one shaft, its roof cut at a slant
      const drop = 8 + rnd() * 16, turn = rnd() < .5 ? 1 : -1, foot = cut(w, d, corner);
      prism(foot, 8, foot.map(([px]) => h - drop * (.5 + turn * (px - x) / w)), id, GLASS, .9);
    } else { // two stages and a lantern
      const waist = h * (.55 + .2 * rnd());
      prism(cut(w, d, corner), 8, level(waist), id, GLASS); prism(cut(w + .9, d + .9, corner), waist - .3, level(waist + 1), id, BLANK);
      prism(cut(w * .78, d * .78, corner), waist, level(h), id, GLASS); prism(cut(w * .78 + .8, d * .78 + .8, corner), h - .3, level(h + 1), id, BLANK);
      prism(cut(w * .4, d * .4, corner * .4), h, level(h + 7), id, BLANK); box({ x, z, w: .7, d: .7, y0: h + 7, y1: h + 24 }, id, BLANK);
    }
  };
  const raise = (x: number, z: number, w: number, d: number, h: number, shape: number, kind: number) => {
    id++;
    const tier = (dx: number, dz: number, tw: number, td: number, y0: number, y1: number, k = kind) => box({ x: x + dx, z: z + dz, w: tw, d: td, y0, y1 }, id, k);
    const crown = (dx: number, dz: number, tw: number, td: number, y: number) => {
      tier(dx, dz, tw + .7, td + .7, y, y + 1.1, BLANK);
      tier(dx + (rnd() - .5) * tw * .3, dz + (rnd() - .5) * td * .3, tw * (.3 + rnd() * .25), td * (.3 + rnd() * .25), y, y + 4 + rnd() * 3, BLANK);
      for (let i = 0; i < 3; i++) { const s = 1.4 + rnd() * 2.4; tier(dx + (rnd() - .5) * (tw - 4), dz + (rnd() - .5) * (td - 4), s, s * .8, y, y + 1.8 + rnd() * 1.8, BLANK); }
    };
    tier(0, 0, w + 1.2, d + 1.2, -1, 5.5, 1); tier(0, 0, w + 1.8, d + 1.8, 5.5, 6.4, BLANK); // podium
    if (shape === 0) { // stepped back three times, then a mast
      const s = [1, .78, .56, .34], y = [0, .5, .76, .92, 1.04];
      for (let i = 0; i < 4; i++) { tier(0, 0, w * s[i], d * s[i], h * y[i], h * y[i + 1]); tier(0, 0, w * s[i] + .8, d * s[i] + .8, h * y[i + 1] - .2, h * y[i + 1] + .9, BLANK); }
      tier(0, 0, 1.6, 1.6, h * 1.04, h * 1.14, BLANK); tier(0, 0, .5, .5, h * 1.14, h * 1.3, BLANK);
    } else if (shape === 1) { // slab with a service core standing proud at one end
      const along = w >= d;
      tier(0, 0, along ? w : w * .7, along ? d * .7 : d, 0, h);
      tier(along ? w * .5 : 0, along ? 0 : d * .5, along ? 5 : w * .4, along ? d * .4 : 5, 0, h + 6, BLANK);
      crown(0, 0, along ? w : w * .7, along ? d * .7 : d, h);
    } else if (shape === 2) { // two towers and a bridge
      tier(-w * .28, 0, w * .4, d, 0, h); tier(w * .28, d * .1, w * .4, d * .8, 0, h * .82);
      tier(0, 0, w * .3, d * .3, h * .55, h * .55 + 7, 1);
      crown(-w * .28, 0, w * .4, d, h); crown(w * .28, d * .1, w * .4, d * .8, h * .82);
    } else if (shape === 3) { // cross plan: the corners fall away
      tier(0, 0, w, d * .62, 0, h * .94); tier(0, 0, w * .62, d, 0, h * .94); tier(0, 0, w * .6, d * .6, h * .94, h);
      crown(0, 0, w * .6, d * .6, h);
    } else { // plain block, with its roofline broken by one lower wing
      tier(-w * .14, 0, w * .72, d, 0, h); tier(w * .32, 0, w * .36, d * .84, 0, h * .66);
      crown(-w * .14, 0, w * .72, d, h); tier(w * .32, 0, w * .36 + .7, d * .84 + .7, h * .66, h * .66 + 1, BLANK);
    }
  };

  // The near ring stands right behind the arena walls (x = +-68, z = -38), its roofs at uneven heights.
  for (let i = 0; i < 7; i++) raise(-66 + i * 22, -56 - rnd() * 5, 15 + rnd() * 5, 13 + rnd() * 4, 24 + ((i * 37) % 5) * 8, [4, 3, 1, 0, 4, 2, 3][i], [0, 3, 4, 2, 0, 1, 3][i]);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) raise(s * (85 + rnd() * 5), -24 + i * 30, 14 + rnd() * 4, 19 + rnd() * 5, 22 + ((i * 3 + (s > 0 ? 2 : 0)) % 5) * 8.5, [3, 4, 0, 1, 4][(i + (s > 0 ? 1 : 0)) % 5], [4, 0, 3, 2, 1][(i * 2 + (s > 0 ? 1 : 0)) % 5]);
  // Then the city proper, thinning into the haze. South of the street it starts behind the district.
  for (let i = 0; i < 74; i++) {
    const a = i / 74 * Math.PI * 2 + rnd() * .07, south = Math.sin(a) > .15;
    const r = south ? 370 + rnd() * 50 : 135 + rnd() * 200;
    const x = Math.cos(a) * r, z = 40 + Math.sin(a) * r, w = 15 + rnd() * 22, d = 15 + rnd() * 20;
    const h = 34 + rnd() * rnd() * 130 + (r > 240 ? 26 : 0), shape = Math.floor(rnd() * 5), kind = Math.floor(rnd() * 5);
    const dealt = seed, glass = shape !== 0 && h > 55 && i % 5 < 3;
    measuring = glass; raise(x, z, w, d, h, shape, kind); measuring = false;
    if (glass) { const next = seed; seed = dealt; raiseGlass(x, z, Math.min(w, 26), Math.min(d, 26), h, id); seed = next; } // the rest of the city stays where it was
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("wall", new THREE.Float32BufferAttribute(wall, 4));   // metres along, height, width, top
  geometry.setAttribute("tower", new THREE.Float32BufferAttribute(tower, 2)); // id, kind of front
  geometry.setIndex(index);

  const material = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: .82, metalness: 0 });
  material.name = "Skyline";
  if (plain) {
    const bay = document.createElement("canvas"); bay.width = bay.height = 64;
    const g = bay.getContext("2d")!;
    g.fillStyle = "#d8d3c8"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#3a4650"; g.fillRect(17, 14, 30, 35); g.fillStyle = "#efeade"; g.fillRect(15, 49, 34, 3);
    const map = new THREE.CanvasTexture(bay); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const uv = new Float32Array(position.length / 3 * 2);
    for (let i = 0; i < uv.length / 2; i++) if (tower[i * 2 + 1] < BLANK && normal[i * 3 + 1] < .5) { uv[i * 2] = wall[i * 4] / 3.1; uv[i * 2 + 1] = wall[i * 4 + 1] / 3.5; }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    material.map = map;
  }
  const environment = (window as any).RoomBreachEnvironment, arena = environment.atmoGLSL, air = environment.atmo.air;
  material.customProgramCacheKey = () => "skyline-v3";
  material.onBeforeCompile = (shader) => {
    arena.use(shader);
    shader.uniforms.rbAirMid = air.mid; shader.uniforms.rbAirZenith = air.zenith;
    shader.uniforms.uCity = { value: shade.texture }; shader.uniforms.uCityBox = { value: shade.box };
    shader.vertexShader = "attribute vec4 wall; attribute vec2 tower;\nvarying vec4 vWall; varying vec2 vTower; varying vec3 vTwPos, vTwNormal;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vWall = wall; vTower = tower; vTwPos = position; vTwNormal = normal;");
    shader.fragmentShader = `#define RB_CITY_AIR\nuniform vec4 rbAirMid, rbAirZenith, uCityBox; uniform sampler2D uCity;\nvarying vec4 vWall; varying vec2 vTower; varying vec3 vTwPos, vTwNormal;\n${arena.lines}\n${FACADE}\n` + shader.fragmentShader
      .replace("#include <map_fragment>", `
        float twId = floor(vTower.x + .5), twGlass = 0., twBlur = 1.;
        vec2 twCell = vec2(0.);
        vec3 twTone = twId < .5 ? vec3(1.) : mix(mix(vec3(.46, .36, .30), vec3(.68, .62, .53), step(.35, twHash(vec2(twId, 1.)))), vec3(.38, .41, .44), step(.7, twHash(vec2(twId, 2.))));
        twTone *= .72 + .38 * twHash(vec2(twId, 4.));
        bool glassy = vTower.y > 4.5 && vTower.y < 8.;
        if (glassy) twTone = mix(vec3(.30, .33, .36), vec3(.36, .31, .27), step(.6, twHash(vec2(twId, 6.))));
        if (vTwNormal.y > .5) diffuseColor.rgb = vec3(.13);
        else if (vTower.y > 8.) diffuseColor.rgb = twTone * .62;
        else {
          vec3 V = normalize(vTwPos - cameraPosition), T = vec3(vTwNormal.z, 0., -vTwNormal.x);
          float rim = min(vWall.x, vWall.z - vWall.x);
          vec4 bay = twBay(vec2(vWall.x - vWall.z * .5, vWall.y + twId * .37), vec3(dot(V, T), V.y, -dot(V, vTwNormal)), vTower.y, twCell, twBlur);
          float solid = smoothstep(.7, .8, rim) * smoothstep(1.4, 1.6, vWall.w - vWall.y);  // corners and the top course stay wall
          // What still reads from a kilometre away: piers, plant floors with louvres, a heavier top.
          float unit = glassy ? 9.3 : 6. * (vTower.y < .5 ? 3.1 : vTower.y < 1.5 ? 3.2 : 2.3);
          float along = abs(fract((vWall.x - vWall.z * .5) / unit + .5) - .5) * unit, wide = fwidth(vWall.x);
          float pier = glassy ? 0. : 1. - smoothstep(.55 - wide, .75 + wide, along);
          float storeys = 44. + 30. * twHash(vec2(twId, 11.)), up = mod(vWall.y - 12., storeys);
          float plant = step(24., vWall.y) * smoothstep(0., .3 + wide, up) * smoothstep(5.2 + wide, 4.9, up) * step(16., vWall.w - vWall.y);
          solid *= (1. - pier) * (1. - plant);
          twGlass = bay.x * solid;
          float streak = twHash(vec2(floor(vWall.x * 1.3), twId)) * smoothstep(9., 0., vWall.w - vWall.y);
          vec3 stone = twTone * (.93 + .1 * twHash(twCell + twId)) * (1. - .22 * streak) * (1. - .3 * bay.z);
          stone *= mix(.72, 1., smoothstep(0., 14., vWall.y)) * (1. + .14 * pier);
          stone *= .95 + .09 * twHash(vec2(floor(vWall.x / unit + .5), floor(vWall.y / 22.) + twId)); // cast and cleaned at different times
          stone = mix(stone, stone * (.34 + .3 * step(.5, fract(vWall.y * 1.4)) * (1. - smoothstep(.2, .5, wide))), plant);
          diffuseColor.rgb = mix(stone, stone * .34, bay.y * solid);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.035, .05, .065), vec3(.08, .11, .13), twHash(twCell + 3.)), twGlass);
          // Blinds: the pale squares that make a wall of windows look lived in.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .28, .25), twGlass * step(glassy ? .86 : .74, twHash(twCell.yx * 1.3 + twId)) * (1. - twBlur) * .7);
          // Close by: glazing bars, blinds half down, and the joints of the cladding.
          float near = 1. - smoothstep(.02, .07, fwidth(vWall.x) + fwidth(vWall.y));
          if (near > 0.) {
            vec2 m = abs(fract(vec2(vWall.x - vWall.z * .5, vWall.y + twId * .37) / vec2(1.55, 1.8) + .5) - .5) * vec2(1.55, 1.8);
            float bar = step(min(m.x, m.y), .045), blind = step(.62, twHash(twCell.yx + twId * 1.7));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(.42, .40, .36), min(1., blind * .55 + .45 * bar)), twGlass * near);
            vec2 j = abs(fract(vWall.xy / vec2(1.6, 1.2)) - .5); float joint = smoothstep(.485, .495, max(j.x, j.y));
            diffuseColor.rgb *= 1. - .16 * joint * (1. - twGlass) * near;
          }
        }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .13, twGlass);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .35, twGlass);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        {
          // Towers stand in each other's shadow, and the streets between them see little sky.
          vec2 city = texture2D(uCity, (vTwPos.xz + vTwNormal.xz * 3.4 - uCityBox.xy) / uCityBox.zw).rg * 200.;
          float sunlit = smoothstep(-2.5, 2.5, vTwPos.y - city.r);
          float open = mix(.34, 1., smoothstep(0., 1., max(vTwPos.y, 0.) / (city.g * 1.5 + 8.)));
          reflectedLight.directDiffuse *= sunlit; reflectedLight.directSpecular *= sunlit;
          reflectedLight.indirectDiffuse *= open;
          // Glass mirrors the rest of the city low down and only the sky higher up.
          vec3 out3 = reflect(normalize(vTwPos - cameraPosition), normalize(vTwNormal + vec3(twHash(twCell + twId) - .5, twHash(twCell.yx + twId) - .5, twHash(twCell + 7.) - .5) * .05 * (1. - twBlur)));
          float line = .05 + .3 * twHash(vec2(floor(atan(out3.z, out3.x) * 14.), 3.)) * smoothstep(120., 0., vTwPos.y);
          reflectedLight.indirectSpecular *= mix(open, mix(.3, 1.15, smoothstep(line - .03, line + .03, out3.y)), twGlass);
        }`)
      // No two panes hang quite true: the sky breaks up from window to window.
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        normal = normalize(normal + (vec3(twHash(twCell + twId), twHash(twCell.yx + twId + 5.), 0.) - vec3(.5, .5, 0.)) * .09 * twGlass * (1. - twBlur));`)
      .replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        if (vTower.y < 8. && vTwNormal.y < .5) {
          float h = twHash(twCell + twId * 3.1), whole = step(.86, twHash(vec2(twCell.y, twId + 3.)));
          vec3 lamp = mix(vec3(1., .66, .34), vec3(.55, .86, 1.), step(.74, twHash(twCell.yx + twId)));
          float on = mix(max(step(.8, h), whole * step(.25, h)), .24, twBlur * .8);
          totalEmissiveRadiance += lamp * twGlass * on * rbState.w * rbState.w * (.25 + 1.1 * h);
          float edge = step(min(vWall.x, vWall.z - vWall.x), .22 + fwidth(vWall.x)) * step(.62, twHash(vec2(twId, 9.)));
          totalEmissiveRadiance += rbLines.rgb * rbLines.w * edge * rbState.w * (.9 + 5. * pow(fract(vWall.y * .011 - rbState.z * .13 + twId * .37), 18.));
        } else if (vTower.y > 8. && vTwPos.y > 70. && vTwNormal.y < .5) {
          totalEmissiveRadiance += vec3(1., .08, .05) * step(.6, sin(rbState.z * 2.4 + twId)) * step(vWall.w - vWall.y, 1.2) * step(vWall.z, 2.) * 3. * rbState.w; // aircraft lamps
        }`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.hides = true; // see skipHiddenSurfaces
  mesh.name = "DistantSkyline"; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
  shade.finish();
  if (!plain) mesh.onBeforeRender = () => shade.follow(air.sun.value);
  scene.add(mesh);
  return mesh;
}
