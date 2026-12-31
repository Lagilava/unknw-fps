// What the things in map_objects.ts look like: the models (src/scripts/build-map-objects.py), the crane's load cut loose from the
// building-site set, and the water and fire they throw. No lights: the light count must not change (CLAUDE.md).
import type * as ThreeTypes from "three";
import { BALL, CRANE, type MapObjects, type Thing } from "./map_objects";
import { createGLTFLoader } from "./three_loaders";

type Three = typeof ThreeTypes;
const URL_KIT = "../assets/world/map-objects.glb";
/** The load and its hook in the building-site set: the boxes its triangles lie in, by material. */
const LOAD = [
  { mesh: /wood solid/, x: [6, 10], y: [9.8, 11.2], z: [23.5, 30] },
  { mesh: /paint thin/, x: [6, 10], y: [10.6, 13.3], z: [23.5, 30] },
  { mesh: /paint solid/, x: [6, 10], y: [13, 14], z: [25, 28.5] },
];
const ROPE_TOP = 13.7;
/** The main switch open: its blades hang out towards whoever comes to close it. */
const LEVER_OPEN = 1.95;

/** One mesh per model and material, unpacked to plain metres. */
async function loadKit(THREE: Three, GLTFLoader: any) {
  const { scene } = await createGLTFLoader(THREE, GLTFLoader).loadAsync(URL_KIT), kit: Record<string, Record<string, ThreeTypes.BufferGeometry[]>> = {};
  scene.updateMatrixWorld(true);
  scene.traverse((part: any) => {
    if (!part.isMesh) return;
    const from = part.geometry, out = new THREE.BufferGeometry(), count = from.attributes.position.count;
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]] as const) {
      const a = from.attributes[name], b = new Float32Array(count * size);
      for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) b[i * size + k] = a.getComponent(i, k);
      out.setAttribute(name, new THREE.BufferAttribute(b, size));
    }
    out.setIndex(new THREE.BufferAttribute(new Uint32Array(from.index.array), 1));
    out.applyMatrix4(part.matrixWorld);
    const [, piece, material] = /([A-Za-z]+)_([A-Za-z]+)$/.exec(part.name)!;
    out.setAttribute("bare", new THREE.BufferAttribute(new Float32Array(count).fill(material === "Alloy" ? 1 : material === "Rubber" ? -1 : 0), 1));
    if (piece === "Switch") { const at = out.attributes.position, bare = out.attributes.bare; for (let i = 0; i < count; i++) if (at.getY(i) < .181 && Math.abs(at.getZ(i)) < .44 && material !== "Rubber") bare.setX(i, -2); } // its concrete footing
    ((kit[piece] ??= {})[material === "Lit" ? "Lit" : "Painted"] ??= []).push(out);
  });
  return kit;
}

function join(THREE: Three, parts: ThreeTypes.BufferGeometry[]) {
  const out = new THREE.BufferGeometry(), index: number[] = []; let base = 0;
  for (const g of parts) { for (const i of g.index!.array) index.push(i + base); base += g.attributes.position.count; }
  for (const name of ["position", "normal", "uv", "color", "bare"]) {
    if (!parts[0].attributes[name]) continue;
    const size = parts[0].attributes[name].itemSize, all = new Float32Array(base * size); let at = 0;
    for (const g of parts) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  out.setIndex(index); out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

/** Copper, brass and steel parts share the painted material but keep a metal's own shine: `bare` says which they are. */
function bareMetal(material: ThreeTypes.MeshStandardMaterial) {
  material.customProgramCacheKey = () => "things-bare2";
  material.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float bare; varying float vBare;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBare = bare;");
    shader.fragmentShader = "varying float vBare;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", "#include <color_fragment>\nvec3 thingMetal = pow(vColor.rgb, vec3(.56));")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(thingMetal * (.7 + .5 * propBroad.g), vec3(.16, .13, .10), propFilm * .5), max(vBare, 0.)); // tarnish, never paint chips
        // Cast concrete (the footing) and rubber (the cables) are marked -2 and -1: neither shines, and neither takes on the road's dust as paint does.
        float thingDull = clamp(-vBare, 0., 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * mix(vec3(1.), vec3(.74, .73, .69) * (.72 + .2 * texture2D(propSheet, propUv.yx * 3.1 + .37).g + .22 * propFine.g) * (1. - .35 * propLow), step(1.5, -vBare)), thingDull);
        roughnessFactor = mix(mix(roughnessFactor, .44, max(vBare, 0.)), .94, thingDull);`)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor * step(-.5, vBare), .78, max(vBare, 0.));");
  };
}

/** Take the crane's load out of the building-site set, so that it can move. */
function cutLoose(THREE: Three, scene: ThreeTypes.Scene) {
  const load = new THREE.Group(); load.name = "Crane load";
  const set = scene.getObjectByName("Interior set");
  for (const mesh of (set?.children.slice() ?? []) as ThreeTypes.Mesh[]) {
    const box = LOAD.find(b => b.mesh.test(mesh.name));
    if (!box || !mesh.geometry?.index) continue;
    const g = mesh.geometry, p = g.attributes.position, mine: number[] = [], rest: number[] = [], ix = g.index!.array;
    const inside = (i: number) => p.getX(i) > box.x[0] && p.getX(i) < box.x[1] && p.getY(i) > box.y[0] && p.getY(i) < box.y[1] && p.getZ(i) > box.z[0] && p.getZ(i) < box.z[1];
    for (let i = 0; i < ix.length; i += 3) (inside(ix[i]) && inside(ix[i + 1]) && inside(ix[i + 2]) ? mine : rest).push(ix[i], ix[i + 1], ix[i + 2]);
    if (!mine.length) continue;
    // Only the corners it uses, or the depth pass would carry the whole site twice.
    const seat = new Map<number, number>(), out = new THREE.BufferGeometry();
    const index = mine.map(i => { if (!seat.has(i)) seat.set(i, seat.size); return seat.get(i)!; });
    for (const [name, a] of Object.entries(g.attributes) as Array<[string, ThreeTypes.BufferAttribute]>) {
      const b = new Float32Array(seat.size * a.itemSize);
      for (const [i, to] of seat) for (let k = 0; k < a.itemSize; k++) b[to * a.itemSize + k] = a.getComponent(i, k);
      out.setAttribute(name, new THREE.BufferAttribute(b, a.itemSize));
    }
    out.setIndex(index); out.computeBoundingBox(); out.computeBoundingSphere();
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(rest), 1));
    const loose = new THREE.Mesh(out, mesh.material);
    loose.name = "Crane load / part"; loose.castShadow = mesh.castShadow; loose.receiveShadow = true; loose.userData.hidesLittle = true;
    load.add(loose);
  }
  return load;
}

export async function createMapObjectProps(THREE: Three, scene: ThreeTypes.Scene, objects: MapObjects, GLTFLoader: any, wallMeshes: ThreeTypes.Object3D[]) {
  const env = (window as any).RoomBreachEnvironment;
  const kit = await loadKit(THREE, GLTFLoader);
  const group = new THREE.Group(); group.name = "Things to use";
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .12, name: "Things / painted" });
  painted.userData.impactSurface = "metal";
  bareMetal(painted);
  env.dressProp(THREE, painted, "enamel");
  const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .48, metalness: 0, name: "Things / leather" });
  // The machines' own light is in their colours. It never lights anything else.
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, emissive: 0xffffff, emissiveIntensity: .5, name: "Things / lit front" });
  lit.userData.impactSurface = "glass";
  lit.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;"); };
  lit.customProgramCacheKey = () => "things-lit";
  (scene.userData.nightGlow ||= []).push([lit, .4, 1.15]);

  const shape = (piece: string, part = "Painted") => join(THREE, kit[piece][part]);
  const whole = shape("GasCart"), burnt = shape("GasCartBurnt"), post = shape("CranePost"), machine = shape("Vending"), front = shape("Vending", "Lit"), football = shape("Ball"), standpipe = shape("Standpipe"), board = shape("Switch"), blades = shape("SwitchLever");
  const add = (geometry: ThreeTypes.BufferGeometry, material: ThreeTypes.Material, thing: Thing, name: string, still = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Thing / ${name}`; mesh.position.set(thing.x, thing.y, thing.z); mesh.rotation.y = thing.ry;
    mesh.castShadow = material !== lit; mesh.receiveShadow = true;
    mesh.userData.noInstancing = true; mesh.userData.hidesLittle = true;
    if (still) wallMeshes.push(mesh);
    group.add(mesh); mesh.updateMatrixWorld(true);
    return mesh;
  };
  /** What stands in the way. For good: a wrecked trolley is as wide as a whole one, so nobody's route has to be worked out again. */
  const block = (thing: Thing, w: number, d: number, h: number) => {
    const turned = Math.abs(Math.sin(thing.ry)) > .7, [a, b] = turned ? [d, w] : [w, d];
    scene.userData.propColliders.push({ minX: thing.x - a / 2, maxX: thing.x + a / 2, minZ: thing.z - b / 2, maxZ: thing.z + b / 2, minY: 0, maxY: h });
  };
  let lever: ThreeTypes.Mesh | null = null;
  const carts = new Map<Thing, ThreeTypes.Mesh>(), balls = new Map<Thing, ThreeTypes.Mesh>();
  for (const thing of objects.things) {
    if (thing.kind === "gas") { carts.set(thing, add(whole, painted, thing, "gas bottles", false)); block(thing, .68, .62, 1.3); }
    if (thing.kind === "crane") { add(post, painted, thing, "crane control"); block(thing, .6, .5, 1.7); }
    if (thing.kind === "vending") { add(machine, painted, thing, "drinks"); add(front, lit, thing, "drinks front"); block(thing, 1, .76, 1.96); }
    if (thing.kind === "hydrant" && thing.own) { add(standpipe, painted, thing, "standpipe"); block(thing, .5, .4, 1.2); }
    if (thing.kind === "switch") {
      add(board, painted, thing, "main switch"); block(thing, 1.9, .86, 2.4);
      lever = add(blades, painted, thing, "main switch lever", false);
      lever.position.y += .9; lever.position.z += .02; lever.rotation.x = LEVER_OPEN;
    }
    if (thing.kind === "ball") balls.set(thing, add(football, leather, thing, "football", false));
  }
  const load = cutLoose(THREE, scene);
  if (load.children.length) {
    const rope = new THREE.CylinderGeometry(.018, .018, 1, 5); rope.translate(0, -.5, 0); rope.deleteAttribute("uv");
    const colour = new Float32Array(rope.attributes.position.count * 3).fill(.03); rope.setAttribute("color", new THREE.BufferAttribute(colour, 3));
    for (const side of [-.25, .25]) {
      const line = new THREE.Mesh(rope, leather);
      line.name = "Crane load / rope"; line.position.set(CRANE.x - side * .95, ROPE_TOP, CRANE.z + side * .31); line.scale.y = .01;
      line.userData.rope = true; group.add(line);
    }
  }
  // A water drop over the head of everybody who is soaked: water on a body in a fight is too little to go by. One draw, none while all are dry.
  const drop = (r: number, z: number, colour: number) => {
    const line = new THREE.Shape(); line.moveTo(0, r * 1.75); line.bezierCurveTo(r * .25, r * 1.1, r, r * .65, r, 0); line.absarc(0, 0, r, 0, -Math.PI, true); line.bezierCurveTo(-r, r * .65, -r * .25, r * 1.1, 0, r * 1.75);
    const g = new THREE.ShapeGeometry(line, 10), c = new THREE.Color(colour), all = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < all.length; i += 3) c.toArray(all, i);
    g.translate(0, 0, z); g.setAttribute("color", new THREE.BufferAttribute(all, 3)); return g;
  };
  const shine = drop(.11, .02, 0xffffff); shine.scale(.8, .8, 1); shine.translate(-.38, -.1, 0);
  const marks = new THREE.InstancedMesh(join(THREE, [drop(1.22, 0, 0x10202a), drop(1, .01, 0x3fa9e0), shine]),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false, name: "Things / soaked mark" }), 24);
  marks.name = "Soaked marks"; marks.count = 0; marks.frustumCulled = false; marks.renderOrder = 6; marks.userData.noInstancing = true;
  const turn = new THREE.Quaternion(), markAt = new THREE.Matrix4(), markSize = new THREE.Vector3(), markPlace = new THREE.Vector3();
  // The lamps that say how far it has come: one per generator and one for the water on the main switch, and one on each generator.
  const generators = objects.things.filter(t => t.kind === "generator"), main = objects.things.find(t => t.kind === "switch")!;
  const bulb = new THREE.SphereGeometry(1, 12, 8);
  const lamps = new THREE.InstancedMesh(bulb, new THREE.MeshBasicMaterial({ name: "Things / lamps" }), 4 + generators.length);
  lamps.name = "Switch lamps"; lamps.userData.noInstancing = true; lamps.frustumCulled = false;
  const lampAt = new THREE.Matrix4(), OFF = new THREE.Color(0x10181c), ON = new THREE.Color(.35, 1.5, 2.6), HOT = new THREE.Color(3, 3.4, 4);
  for (let i = 0; i < 4; i++) lamps.setMatrixAt(i, lampAt.makeScale(.05, .05, .03).setPosition(main.x - .54 + i * .36, main.y + 1.86, main.z - .075));
  generators.forEach((g, i) => lamps.setMatrixAt(4 + i, lampAt.makeScale(.07, .09, .07).setPosition(g.x + .95, g.y + 1.43, g.z + .3)));
  for (let i = 0; i < lamps.count; i++) lamps.setColorAt(i, OFF);
  scene.add(group, load, marks, lamps);
  env.lightStreet(THREE, group);
  const ropes = group.children.filter(o => o.userData.rope), roll = new THREE.Vector3();
  let hung = 0, lampsNow = "", swung = -1;

  return {
    group, load,
    /** `wet`: the ground is. `blaze` 0..1: the storm is running through the switch. */
    showChain(wet: boolean, blaze = 0) {
      // Generators light up in the order they were started, whichever they are.
      const running = generators.filter(g => g.done).length, now = `${generators.map(g => +g.done)}${+wet}${blaze > 0 ? Math.random() : 0}`;
      if (now !== lampsNow) {
        lampsNow = now;
        const lit = (on: boolean) => blaze > 0 ? (Math.random() < .8 ? HOT : OFF) : on ? ON : OFF;
        for (let i = 0; i < 3; i++) lamps.setColorAt(i, lit(i < running));
        lamps.setColorAt(3, lit(wet));
        generators.forEach((g, i) => lamps.setColorAt(4 + i, lit(g.done)));
        lamps.instanceColor!.needsUpdate = true;
      }
      // Closed in a fifth of a second with a small bounce; it falls open again by itself afterwards.
      const t = main.t, shut = main.state === "on" ? Math.min(1, (t / .16) ** 2) - (t > .16 && t < .34 ? .09 * Math.sin((t - .16) / .18 * Math.PI) : 0)
        : main.state === "rest" ? 1 - Math.min(1, (t / .5) ** 2) : 0;
      if (shut !== swung && lever) { swung = shut; lever.rotation.x = LEVER_OPEN * (1 - shut); }
    },
    clearMarks() { marks.count = 0; },
    /** Mark one soaked body this frame. `left`: seconds until it is dry. */
    mark(x: number, y: number, z: number, left: number, view: ThreeTypes.Camera) {
      if (marks.count >= 24) return;
      const e = view.matrixWorld.elements, far = Math.hypot(x - e[12], y - e[13], z - e[14]);
      const size = .075 * Math.max(1, far / 9) * Math.min(1, left / 1.5) * (1 + .06 * Math.sin(left * 7));
      markAt.compose(markPlace.set(x, y, z), turn.setFromRotationMatrix(view.matrixWorld), markSize.setScalar(size));
      marks.setMatrixAt(marks.count++, markAt); marks.instanceMatrix.needsUpdate = true;
    },
    /** Put every model where the rules say it is. Touches nothing that has not changed, so the kept shadows stay kept. */
    update() {
      for (const [thing, mesh] of carts) {
        const shape = thing.state === "spent" ? burnt : whole;
        if (mesh.geometry !== shape) mesh.geometry = shape;
      }
      for (const [thing, mesh] of balls) {
        const dx = thing.x - mesh.position.x, dz = thing.z - mesh.position.z, far = Math.hypot(dx, dz);
        if (!far && thing.y === mesh.position.y) continue; // lying still
        if (far > 1e-5 && far < 3) mesh.quaternion.premultiply(turn.setFromAxisAngle(roll.set(dz / far, 0, -dx / far), far / BALL.radius));
        mesh.position.set(thing.x, thing.y, thing.z);
      }
      const drop = objects.loadDrop();
      if (drop !== hung) {
        hung = drop; load.position.y = -drop;
        for (const rope of ropes) rope.scale.y = Math.max(.01, drop);
      }
    },
  };
}
export type MapObjectProps = Awaited<ReturnType<typeof createMapObjectProps>>;

// ── What they throw ──────────────────────────────────────────────────────────
interface Hands {
  particles: any; strike: any;
  weather(): any; wake(): any;
  burn(at: { x: number; y: number; z: number }, up: { x: number; y: number; z: number }, power: number): void;
}
const PRESETS: Record<string, any> = {
  // Burning gas: out at once, slowed by the air, then rolling upwards.
  gasFire: { layer: "add", shape: 12, count: 16, speed: [3, 11], spread: .95, life: [.45, .95], size: [.9, 3.7], sizePow: .5, clip: [.03, .72], heat: [1.25, .95], gain: 1.2,
    color: [0xffb53c, 0x5a1204], colorMid: 0xff5f14, alpha: .95, gravity: -3.2, drag: 4.2, attack: .02, jitter: .35, rise: .5, occlusion: .9 },
  gasSmoke: { layer: "alpha", shape: 14, count: 12, speed: [1.2, 4.5], spread: .7, life: [1.6, 3.2], size: [1, 4.4], sizePow: .55, clip: [.2, .95],
    color: [0x3a3531, 0x55504a], alpha: .72, gravity: -1.7, drag: 2.1, fadeInAt: .1, attack: .16, jitter: .5, rise: .9, occlusion: .9 },
  gasScrap: { layer: "alpha", shape: 7, count: 12, speed: [6, 14], spread: .8, life: [.9, 1.7], size: [.14, .1], color: [0x3b3936, 0x25221f], alpha: 1,
    gravity: 16, drag: .4, bounce: .35, jitter: .3, rise: .8, occlusion: 1 },
  // A burst main: a solid column that breaks into ropes and mist, and falls back all round.
  // Streaks and soft puffs, not the smoke shape: that one starts thin, and thin white over a pale street is nothing at all.
  mainJet: { layer: "alpha", shape: 1, life: [.8, 1.35], size: [.8, 1.5], color: [0xffffff, 0xdfe9ec], alpha: .9, gravity: 13, drag: .12, attack: 0, stretch: 2.2, occlusion: .55 },
  mainCore: { layer: "alpha", shape: 4, life: [.55, .85], size: [.5, 2.1], sizePow: .9, color: [0xffffff, 0xe4edf0], alpha: .85, gravity: 13, drag: .2, attack: 0, occlusion: .55 },
  mainMist: { layer: "alpha", shape: 4, life: [.9, 1.5], size: [.8, 2.9], color: [0xf4f8fa, 0xdde6ea], alpha: .3, gravity: 2.4, drag: 1.2, attack: .2, occlusion: .55 },
  soakDrip: { layer: "alpha", shape: 1, life: [.4, .62], size: [.3, .36], color: [0xffffff, 0xe6f2f6], alpha: 1, gravity: 9.8, drag: .1, attack: 0, stretch: 1.8, occlusion: .4 },
  soakVeil: { layer: "alpha", shape: 4, life: [.5, .8], size: [.45, .95], color: [0xf4fafc, 0xdcebf0], alpha: .3, gravity: 1.6, drag: 1.4, attack: .15, occlusion: .45 },
  soakSteam: { layer: "alpha", shape: 14, life: [.6, 1.1], size: [.5, 1.5], clip: [.2, .9], color: [0xf4f8fa, 0xdde6ea], alpha: .4, gravity: -.8, drag: 1.5, attack: .1, occlusion: .6 },
  genSmoke: { layer: "alpha", shape: 14, life: [1, 1.9], size: [.16, .85], clip: [.2, .9], color: [0x34322f, 0x5a5650], alpha: .34, gravity: -.5, drag: .8, attack: .1, occlusion: .8 },
  gridSpark: { layer: "add", shape: 1, life: [.25, .7], size: [.42, .08], color: [0xf4f9ff, 0x5f9cff], gravity: 13, drag: .6, hard: 2.4 },
  gridFlash: { layer: "add", life: [.16, .22], size: [4.6, .8], color: [0xeaf4ff, 0x6fa8ff], alpha: .8, gravity: 0, hard: 1.3 },
  gridSmoke: { layer: "alpha", shape: 14, life: [1.2, 2.4], size: [.6, 2.3], clip: [.2, .95], color: [0x4a4c50, 0x8b9096], alpha: .5, gravity: -.9, drag: 1.4, attack: .1, occlusion: .8 },
  mainSplash: { layer: "alpha", shape: 1, life: [.22, .42], size: [.28, .46], color: [0xffffff, 0xe4edf0], alpha: .75, gravity: 12, drag: .8, attack: 0, stretch: 1.6, occlusion: .55 },
};

export function createThingEffects(hands: Hands) {
  const { particles, strike } = hands, up = { x: 0, y: 1, z: 0 }, rand = (a: number, b: number) => a + Math.random() * (b - a);
  for (const [name, preset] of Object.entries(PRESETS)) particles.definePreset(name, preset);
  const owed = { seep: 0, smoke: 0, jet: 0, mist: 0, splash: 0, drops: 0 };
  const due = (key: keyof typeof owed, perSecond: number, dt: number) => { owed[key] += perSecond * dt; const n = Math.floor(owed[key]); owed[key] -= n; return Math.min(n, 24); };
  /** Is there room for the many small drops? */
  const drops = (n: number, each: (drop: any) => void) => { const w = hands.weather(); if (w?.drop) for (let i = 0; i < n; i++) each(w.drop); };

  return {
    /** A bottle going off. */
    blast(x: number, y: number, z: number) {
      const at = { x, y: y + .7, z };
      particles.emit("explosion", at, up, { intensity: .8 });
      for (const name of ["gasFire", "gasSmoke", "gasScrap", "strikeMolten"]) particles.emit(name, at, up);
      strike?.shell(x, 0, z, 5.4, 0xffb469, .32, 0, 1);
      // Fuel thrown about goes on burning.
      for (let i = 0; i < 5; i++) { const a = i * 1.256 + rand(0, .8), d = i ? rand(.7, 2.1) : 0; hands.burn({ x: x + Math.sin(a) * d, y: y + .01, z: z + Math.cos(a) * d }, up, .9); }
    },

    /** The cap flies off the hydrant. */
    burst(x: number, y: number, z: number) {
      particles.emit("strikeGrit", { x, y: y + .7, z }, up);
      for (let i = 0; i < 40; i++) { const a = rand(0, 6.283), v = rand(2, 7); particles.spawn("mainSplash", x, y + .7, z, Math.sin(a) * v, rand(1, 5), Math.cos(a) * v, 0, 0, 1.6); }
    },

    /** One frame of water running off somebody it caught. */
    drip(x: number, y: number, z: number, wide: number, dt: number) {
      for (let i = Math.floor(dt * 48 + Math.random()); i > 0; i--) {
        const a = rand(0, 6.283), d = wide * rand(.7, 1.05);
        particles.spawn("soakDrip", x + Math.sin(a) * d, y + rand(-.6, .6), z + Math.cos(a) * d, Math.sin(a) * .5, rand(-.6, .4), Math.cos(a) * .5, 0, 0, 1);
      }
      if (Math.random() < dt * 7) particles.spawn("soakVeil", x + rand(-wide, wide), y + rand(-.3, .5), z + rand(-wide, wide), 0, rand(-.3, .2), 0, 0, 0, 1);
    },
    /** The water on somebody flies off as the current goes through them. */
    crackle(x: number, y: number, z: number) {
      for (let i = 0; i < 12; i++) { const a = rand(0, 6.283), v = rand(1.2, 3.6); particles.spawn("mainSplash", x, y + rand(-.4, .4), z, Math.sin(a) * v, rand(.4, 2.6), Math.cos(a) * v, 0, 0, 1.1); }
      for (let i = 0; i < 2; i++) particles.spawn("soakSteam", x + rand(-.2, .2), y + rand(-.2, .4), z + rand(-.2, .2), rand(-.4, .4), rand(.4, 1), rand(-.4, .4), 0, 0, 1);
    },

    /** An open hydrant after its first burst: water welling up and running off. */
    seep(x: number, y: number, z: number, dt: number) {
      for (let i = due("seep", 26, dt); i > 0; i--) {
        const a = rand(0, 6.283), v = rand(.3, 1.3);
        particles.spawn(i % 3 ? "mainSplash" : "soakVeil", x, y + .7, z, Math.sin(a) * v, rand(.8, 2.2), Math.cos(a) * v, 0, 0, 1);
        const d = rand(.2, 1.1); hands.wake()?.press(x + Math.sin(a) * d, z + Math.cos(a) * d, x + Math.sin(a) * d, z + Math.cos(a) * d, .14, .02);
      }
    },
    /** A generator left running: its exhaust. */
    exhaust(x: number, y: number, z: number, dt: number) {
      for (let i = due("smoke", 5, dt); i > 0; i--) particles.spawn("genSmoke", x - .9, y + 1.5, z - .2, rand(-.15, .15), rand(.7, 1.3), rand(-.15, .15), 0, 0, 1);
    },
    /** The current goes along the ground. */
    spark(x: number, y: number, z: number, n: number, force = 1) {
      for (let i = 0; i < n; i++) { const a = rand(0, 6.283), v = rand(1.5, 7) * force; particles.spawn("gridSpark", x, y, z, Math.sin(a) * v, rand(1, 6) * force, Math.cos(a) * v, 0, 0, 1); }
    },
    /** Somebody is finished: what is left goes up as light and steam. */
    finish(x: number, y: number, z: number) {
      this.spark(x, y, z, 22, 1.5); this.crackle(x, y, z);
      particles.spawn("gridFlash", x, y, z, 0, 0, 0, 0, 0, 1);
      for (let i = 0; i < 4; i++) particles.spawn("gridSmoke", x + rand(-.3, .3), y + rand(-.6, .5), z + rand(-.3, .3), rand(-.5, .5), rand(.6, 1.8), rand(-.5, .5), 0, 0, 1);
    },

    /** One frame of the column. `force`: a standpipe has less behind it than a street main, and a deck above it. */
    water(x: number, y: number, z: number, dt: number, t: number, seconds: number, force = 1) {
      // Full pressure at once; the last second and a half it sinks.
      const power = force * Math.min(1, t * 6) * Math.min(1, Math.max(.12, (seconds - t) / 1.6)), top = y + .72, wave = 1 + .06 * Math.sin(t * 23) + .05 * Math.sin(t * 9.1);
      for (let i = due("jet", 165, dt); i > 0; i--) { const a = rand(0, 6.283), v = 2.1 * Math.random() ** 1.5; particles.spawn(i % 2 ? "mainJet" : "mainCore", x, top, z, Math.sin(a) * v, 11.2 * power * wave * rand(.8, 1.04), Math.cos(a) * v, rand(0, dt), 0, 1); }
      for (let i = due("mist", 16, dt); i > 0; i--) { const a = rand(0, 6.283), v = rand(.4, 1.8); particles.spawn("mainMist", x, top + 4.4 * power * power * rand(.5, 1), z, Math.sin(a) * v, rand(-.6, .8), Math.cos(a) * v, 0, 0, 1); }
      const ring = () => { const a = rand(0, 6.283), d = .4 + 2.3 * power * Math.sqrt(Math.random()); return [x + Math.sin(a) * d, z + Math.cos(a) * d, Math.sin(a), Math.cos(a)]; };
      for (let i = due("splash", 90, dt); i > 0; i--) { const [sx, sz, ax, az] = ring(); particles.spawn("mainSplash", sx, .05, sz, ax * rand(.3, 1.6), rand(1.2, 2.8), az * rand(.3, 1.6), 0, 0, 1); hands.wake()?.press(sx, sz, sx, sz, .16, .03); }
      drops(due("drops", 620, dt), drop => {
        const a = rand(0, 6.283), v = rand(.3, 2.3);
        drop(x, top, z, Math.sin(a) * v, 10.8 * power * wave * rand(.72, 1.06), Math.cos(a) * v, rand(.012, .03), rand(1.3, 1.9), Math.random() < .3 ? 1 : 0, y < .1 ? 0 : .12);
      });
    },
  };
}
export type ThingEffects = ReturnType<typeof createThingEffects>;
