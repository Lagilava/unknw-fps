// The drones' armour finish: what makes a plate look like lacquer, steel, burnt alloy or gold.
//
// The bodies are built from simple shapes in code, so there is no unwrapped texture to paint. Instead each
// part is measured once when it is built, and the shader draws on those measurements:
//   plateEdge   distance to the nearest hard edges  -> rounded rims, wear to bare metal, an engraved border
//   plateSoft   the normal with the corners rounded  -> the rims catch the light like a real bevel
//   plateUv     metres on the plate, centred on it   -> brush marks and feather engraving run along the plate
//   plateShade  how buried a spot is, a number per plate, whether it is long enough for feathers, half width
// One small sheet (assets/textures/drones/plate.webp, bake-drone-plate.py) supplies scratches, stains and crackle.
// No lights and no extra draws. WebGL only: WebGPU ignores the shader part and shows the plain colours.

import { armourUniforms, MAX_WOUNDS } from "./armor_damage";
import type { ArmourUniforms } from "./armor_damage";

export type FinishKind = "warden" | "seraph" | "cherub";
export type PlateSlot = "dark" | "steel" | "scorch" | "gold";

/** Colours per drone, and its character: chips = battle wear, pearl = colour that turns with the view, patina = green copper bloom. */
export const FINISHES: Record<FinishKind, any> = {
  warden: { dark: 0x294868, steel: 0xb4bec7, scorch: 0x5a565c, gold: 0xf2c983, bare: 0xb9c2cc, chips: 1, pearl: 0, patina: 0, crackle: 0 },
  seraph: { dark: 0x4b2f80, steel: 0xd9d0e6, scorch: 0x4c3f5e, gold: 0xe6b48c, bare: 0xd9cfe6, chips: .45, pearl: 1, patina: 0, crackle: 0 },
  cherub: { dark: 0x1d5c50, steel: 0xc4d4c5, scorch: 0x48574f, gold: 0xc99a62, bare: 0xc79a62, chips: .7, pearl: 0, patina: 1, crackle: 1 },
};
const SURFACE: Record<PlateSlot, { id: number; roughness: number; metalness: number }> = {
  dark: { id: 0, roughness: .34, metalness: .12 },
  steel: { id: 1, roughness: .42, metalness: .42 },
  scorch: { id: 2, roughness: .55, metalness: .5 },
  gold: { id: 3, roughness: .3, metalness: .88 },
};

let sheet: any = null;
const VERTEX = /* glsl */`
  attribute vec4 plateEdge, plateShade; attribute vec3 plateSoft; attribute vec2 plateUv;
  varying vec4 vPlEdge, vPlShade; varying vec3 vPlSoft, vPlBind; varying vec2 vPlUv;
`;
const VERTEX_BODY = /* glsl */`#include <skinnormal_vertex>
  vec3 plSoft = plateSoft;
  #ifdef USE_SKINNING
    plSoft = (skinMatrix * vec4(plSoft, 0.)).xyz;
  #endif
  vPlEdge = plateEdge; vPlShade = plateShade; vPlSoft = normalMatrix * plSoft; vPlUv = plateUv; vPlBind = position;`;
const VARYINGS = /* glsl */`
  varying vec4 vPlEdge, vPlShade; varying vec3 vPlSoft; varying vec2 vPlUv;
  float plEdge() { return max(min(min(vPlEdge.x, vPlEdge.y), min(vPlEdge.z, vPlEdge.w)), 0.); }
`;
// PLATE_FILL: the bodies hang in front of a bright sky, so they get more of its light than the maths gives. Without it they go black.
const PARS = /* glsl */`${VARYINGS}
  varying vec3 vPlBind;
  uniform vec4 plWounds[${MAX_WOUNDS}], plWoundNow[${MAX_WOUNDS}], plHurt; uniform vec3 plGlow;
  #define PLATE_FILL 1.5
  uniform sampler2D plSheet; uniform vec3 plBare; uniform vec4 plLook; // chips, pearl, patina, crackle
  float plHurtHeat(float n) { return .35 + n; }
  float plLine(float d, float w, float px) { return (1. - smoothstep(w, w + px * 1.2, abs(d))) * min(1., w * 2.2 / px); }
`;
const BODY = /* glsl */`#include <normal_fragment_maps>
  float plAo = vPlShade.x;
  {
    float eD = plEdge(), px = max(fwidth(vPlUv.x) + fwidth(vPlUv.y), 1e-5) * .7, wide = vPlShade.w;
    vec2 off = vPlShade.y * vec2(7.31, 3.17);
    vec3 fine = texture2D(plSheet, vPlUv * 1.9 + off).rgb, broad = texture2D(plSheet, vPlUv * .62 + off.yx).rgb;
    float brush = texture2D(plSheet, vPlUv * vec2(3.4, .5) + off).r - .5, near = 1. - smoothstep(.0016, .0055, px), carve = 1. - smoothstep(.0006, .0018, px);

    // Rounded rims.
    float rim = 1. - smoothstep(0., max(.011, px * 1.3), eD);
    normal = normalize(mix(normal, normalize(vPlSoft) * faceDirection, rim * .8));

    // Engraving: a border inside every plate, and barbs running off a spine on the long ones.
    float inset = min(.03, wide * .34), border = plLine(eD - inset, .0028, px) * step(.045, wide) * step(eD, 1.);
    float inside = smoothstep(inset + .008, inset + .014, eD), barb = fract((vPlUv.y - abs(vPlUv.x) * 1.35) / .042);
    float feather = vPlShade.z * inside * smoothstep(.0, .012, abs(vPlUv.x) - .012);
    float barbs = feather * plLine((barb - .5) * .042, .0022, px * 1.6);
    float spine = vPlShade.z * inside * plLine(abs(vPlUv.x) - .012, .0022, px);
    float cut = max(border * (.35 + .65 * near), max(barbs * .8, spine) * near);
    float crack = plLook.w * broad.b * near;

    // Wounds (armor_damage.ts): soot and scrapes round the place, then a ragged hole with the wiring behind it.
    float soot = 0., hole = 0., lip = 0., hot = 0., scrape = 0.;
    if (plHurt.x > .5) {
      float ragged = (broad.g - .5) * 1.1 + (fine.g - .5) * .7;
      for (int i = 0; i < ${MAX_WOUNDS}; i++) {
        if (float(i) >= plHurt.x) break;
        vec3 away = vPlBind - plWounds[i].xyz; float r = length(away) / plWounds[i].w;
        if (r > 3.4) continue;
        float deep = plWoundNow[i].x, edge = deep * 1.7 - .62, d = r + ragged * .55;
        soot = max(soot, (1. - smoothstep(.45, 1.7 + deep * 1.6, r + ragged * .9)) * min(1., .5 + deep * .9));
        hole = max(hole, 1. - smoothstep(edge - .07, edge + .03, d));
        lip = max(lip, step(.0, edge) * (1. - smoothstep(.0, .3, abs(d - edge - .14))));
        // Scrapes run out from where the round struck.
        scrape = max(scrape, (1. - smoothstep(.9, 2.6, r)) * smoothstep(.66, .78, fine.r + broad.r * .12) * min(1., deep * 2.6));
        hot = max(hot, plWoundNow[i].y * (1. - smoothstep(.0, .55, abs(d - max(edge, 0.) - .06))));
      }
    }

    // Relief of all that, as a slope of the surface.
    float tall = -cut * carve * .0045 - crack * carve * .002 + (fine.r - .5) * .0008 * near + feather * carve * (barb - .5) * .003 - hole * .016 + lip * .004;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    vec3 slope = sign(det) * (dFdx(tall) * r1 + dFdy(tall) * r2);
    normal = normalize(abs(det) * normal - slope);

    #if PLATE == 3
      float mottle = .9 + .16 * broad.g;
    #else
      float mottle = .56 + .8 * broad.g;
    #endif
    vec3 c = diffuseColor.rgb * mottle * (.8 + .36 * fract(vPlShade.y * 9.7)) * (.8 + .32 * smoothstep(0., .07, eD));
    float rough = roughnessFactor, metal = metalnessFactor;
    #if PLATE == 0
      // Lacquer over steel: deep, glossy, a little uneven.
      rough += (broad.g - .5) * .22 + max(fine.r - .56, 0.) * .5;
      c *= 1. + feather * near * (barb - .5) * .5;
    #elif PLATE == 1
      rough += brush * .5 + (broad.g - .5) * .24; c *= 1. + brush * .55;
    #elif PLATE == 2
      // Alloy that has been too hot: straw, then violet, then blue where it was hottest.
      float heat = clamp(broad.g * 1.25 - .1 + (fine.g - .5) * .3, 0., 1.);
      vec3 temper = mix(mix(vec3(.62, .44, .24), vec3(.42, .20, .38), smoothstep(.35, .6, heat)), vec3(.13, .24, .46), smoothstep(.6, .85, heat));
      c = mix(c, temper * .55, smoothstep(.2, .5, heat) * .75); rough += brush * .3 + (fine.g - .5) * .25;
    #else
      rough += (broad.g - .5) * .16 + brush * .35; c *= (.95 + .12 * fine.g) * (1. + brush * .3 + feather * near * (barb - .5) * .7);
    #endif

    // Pearl: a thin film whose colour turns as you move round it.
    float face = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
    #if PLATE == 1 || PLATE == 0
      vec3 film = .5 + .5 * cos(6.2832 * ((1. - face) * .85 + broad.g * .35 + vec3(.0, .3, .62)));
      c = mix(c, c * (.55 + film), plLook.y * .75);
    #endif

    // Wear: the rims and the odd scrape go down to bare metal, more where the cloud is thin.
    float worn = 1. - smoothstep(.3, .55, eD / max(.013, px * .9) + (broad.g - .5) * 2.6 + (fine.g - .5) * 1.5 + .45 + (1. - plLook.x) * .5);
    worn = max(worn, plLook.x * smoothstep(.66, .8, fine.r) * smoothstep(.6, .35, broad.g) * near);
    #if PLATE == 3
      c = mix(c, c * 1.25, worn); rough = mix(rough, .16, worn * .8);
    #else
      c = mix(c, plBare * (.75 + .5 * fine.g), worn * .92); rough = mix(rough, .34, worn); metal = mix(metal, .85, worn);
    #endif

    // Dirt settles where nothing rubs: cuts, corners, under the overlaps.
    float dirt = clamp((1. - plAo) * .95 * (.6 + .8 * fine.g) + cut * .85 + crack * .8 + smoothstep(.72, .95, broad.g) * .25 * float(PLATE != 3), 0., 1.);
    c = mix(c, vec3(.030, .024, .019) + c * .12, dirt * .82); rough = mix(rough, .86, dirt * .75); metal *= 1. - dirt * .7;
    #if PLATE == 3 || PLATE == 1
      float bloom = plLook.z * smoothstep(.5, .78, (1. - plAo) * .55 + cut * .35 + fine.g * .35 + broad.g * .38) * (1. - worn);
      #if PLATE == 1
        bloom *= .45;
      #endif
      c = mix(c, vec3(.10, .34, .27) * (.6 + .8 * fine.g), bloom * .85); rough = mix(rough, .93, bloom); metal *= 1. - bloom;
    #endif
    if (plHurt.x > .5) {
      c = mix(c, vec3(.018, .016, .015), soot * (.74 + .24 * broad.g)); rough = mix(rough, .92, soot * .8); metal *= 1. - soot * .7;
      float bareEdge = max(scrape * .55 * (1. - soot * .75), lip * .7) * (1. - hole);
      c = mix(c, plBare * (.55 + .5 * fine.g), bareEdge); rough = mix(rough, .3, bareEdge); metal = mix(metal, .9, bareEdge);
      // Behind the plate: dark ribs, a lit bus line and small lamps. Shifted by the view, so it sits deeper than the surface.
      vec2 inside = vPlUv - normalize(vViewPosition).xy * .035;
      float rib = smoothstep(.32, .5, abs(fract(inside.y * 26.) - .5)), run = 1. - smoothstep(.05, .13, abs(fract(inside.x * 15. + floor(inside.y * 26.) * .37) - .5));
      float lamp = run * (1. - rib) * step(.35, fract(sin(dot(floor(vec2(inside.x * 15., inside.y * 26.)), vec2(12.99, 78.23))) * 43758.5));
      c = mix(c, vec3(.022, .024, .028) + rib * vec3(.05, .052, .06), hole); rough = mix(rough, .55, hole); metal = mix(metal, .6, hole);
      totalEmissiveRadiance += hole * lamp * plGlow * 1.5 * plHurt.z + hot * hot * (1. - hole * .5) * vec3(1.5, .42, .08) * plHurtHeat(broad.g);
    }
    diffuseColor.rgb = c; roughnessFactor = clamp(rough, .12, 1.); metalnessFactor = clamp(metal, 0., 1.);
  }`;

/** Dress one armour material. Call before it is first compiled. */
export function finishPlate(THREE: any, material: any, kind: FinishKind, slot: PlateSlot, hurt: ArmourUniforms = armourUniforms(THREE, new THREE.Color(0x66ccff))) {
  if (!sheet) {
    sheet = new THREE.TextureLoader().load("../assets/textures/drones/plate.webp");
    sheet.wrapS = sheet.wrapT = THREE.RepeatWrapping; sheet.anisotropy = 8; sheet.name = "Drone plate";
  }
  const look = FINISHES[kind], surface = SURFACE[slot];
  material.color.setHex(look[slot]); material.roughness = surface.roughness; material.metalness = surface.metalness;
  material.userData.finish = kind;
  const own = { plSheet: { value: sheet }, plBare: { value: new THREE.Color(look.bare) }, plLook: { value: new THREE.Vector4(look.chips, look.pearl, look.patina, look.crackle) }, ...hurt };
  material.customProgramCacheKey = () => `drone-plate-${surface.id}`;
  material.onBeforeCompile = (shader: any) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = VERTEX + shader.vertexShader.replace("#include <skinnormal_vertex>", VERTEX_BODY);
    shader.fragmentShader = `#define PLATE ${surface.id}\n${PARS}` + shader.fragmentShader.replace("#include <normal_fragment_maps>", BODY)
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n  reflectedLight.indirectDiffuse *= plAo * PLATE_FILL; reflectedLight.indirectSpecular *= mix(plAo, 1., .25) * PLATE_FILL; reflectedLight.directSpecular *= .4 + .6 * plAo;");
  };
}

/** The lit crystals set into the plates: a hot heart, a dark rim and facets, instead of one flat colour. */
export function finishCrystal(material: any) {
  material.customProgramCacheKey = () => "drone-crystal";
  material.onBeforeCompile = (shader: any) => {
    shader.vertexShader = VERTEX + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n  vPlEdge = plateEdge; vPlShade = plateShade; vPlUv = plateUv; vPlSoft = plateSoft;");
    shader.fragmentShader = VARYINGS + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      { float eD = plEdge(), deep = smoothstep(0., max(vPlShade.w * .8, .006), eD);
        float facet = fract((vPlUv.y + abs(vPlUv.x) * .9) * 7. + vPlShade.y * 5.);
        float band = .72 + .28 * smoothstep(.0, .5, facet) * (1. - smoothstep(.92, 1., facet));
        diffuseColor.rgb = mix(diffuseColor.rgb * .22, diffuseColor.rgb * 1.05 + .10, deep * deep) * band; }`);
  };
}

/** Measure one part. `geo` must be non-indexed and laid out in the body's own space. Adds the four attributes. */
export function measurePlate(THREE: any, geo: any, seed: number, round = .84) { // round: faces that turn less than this into one another are one curved surface
  const pos = geo.attributes.position, uvIn = geo.attributes.uv, n = pos.count, T = n / 3;
  const P: any[] = [], F: any[] = [], area: number[] = [], key: number[] = [], ids = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i); P.push(v);
    const k = `${Math.round(v.x * 5000)},${Math.round(v.y * 5000)},${Math.round(v.z * 5000)}`;
    let id = ids.get(k); if (id === undefined) ids.set(k, id = ids.size); key.push(id);
  }
  for (let t = 0; t < T; t++) {
    const f = new THREE.Vector3().subVectors(P[t * 3 + 1], P[t * 3]).cross(new THREE.Vector3().subVectors(P[t * 3 + 2], P[t * 3]));
    area.push(f.length() / 2); F.push(f.lengthSq() > 1e-16 ? f.normalize() : f.set(0, 1, 0));
  }
  const at: number[][] = Array.from({ length: ids.size }, () => []), sides = new Map<string, number[]>();
  const sideKey = (t: number, e: number) => { const a = key[t * 3 + e], b = key[t * 3 + (e + 1) % 3]; return a < b ? `${a}_${b}` : `${b}_${a}`; };
  for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
    if (area[t] > 1e-9) at[key[t * 3 + e]].push(t);
    const k = sideKey(t, e), list = sides.get(k); if (list) list.push(t); else sides.set(k, [t]);
  }
  // Flat faces: triangles that lie in one plane and touch.
  const face = Array.from({ length: T }, (_, i) => i), root = (i: number): number => face[i] === i ? i : (face[i] = root(face[i]));
  for (const s of sides.values()) if (s.length === 2 && F[s[0]].dot(F[s[1]]) > .9995) face[root(s[0])] = root(s[1]);
  const hard: any[][] = Array.from({ length: T }, () => []), members: number[][] = Array.from({ length: T }, () => []);
  for (let t = 0; t < T; t++) {
    members[root(t)].push(t);
    for (let e = 0; e < 3; e++) {
      const s = sides.get(sideKey(t, e))!;
      if (round < .5) continue; // moulded in one piece: no edge in it is a corner
      if (s.length === 2 && F[s[0]].dot(F[s[1]]) > round) continue;
      const a = P[t * 3 + e], b = P[t * 3 + (e + 1) % 3], d = new THREE.Vector3().subVectors(b, a);
      if (d.lengthSq() < 1e-10) continue;
      hard[root(t)].push({ t, a, b, d, long: d.length(), inward: new THREE.Vector3().crossVectors(F[t], d).normalize() });
    }
  }
  const smooth = round < .5 ? .3 : Math.min(.84, round);
  const normal = new Float32Array(n * 3), soft = new Float32Array(n * 3), edge = new Float32Array(n * 4).fill(9), plateUv = new Float32Array(n * 2), shade = new Float32Array(n * 4);
  const u = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3(), mid = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  // Curved parts keep the shape's own unwrap, stretched to real size.
  let world = 0, sheetArea = 0;
  if (uvIn) for (let t = 0; t < T; t++) {
    const i = t * 3; world += area[t];
    sheetArea += Math.abs((uvIn.getX(i + 1) - uvIn.getX(i)) * (uvIn.getY(i + 2) - uvIn.getY(i)) - (uvIn.getX(i + 2) - uvIn.getX(i)) * (uvIn.getY(i + 1) - uvIn.getY(i))) / 2;
  }
  const stretch = Math.sqrt(world / Math.max(sheetArea, 1e-6));
  const near = (p: any, s: any) => { q.subVectors(p, s.a); const k = Math.min(1, Math.max(0, q.dot(s.d) / (s.long * s.long))); return q.addScaledVector(s.d, -k).length(); };
  for (let g = 0; g < T; g++) {
    const own = members[g]; if (!own.length) continue;
    const rims = hard[g], N = F[g], middle = new THREE.Vector3(); let total = 1e-12;
    for (const t of own) for (let e = 0; e < 3; e++) { middle.addScaledVector(P[t * 3 + e], area[t] / 3); total += e ? 0 : area[t]; }
    middle.divideScalar(total);
    // The plate runs along its longest straight edge, pointing up.
    const longest = rims.reduce((m: any, s: any) => !m || s.long > m.long ? s : m, null);
    w.copy(longest ? longest.d : up).addScaledVector(N, -N.dot(longest ? longest.d : up));
    if (w.lengthSq() < 1e-8) w.set(1, 0, 0).addScaledVector(N, -N.x);
    w.normalize(); if (w.y < -1e-3) w.negate(); u.crossVectors(w, N).normalize();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const t of own) for (let e = 0; e < 3; e++) { q.subVectors(P[t * 3 + e], middle); const a = q.dot(u), b = q.dot(w); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
    const flat = rims.length >= 3, half = Math.min(x1 - x0, y1 - y0) / 2, long = Math.max(x1 - x0, y1 - y0) / 2;
    const feather = flat && half > .035 && long / half > 1.7 ? 1 : 0, number = Math.abs(Math.sin((seed * 17.3 + g) * 12.9898) * 43758.5453) % 1;
    const turned = x1 - x0 > (y1 - y0) * 1.2; // the long way must be v
    for (const t of own) {
      mid.copy(P[t * 3]).add(P[t * 3 + 1]).add(P[t * 3 + 2]).divideScalar(3);
      const lines = rims.map((s: any) => ({ s, own: s.t === t, far: near(mid, s), side: q.subVectors(mid, s.a).dot(s.inward) }))
        .filter((l: any) => l.own || l.side > 0).sort((a: any, b: any) => +b.own - +a.own || a.far - b.far).slice(0, 4);
      for (let e = 0; e < 3; e++) {
        const i = t * 3 + e, p = P[i], c = new THREE.Vector3(), r = new THREE.Vector3();
        for (const o of at[key[i]]) { r.addScaledVector(F[o], area[o]); if (F[o].dot(F[t]) > smooth) c.addScaledVector(F[o], area[o]); }
        if (c.lengthSq() < 1e-14) c.copy(F[t]); c.normalize().toArray(normal, i * 3);
        r.lengthSq() > 1e-14 ? r.normalize().add(c) : r.copy(c); r.normalize().toArray(soft, i * 3);
        lines.forEach((l: any, k: number) => { edge[i * 4 + k] = q.subVectors(p, l.s.a).dot(l.s.inward); });
        q.subVectors(p, middle); let a = q.dot(u), b = q.dot(w);
        if (turned) [a, b] = [b, a];
        if (!flat && round < .84 && round > .5) { // a sculpted dome has no unwrap worth keeping: look at each triangle from its own side
          const f = F[t], x = Math.abs(f.x), y = Math.abs(f.y), z = Math.abs(f.z);
          if (y >= x && y >= z) { a = p.x; b = p.z; } else if (x > z) { a = p.z; b = p.y; } else { a = p.x; b = p.y; }
        }
        else if (!flat && uvIn) { a = uvIn.getX(i) * stretch; b = uvIn.getY(i) * stretch; }
        else if (!flat) { a = p.x + p.z; b = p.y; }
        plateUv[i * 2] = a; plateUv[i * 2 + 1] = b;
        shade[i * 4] = 1; shade[i * 4 + 1] = flat ? number : seed % 7 / 7; shade[i * 4 + 2] = feather; shade[i * 4 + 3] = flat ? half : .02;
      }
    }
  }
  const put = (name: string, a: Float32Array, size: number) => geo.setAttribute(name, new THREE.BufferAttribute(a, size));
  put("normal", normal, 3); put("plateSoft", soft, 3); put("plateEdge", edge, 4); put("plateUv", plateUv, 2); put("plateShade", shade, 4);
}

/** Darken what sits behind and between other parts: a coarse block model of the whole body, felt out from every corner. */
export function shadePlates(geo: any) {
  const pos = geo.attributes.position.array, nor = geo.attributes.normal.array, shade = geo.attributes.plateShade.array, n = pos.length / 3, S = .034;
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i] - S * 2); hi[i % 3] = Math.max(hi[i % 3], pos[i] + S * 2); }
  const X = Math.ceil((hi[0] - lo[0]) / S), Y = Math.ceil((hi[1] - lo[1]) / S), Z = Math.ceil((hi[2] - lo[2]) / S), solid = new Uint8Array(X * Y * Z);
  const cell = (x: number, y: number, z: number) => {
    const a = (x - lo[0]) / S | 0, b = (y - lo[1]) / S | 0, c = (z - lo[2]) / S | 0;
    return a < 0 || b < 0 || c < 0 || a >= X || b >= Y || c >= Z ? -1 : (c * Y + b) * X + a;
  };
  for (let i = 0; i < n; i += 3) {
    const o = i * 3, e = (k: number, a: number) => pos[o + k * 3 + a];
    const size = Math.max(...[1, 2].map(k => Math.hypot(e(k, 0) - e(0, 0), e(k, 1) - e(0, 1), e(k, 2) - e(0, 2)))), m = Math.min(60, Math.ceil(size / (S * .7)));
    for (let a = 0; a <= m; a++) for (let b = 0; b <= m - a; b++) {
      const s = a / m, t = b / m, at = cell(...[0, 1, 2].map(k => e(0, k) + (e(1, k) - e(0, k)) * s + (e(2, k) - e(0, k)) * t) as [number, number, number]);
      if (at >= 0) solid[at] = 1;
    }
  }
  const ways: number[][] = [];
  for (let i = 0; i < 26; i++) { const y = 1 - (i + .5) / 13, r = Math.sqrt(1 - y * y), a = i * 2.39996; ways.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  for (let i = 0; i < n; i++) {
    const o = i * 3, c = i - i % 3, nx = nor[o], ny = nor[o + 1], nz = nor[o + 2]; let hit = 0, sum = 0;
    const from = [0, 1, 2].map(k => pos[o + k] * .8 + (pos[c * 3 + k] + pos[c * 3 + 3 + k] + pos[c * 3 + 6 + k]) / 15 + nor[o + k] * S * 1.9);
    for (const d of ways) {
      const cos = d[0] * nx + d[1] * ny + d[2] * nz; if (cos < .15) continue;
      sum += cos;
      for (const r of [.02, .06, .11, .18, .28]) { const at = cell(from[0] + d[0] * r, from[1] + d[1] * r, from[2] + d[2] * r); if (at >= 0 && solid[at]) { hit += cos * (1 - r * 2); break; } }
    }
    shade[i * 4] = Math.max(.12, 1 - hit / sum);
  }
}
