// Everyone you see in the story scenes, modelled in Blender by src/scripts/build-story-people.py (one GLB each in
// assets/models/story). This file brings them to life on the story canvas: it turns a Pose (story_stage.ts) into
// bones and face shapes, and draws them with a little lighting of its own. No game lights, no game shaders.
// Space here is three's: x right, y up, z towards the viewer. The glass is at z 0 and she faces it.
import { createGLTFLoader } from "./three_loaders";
import type * as ThreeTypes from "three";
import type { Look, Pose, SetName } from "./story_stage";
import type { Performance } from "./story_acting";
import { createMover, fetchMoves, type Body, type Mover, type MoveName } from "./story_moves";

type Three = typeof ThreeTypes;
interface Loaded { THREE: Three; scene: ThreeTypes.Group; copy: (model: ThreeTypes.Object3D) => ThreeTypes.Object3D }
type Triple = [number, number, number];

/** Somebody inside a cutaway (story_plates.ts, written by build-story-shots.py): where their head is, which way they face, and the light there. */
export interface Extra {
  who: string; head: Triple; turn: number; move: MoveName; from?: number; look?: Triple; coat?: Triple | null; shirt?: Triple | null; light: number[];
  grey?: number; plain?: boolean; scale?: number;
}
/** A cutaway's camera and people. */
export interface Plate { at: Triple; turn: [number, number, number, number]; fov: number; people: Extra[] }
/** What somebody in a cutaway does at `t` seconds: change what they were asked before, eased over `over`. `go` is metres a second (x, z). */
export interface Beat { t: number; over?: number; move?: MoveName; from?: number; look?: Triple; turn?: number; go?: [number, number]; face?: Record<string, number>; talk?: number }
export interface Part { soft?: number; hold?: { hand: "l" | "r"; size: Triple; at: Triple; tilt?: Triple; colour: Triple; glow?: boolean }; beats?: Beat[] }
const files = new Map<string, Promise<Loaded | null>>();
let library: Promise<{ THREE: Three; loader: any; copy: Loaded["copy"] }> | null = null;

/** Fetch someone before they are needed. Safe to call as often as you like. */
export function fetchPerson(name: string) {
  let file = files.get(name);
  if (!file) {
    library ||= Promise.all([import("three"), import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/utils/SkeletonUtils.js")])
      .then(([THREE, { GLTFLoader }, { clone }]) => ({ THREE: THREE as Three, loader: createGLTFLoader(THREE, GLTFLoader), copy: clone }));
    file = library.then(async ({ THREE, loader, copy }) => ({ THREE, copy, scene: (await loader.loadAsync(`../assets/models/story/${name}.glb`)).scene as ThreeTypes.Group }))
      .catch(error => { console.warn(`Story: ${name} could not be loaded`, error); files.delete(name); return null; });
    files.set(name, file); void fetchMoves();
  }
  return file;
}

// What each mesh is made of; the number is `kind` in the shader.
const KIND: Record<string, number> = { skin: 0, mouth: 1, lash: 2, hair: 3, coat: 4, shirt: 5, trim: 6, paper: 7, eye: 8, chair: 9,
  // The player, who wears the pictures of the model you play with (build-story-player.py).
  flesh: 10, vest: 11, cloth: 12, locks: 13 };

const VERT = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
varying vec3 vN, vW; varying vec4 vC; varying vec2 vUv2;
void main(){
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.);
  vW = w.xyz; vN = mat3(modelMatrix) * objectNormal; vC = color; vUv2 = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = `
varying vec3 vN, vW; varying vec4 vC; varying vec2 vUv2;
uniform int kind; uniform sampler2D face; uniform vec3 tint, key, keyC, back, backC, fill;
uniform float grey, dim, seen, plated, soft; uniform vec3 sh[9]; uniform sampler2D room; uniform vec2 page;
vec3 around(vec3 n){ return max(sh[0] + sh[1]*n.x + sh[2]*n.y + sh[3]*n.z + sh[4]*n.x*n.y + sh[5]*n.y*n.z + sh[6]*n.x*n.z + sh[7]*(n.x*n.x-n.y*n.y) + sh[8]*(3.*n.z*n.z-1.), 0.); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  if (h2(gl_FragCoord.xy) > seen) discard; // someone walking out of the dark
  if (plated > .5) { // whatever stands nearer in the picture is in front of them; its alpha is how far off it is
    float far = .2 * pow(300., 1. - texture2D(room, gl_FragCoord.xy / page).a);
    if (distance(cameraPosition, vW) > far * (1.004 + .012 * h2(gl_FragCoord.yx))) discard;
  }
  vec3 n = normalize(gl_FrontFacing ? vN : -vN), v = normalize(cameraPosition - vW), alb = tint;
  float ao = vC.a, open = ao, gloss = .0, tight = 20., soft = .35;
  vec3 silver = vec3(.36,.33,.30);
  if (kind == 0) {
    vec4 t = texture2D(face, vUv2);
    alb = tint * mix(t.rgb * 2., vec3(1.35,1.12,1.02), vC.g);
    alb = mix(mix(vec3(.022,.016,.013), silver * .8, grey * .85), alb, t.a);
    gloss = .10; tight = 26.;
  } else if (kind == 1) { alb = mix(vec3(.10,.018,.016), vec3(.50,.44,.36), step(.6, vC.r)); gloss = .15; }
  else if (kind == 2) { alb = vec3(.014,.010,.009); ao = 1.; }
  else if (kind == 3) { alb = mix(vec3(.024,.017,.014) * (.7 + .7 * fract(vC.r * 7.3)), silver * (.75 + .4 * fract(vC.r * 5.1)), smoothstep(-.05, .05, grey * 1.1 - .05 - vC.r)); gloss = .07 + .14 * grey; tight = 14.; ao = .25 + .75 * ao; }
  else if (kind == 4) { ao = .42 + .58 * ao; }
  else if (kind == 7) { alb = vec3(.86,.84,.78); }
  else if (kind == 8) { alb = vC.rgb; gloss = .5; tight = 420.; ao = .75; }
  else if (kind == 6) { gloss = .5; tight = 40.; }
  else if (kind >= 10) {
    vec4 t = texture2D(face, vUv2);
    if (kind == 13 && t.a < .36) discard;
    alb = t.rgb;
    if (kind == 10) { gloss = mix(.10, .5, vC.r); tight = mix(26., 420., vC.r); ao = mix(ao, .75, vC.r); }
    else if (kind == 13) { alb = alb * 1.5 + .004; gloss = .10; tight = 14.; ao = .35 + .65 * ao; }
    else { ao = .42 + .58 * ao; gloss = kind == 11 ? .03 : 0.; alb *= kind == 11 ? .8 : 1.9; }
  }
  bool skin = kind == 0 || (kind == 10 && vC.r < .5);
  float kd = dot(n, key), bd = dot(n, back);
  // Skin lets red light round the corner.
  vec3 wrap = skin ? clamp((kd + vec3(.55,.35,.28)) / vec3(1.55,1.35,1.28), 0., 1.) : vec3(max((kd + soft) / (1. + soft), 0.));
  // A grade that crushes shadows needs its faces lit up a stop, the way a gaffer would.
  if (skin) alb *= kind == 0 ? 1.75 : .58; // the player's skin is painted pale already
  if (kind == 8 || (kind == 10 && !skin)) alb *= .85;
  vec3 lit = alb * (keyC * wrap * mix(.55, 1., ao) + fill * (.75 + .25 * n.y) ) * ao;
  float edge = 1. - max(dot(n, v), 0.);
  float past = smoothstep(.12, .85, open);
  lit += alb * backC * max(bd, 0.) * .75 * past;
  lit += (alb * .7 + .03) * backC * pow(edge, 3.) * .55 * max(bd + .45, 0.) * past;
  if (skin) lit += alb * vec3(1.,.22,.10) * backC * pow(edge, 2.) * max(bd + .55, 0.) * .22 * past; // light through ears and cheeks
  if (gloss > 0.) {
    vec3 hk = normalize(key + v), hb = normalize(back + v);
    lit += gloss * (keyC * pow(max(dot(n, hk), 0.), tight) + .6 * backC * pow(max(dot(n, hb), 0.), tight)) * mix(.3, 1., open);
  }
  if (plated > .5) { // light measured in the room, on a white ball where the head is
    vec3 l = around(n); if (skin) l = mix(l, vec3(1.,.55,.40) * (around(-n) * .25 + l * .75) + l * vec3(0.,.45,.60), .5);
    vec3 d = vec3(dot(sh[1], vec3(.33)), dot(sh[2], vec3(.33)), dot(sh[3], vec3(.33)));
    lit = (kind == 9 ? tint * 40. : alb * l) * mix(.45, 1., ao);
    lit += (alb * .6 + .02) * around(reflect(-v, n)) * pow(edge, 3.) * .5 * past;
    if (gloss > 0.) lit += gloss * around(normalize(d + v)) * pow(max(dot(n, normalize(normalize(d + 1e-4) + v)), 0.), tight) * 1.6;
    gl_FragColor = vec4(sqrt(clamp(lit / 3., 0., 1.)), 1. - soft); return;
  }
  gl_FragColor = vec4(sqrt(clamp(lit * dim / 3., 0., 1.)), clamp(-vW.z / 1.7, 0., 1.)); // as the glass pass reads it: distance in alpha
}`;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** One actor. Every bone is bound facing the world's axes, so bones can be aimed in world terms. */
function createActor(THREE: Three, model: ThreeTypes.Group, uniforms: Record<string, { value: any }>) {
  const root = new THREE.Group(); root.add(model);
  const bones: Record<string, ThreeTypes.Object3D> = {}, meshes: ThreeTypes.SkinnedMesh[] = [], used: ThreeTypes.Material[] = [];
  const own = { grey: { value: 0 }, seen: { value: 1 }, plated: { value: 0 }, soft: { value: 0 }, sh: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) }, room: { value: null as any }, page: { value: new THREE.Vector2(1, 1) } }, tints: Record<string, ThreeTypes.Color> = {};
  model.traverse((node: any) => {
    if (node.isBone) bones[node.name] = node;
    if (!node.isMesh) return;
    meshes.push(node); node.frustumCulled = false;
    const kind = node.name.replace(/^.*_/, ""), g = node.geometry;
    if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).fill(1), 4));
    const face = node.material.map || null;
    tints[kind] = new THREE.Color(.05, .045, .05);
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, side: THREE.DoubleSide,
      uniforms: { ...uniforms, ...own, kind: { value: KIND[kind] ?? 4 }, tint: { value: tints[kind] }, face: { value: face } } });
    node.material = material; used.push(material);
  });
  root.updateMatrixWorld(true);
  const rest: Record<string, ThreeTypes.Vector3> = {};
  for (const [name, bone] of Object.entries(bones)) rest[name] = bone.getWorldPosition(new THREE.Vector3());
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M = new THREE.Matrix4();
  const basis = (up: ThreeTypes.Vector3, n: ThreeTypes.Vector3) => { // a turn from two directions; `up` wins
    const y = up.clone().normalize(), z = n.clone().addScaledVector(y, -n.dot(y)).normalize(), x = V().crossVectors(y, z);
    return Q().setFromRotationMatrix(M.makeBasis(x, y, z));
  };
  const between = (a: string, b: string) => rest[b].clone().sub(rest[a]);
  const arms = Object.fromEntries((rest.head ? (["l", "r"] as const) : []).map(s => {
    const palm = V().crossVectors(between(`hand_${s}`, `middle_01_${s}`), between(`pinky_01_${s}`, `index_01_${s}`));
    if (palm.x * (s === "l" ? 1 : -1) > 0) palm.negate(); // hanging, palms face the body
    const inv = (a: string, b: string) => basis(between(a, b), palm).invert();
    return [s, { palm, fore: inv(`lowerarm_${s}`, `hand_${s}`), hand: inv(`hand_${s}`, `middle_01_${s}`),
      a: between(`upperarm_${s}`, `lowerarm_${s}`).length(), b: between(`lowerarm_${s}`, `hand_${s}`).length() }];
  })) as Record<"l" | "r", any>;
  const at = (name: string) => bones[name].getWorldPosition(V());
  /** Set a bone's turn as the world sees it. */
  const aim = (name: string, q: ThreeTypes.Quaternion, amount = 1) => {
    const bone = bones[name], parent = bone.parent!.getWorldQuaternion(Q());
    bone.quaternion.slerp(parent.invert().multiply(q), amount); bone.updateMatrixWorld(true);
  };
  const turn = (name: string, x: number, y: number, z: number) => { bones[name]?.quaternion.setFromEuler(new THREE.Euler(x, y, z, "YXZ")); };
  const size = rest.head ? rest.head.y / 1.5 : 1; // a chair has no head

  return {
    root, meshes, tints, own, bones, rest, at, size,
    dispose() { for (const m of used) m.dispose(); for (const mesh of meshes) { mesh.geometry.dispose(); } },
    turn,
    /** Bring a hand somewhere: wrist position, which way the fingers point, which way the palm faces. */
    reach(s: "l" | "r", wrist: ThreeTypes.Vector3, fingers: ThreeTypes.Vector3, palm: ThreeTypes.Vector3, amount: number, elbow: ThreeTypes.Vector3, flat = 0) {
      const A = arms[s], S = at(`upperarm_${s}`), to = wrist.clone().sub(S), L = clamp(to.length(), .05, (A.a + A.b) * .995); to.normalize();
      const along = (A.a * A.a - A.b * A.b + L * L) / (2 * L), off = Math.sqrt(Math.max(0, A.a * A.a - along * along));
      const side = elbow.clone().addScaledVector(to, -elbow.dot(to)).normalize(), E = S.clone().addScaledVector(to, along).addScaledVector(side, off), W = S.clone().addScaledVector(to, L);
      const k = smooth(0, .3, amount);
      // The upper arm takes the shortest way round; the forearm turns half way to the palm, as forearms do.
      const swing = Q().setFromUnitVectors(between(`upperarm_${s}`, `lowerarm_${s}`).normalize(), E.clone().sub(S).normalize());
      aim(`upperarm_${s}`, swing, k);
      const dir = W.clone().sub(E), natural = A.palm.clone().normalize().applyQuaternion(Q().setFromUnitVectors(between(`lowerarm_${s}`, `hand_${s}`).normalize(), dir.clone().normalize()));
      aim(`lowerarm_${s}`, basis(dir, palm.clone().normalize().multiplyScalar(1.6).add(natural)).multiply(A.fore), k);
      aim(`hand_${s}`, basis(fingers, palm).multiply(A.hand), k);
      if (flat > .01) { // fingers spread and pressed straight
        const out = V().crossVectors(palm, fingers).normalize().multiplyScalar(s === "l" ? -1 : 1), up = fingers.clone().normalize(); // towards the little finger
        for (const [f, fan] of [["index", -.13], ["middle", -.02], ["ring", .10], ["pinky", .24]] as const) {
          const want = up.clone().addScaledVector(out, fan).normalize();
          for (const i of [1, 2]) { const name = `${f}_0${i}_${s}`; aim(name, Q().setFromUnitVectors(between(name, `${f}_0${i + 1}_${s}`).normalize(), want), flat); }
          bones[`${f}_03_${s}`].quaternion.identity();
        }
        const thumb = up.clone().multiplyScalar(.75).addScaledVector(out, -.85).normalize();
        aim(`thumb_02_${s}`, Q().setFromUnitVectors(between(`thumb_02_${s}`, `thumb_03_${s}`).normalize(), thumb), flat * .8);
      }
      bones[`hand_${s}`].updateMatrixWorld(true);
    },
    face(shapes: Record<string, number>) {
      for (const mesh of meshes) {
        const names = mesh.morphTargetDictionary;
        if (names) for (const key in names) mesh.morphTargetInfluences![names[key]] = shapes[key] || 0;
      }
    },
  };
}
type Actor = ReturnType<typeof createActor>;

/** Lays a recorded body on an actor. `head` is how much of the recorded head is kept: whoever acts or looks has the rest. */
function layBody(actor: Actor, body: Body, head = .6) {
  body.bones.forEach((name, i) => {
    const bone = actor.bones[name]; if (!bone) return;
    bone.quaternion.fromArray(body.turns, i * 4);
    if (head < 1 && (name === "head" || name === "neck_01")) { const q = bone.quaternion, w = Math.sign(q.w) || 1; q.set(q.x * head, q.y * head, q.z * head, w * (1 - head) + q.w * head).normalize(); }
  });
}
/** Hands are never flat: each finger bends a little more than the one before. `s` is the hand, `bend` 0 to 1. */
function curl(actor: Actor, s: "l" | "r", bend: number, time = 0) {
  const side = s === "l" ? -1 : 1;
  (["index", "middle", "ring", "pinky"] as const).forEach((finger, i) => {
    const b = bend + .05 * i + .03 * Math.sin(time * .7 + i * 1.3);
    for (const j of [1, 2, 3]) actor.turn(`${finger}_0${j}_${s}`, 0, 0, side * b * (j === 1 ? .75 : 1.15));
  });
  for (const j of [1, 2, 3]) actor.turn(`thumb_0${j}_${s}`, 0, 0, side * bend * .25);
}

/** Puts a small thing in somebody's hand. */
function give(THREE: Three, a: Actor, what: NonNullable<Part["hold"]>) {
  const from = a.meshes[0].material as ThreeTypes.ShaderMaterial, m = from.clone(), box = new THREE.BoxGeometry(...what.size);
  m.uniforms = { ...from.uniforms, kind: { value: what.glow ? 9 : 6 }, tint: { value: new THREE.Color().setRGB(...what.colour, THREE.LinearSRGBColorSpace) } };
  box.setAttribute("color", new THREE.BufferAttribute(new Float32Array(24 * 4).fill(1), 4));
  const thing = new THREE.Mesh(box, m); a.bones[`hand_${what.hand}`].add(thing); thing.position.set(...what.at); thing.rotation.set(...(what.tilt || [0, 0, 0]));
  return thing;
}

/** The cast, drawn into a texture the glass pass can read. Shares the stage's WebGL context. */
export function createCast(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement) {
  let kit: { THREE: Three; renderer: ThreeTypes.WebGLRenderer; scene: ThreeTypes.Scene; camera: ThreeTypes.PerspectiveCamera; plate: ThreeTypes.Mesh; behind: ThreeTypes.Texture; target: ThreeTypes.WebGLRenderTarget; uniforms: Record<string, { value: any }> } | null = null;
  let lead: Actor | null = null, seat: Actor | null = null, mover: Mover = createMover(), phone: ThreeTypes.Mesh | null = null, dead = false, wanted = "", blinkAt = 1.5, last = 0;

  const setup = (THREE: Three) => {
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
    renderer.autoClear = false; renderer.shadowMap.enabled = false;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .05, 12), behind = new THREE.Texture();
    // The room behind them is painted by the stage; this lays it down first so edges blend into it.
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: behind }, sharp: { value: 0 } },
      vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "varying vec2 q; uniform sampler2D t; uniform float sharp; void main(){ gl_FragColor = texture2D(t, q); if (sharp > .5) gl_FragColor.a = 1.; }" }));
    plate.frustumCulled = false; plate.renderOrder = -1; scene.add(plate);
    const uniforms = Object.fromEntries(["key", "keyC", "back", "backC", "fill"].map(n => [n, { value: new THREE.Vector3() }])) as Record<string, { value: any }>;
    uniforms.dim = { value: 1 };
    const target = new THREE.WebGLRenderTarget(16, 16, { samples: 4, depthBuffer: true });
    kit = { THREE, renderer, scene, camera, plate, behind, target, uniforms };
  };
  const join = async (name: string) => {
    const file = await fetchPerson(name);
    if (!file || dead) return null;
    if (!kit) setup(file.THREE);
    const actor = createActor(file.THREE, file.copy(file.scene) as ThreeTypes.Group, kit!.uniforms);
    kit!.scene.add(actor.root); return actor;
  };
  const leave = (actor: Actor | null) => { if (actor) { actor.root.removeFromParent(); actor.dispose(); } };

  const print = (plate: WebGLTexture, w: number, h: number) => {
    const { renderer, scene, camera, target, behind } = kit!;
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    const known = (renderer.properties as any).get(behind); known.__webglTexture = plate; known.__webglInit = true;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    renderer.resetState(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.resetState();
    gl.bindVertexArray(null); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    return (renderer.properties as any).get(target.texture).__webglTexture as WebGLTexture;
  };

  // ── People in a cutaway ──
  interface Player { actor: Actor; extra: Extra; part: Part; mover: Mover; base: ThreeTypes.Vector3 | null; hips: Triple; look: Triple; turn: number; go: [number, number]; walked: [number, number]; face: Record<string, number>; talk: number; next: number; blink: number }
  let players: Player[] = [], shot = 0, shotTime = 0;
  const ease = (from: number, to: number, dt: number, over: number) => from + (to - from) * (1 - Math.exp(-dt * 3 / Math.max(.05, over)));
  const act = (THREE: Three, one: Player, time: number, dt: number) => {
    const { actor: a, extra: x, part, mover } = one, beats = part.beats || [];
    let want: Required<Omit<Beat, "move" | "from">> = { t: 0, over: .8, look: x.look || [0, 0, 0], turn: 0, go: [0, 0], face: {}, talk: 0 };
    beats.forEach((b, i) => {
      if (b.t > time) return;
      want = { ...want, ...b, over: b.over ?? .8 };
      if (i >= one.next) { one.next = i + 1; if (b.move) mover.to(b.move, b.over ?? .9, b.from); }
    });
    for (let i = 0; i < 3; i++) one.look[i] = ease(one.look[i], want.look[i], dt, want.over);
    one.turn = ease(one.turn, want.turn, dt, want.over); one.talk = ease(one.talk, want.talk, dt, .2);
    for (let i = 0; i < 2; i++) { one.go[i] = ease(one.go[i], want.go[i], dt, want.over); one.walked[i] += one.go[i] * dt; }
    for (const key of new Set([...Object.keys(one.face), ...Object.keys(want.face)])) one.face[key] = ease(one.face[key] || 0, want.face[key] || 0, dt, want.over);
    const body = mover.step(dt); if (!body) return;
    layBody(a, body, .65);
    const more = (name: string, k: number) => a.bones[name].quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(one.look[1] * k, one.look[0] * k, one.look[2] * k, "YXZ")));
    more("neck_01", .35); more("head", .65);
    const breath = Math.sin(time * 1.6); a.bones.spine_03.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(breath * .010, 0, 0)));
    const holding = mover.name === "phone" || mover.name === "seatphone";
    curl(a, "l", part.hold?.hand === "l" || holding ? .62 : .28, time); curl(a, "r", part.hold?.hand === "r" ? .55 : .28, time + 5);
    a.root.rotation.y = x.turn + one.turn; a.root.scale.setScalar(x.scale || 1); a.root.updateMatrixWorld(true);
    if (!one.base) { one.base = new THREE.Vector3(...x.head).sub(a.at("head")).add(a.root.position); one.hips = [...body.hips]; }
    const drift = new THREE.Vector3(body.hips[0] - one.hips[0], body.hips[1] - one.hips[1], body.hips[2] - one.hips[2]).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.root.rotation.y);
    a.root.position.copy(one.base).add(drift).add(new THREE.Vector3(one.walked[0], 0, one.walked[1])); a.root.updateMatrixWorld(true);
    one.blink -= dt; if (one.blink < -.18) one.blink = 1.2 + 3.2 * Math.abs(Math.sin(time * 77.7 + x.head[0] * 9));
    const blink = one.blink < 0 ? Math.sin(clamp(-one.blink / .18) * 3.14159) : 0, mouth = Math.sin(time * 7.3) * Math.sin(time * 3.1 + 1), speaks = one.talk * (.55 + .45 * Math.sin(time * 9.1)) * (Math.sin(time * 1.9) > -.5 ? 1 : .15);
    a.face({ sad: .15, ...one.face, open: (one.face.open || 0) + speaks * .8, wide: speaks * Math.max(0, mouth) * .8, round: speaks * Math.max(0, -mouth) * .9, blink: Math.max(blink, one.face.blink || 0) });
  };

  return {
    /** The people of a cutaway, or nobody. Resolves when they are there. */
    async enter(plate: Plate | null, parts: Part[] = []) {
      const turn = ++shot; for (const one of players) leave(one.actor); players = [];
      if (!plate) return;
      const actors = await Promise.all(plate.people.map(x => join(x.who)));
      if (turn !== shot || dead) { actors.forEach(leave); return; }
      const { THREE } = kit!; shotTime = 0;
      plate.people.forEach((x, i) => {
        const a = actors[i]; if (!a) return;
        const part = parts[i] || {}, own = a.own, tone = (name: string, c: Triple | null | undefined, plain: Triple) => a.tints[name]?.setRGB(...(c || plain), THREE.LinearSRGBColorSpace);
        own.plated.value = 1; own.soft.value = part.soft ?? .40; own.grey.value = x.grey || 0; a.root.visible = false;
        own.sh.value.forEach((v: ThreeTypes.Vector3, k: number) => v.fromArray(x.light, k * 3));
        tone("shirt", x.shirt, [.19, .18, .165]); tone("coat", x.coat, [.40, .045, .03]); tone("skin", null, [.36, .185, .105]);
        if (x.plain) for (const m of a.meshes) if (/vest$/.test(m.name)) { const u = (m.material as ThreeTypes.ShaderMaterial).uniforms; u.kind = { value: 4 }; u.tint = { value: new THREE.Color().setRGB(.034, .040, .058, THREE.LinearSRGBColorSpace) }; }
        if (part.hold) give(THREE, a, part.hold);
        if (x.move === "phone" || x.move === "seatphone") give(THREE, a, { hand: "l", size: [.012, .145, .070], at: [-.030, -.085, .010], colour: [.012, .012, .014] });
        players.push({ actor: a, extra: x, part, mover: createMover(x.move, x.from || 0), base: null, hips: [0, 0, 0], look: [...(x.look || [0, 0, 0])] as Triple, turn: 0, go: [0, 0], walked: [0, 0], face: {}, talk: 0, next: 0, blink: .6 + i });
      });
    },
    /** Draws them into `plate`'s picture. Null while nobody is there. */
    drawPlate(picture: WebGLTexture, plate: Plate, w: number, h: number, dt: number): WebGLTexture | null {
      if (!kit || !players.length) return null;
      const { THREE, camera } = kit; shotTime += dt;
      if (lead) lead.root.visible = false; if (seat) seat.root.visible = false;
      for (const one of players) { act(THREE, one, shotTime, dt); one.actor.root.visible = !!one.base; one.actor.own.room.value = kit.behind; one.actor.own.page.value.set(w, h); }
      camera.position.set(...plate.at); camera.quaternion.set(...plate.turn); camera.fov = plate.fov; camera.aspect = w / h; camera.near = .05; camera.far = 60; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      const room = (kit.plate.material as ThreeTypes.ShaderMaterial).uniforms.sharp; room.value = 1;   // the lens already blurred the room, in Blender
      const out = print(picture, w, h); room.value = 0;
      for (const one of players) one.actor.root.visible = false;
      if (lead) lead.root.visible = true; if (seat) seat.root.visible = true; camera.far = 12;
      return out;
    },
    /** Who is in this scene. They appear as soon as they are loaded. */
    cast(set: SetName, look: Look) {
      wanted = look.who; leave(lead); leave(seat); lead = seat = null; blinkAt = 1.5; last = 0; mover = createMover(); phone = null;
      void join(look.who).then(a => { if (a && wanted === look.who && !lead) lead = a; else leave(a); });
      if (set === "bed") void join("chair").then(a => { seat = a; });
    },
    get ready() { return !!lead; },
    /** What the body does from now on (story_moves.ts). */
    move(...what: Parameters<Mover["to"]>) { mover.to(...what); },
    /** Pose everyone and draw them over `plate`. Returns the picture, or null if nobody is here yet. */
    draw(plate: WebGLTexture, w: number, h: number, set: SetName, look: Look, pose: Pose, time: number, acting: Performance | null = null, share = 0): WebGLTexture | null {
      if (!kit || !lead) return null;
      const { THREE, camera, uniforms: u } = kit, bed = set === "bed", bus = set === "bus", v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const dt = Math.min(.2, time - last); last = time;

      // ── Light: one cool key, one warm lamp behind, as the room is painted.
      u.key.value.set(...(bed ? [.8, .35, .1] : bus ? [-.45, -.45, .85] : [-.75, .35, .55]) as [number, number, number]).normalize();
      u.back.value.set(...(bed ? [.7, .5, -.6] : [.35, .75, -.6]) as [number, number, number]).normalize();
      const flicker = 1 + .08 * Math.sin(time * 11) * Math.sin(time * 3.7);
      u.keyC.value.set(...(bed ? [2.1, 1.25, .66] : bus ? [1.0, 1.42, 1.95] : [.62 * flicker, .76 * flicker, .92 * flicker]) as [number, number, number]);
      u.backC.value.set(...(bed ? [2, 1.3, .7] : bus ? [.5, .3, .14] : [3.4, 2, .95]) as [number, number, number]);
      u.fill.value.set(...(bed ? [.085, .10, .14] : [.026, .030, .038]) as [number, number, number]);
      u.dim.value = pose.light;

      // ── Her.
      const a = lead, H = look.height ?? 1.66, stoop = look.stoop ?? 0;
      const idle = (rate: number, amount: number, phase = 0) => amount * Math.sin(time * rate + phase);
      const body = mover.step(dt), add = (name: string, x: number, y: number, z: number) => { if (!body) { a.turn(name, x, y, z); return; } a.bones[name].quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ"))); };
      if (body) layBody(a, body);
      const played = acting ? share : 0, still = (1 - .7 * played) * (body ? .35 : 1);   // an actor's head never needs the made-up sway
      const yaw = -(pose.yaw + (idle(.9, .035) + idle(2.3, .012)) * still) + (acting?.turn || 0) * played, pitch = pose.pitch + idle(1.3, .018) * still + pose.talk * .05 * Math.sin(time * 5.1) - (acting?.up || 0) * played, roll = -(pose.roll + idle(.8, .015) * still) - (acting?.tilt || 0) * played;
      const breath = Math.sin(time * 1.6), sob = pose.shake * (Math.sin(time * 17) * .6 + Math.sin(time * 9.3) * .4);
      const lean = .10 * clamp(pose.near) + .05 * pose.hand;
      a.root.position.set(0, 0, 0); a.root.rotation.y = pose.round;
      add("spine_01", stoop * .28 + lean * .6, yaw * .06, 0);
      add("spine_02", stoop * .30 + lean * .4, yaw * .08, roll * .10);
      add("spine_03", stoop * .34 + breath * .010 + sob * .035, yaw * .14, roll * .15);
      add("neck_01", -stoop * .10 - lean * .4 + pitch * .35, yaw * .27, roll * .30);
      add("head", -stoop * .68 - lean * .6 + pitch * .60 - sob * .02, yaw * .45, roll * .45);
      const shrug = breath * .014 + pose.shake * .10 + sob * .05;
      add("clavicle_l", 0, 0, shrug + .22 * smooth(.2, 1, pose.hand)); add("clavicle_r", 0, 0, -shrug);
      if (!body) for (const s of ["l", "r"]) for (const b of ["upperarm", "lowerarm", "hand"]) a.turn(`${b}_${s}`, b === "lowerarm" ? -.12 : 0, 0, 0);
      const holding = mover.name === "phone" || mover.name === "seatphone";
      curl(a, "l", holding ? .62 : .28, time); curl(a, "r", .28, time + 5);
      a.root.updateMatrixWorld(true);
      // Keep her eyes where the camera is framed, however bent she is.
      const head = a.at("head"), depth = bed ? .62 - .30 * pose.near : .62 - .22 * pose.near, rise = a.rest.eye_l.y - a.rest.head.y;
      // They sway as the recorded person did, less in a close-up, and always about the place the camera is framed on.
      const loose = body ? .85 / Math.max(1, pose.zoom * pose.zoom) : 0, sway = v(0, 0, 0);
      if (body) { const mean = body.head, own = a.size; const turned = v(...mean).multiplyScalar(own).applyAxisAngle(v(0, 1, 0), pose.round), hips = v(...body.hips).applyAxisAngle(v(0, 1, 0), pose.round); sway.set(clamp(head.x + hips.x - turned.x, -.16, .16), clamp(head.y + hips.y - turned.y, -.06, .06), clamp(head.z + hips.z - turned.z, -.14, .10)).multiplyScalar(loose); }
      head.sub(sway);
      a.root.position.set(pose.x + idle(.7, .006) * (body ? 0 : 1) - head.x, H - .11 - rise - head.y + pose.shake * .008 * Math.sin(time * 17), -(depth - stoop * .10) - head.z);
      a.root.updateMatrixWorld(true);

      if (holding && !phone) phone = give(THREE, a, { hand: "l", size: [.012, .145, .070], at: [-.030, -.085, .010], colour: [.012, .012, .014] }); // your phone, in the hand that is at the ear
      if (phone) phone.visible = holding;

      // The hand that comes up to the glass, palm flat.
      if (pose.hand > .002) {
        const up = clamp(pose.hand), touch = smooth(.55, .95, up), from = a.at("hand_l"), palm = v(pose.handX, pose.handY - .055 * a.size, -.034 - .02 * (1 - touch));
        const wrist = from.lerp(palm, up); wrist.z += .10 * Math.sin(up * 3.14159) * (1 - up);
        const tip = v(0, 1, 0).applyAxisAngle(v(1, 0, 0), .5 * (1 - touch)), face = v(0, 0, 1).applyAxisAngle(v(1, 0, 0), .5 * (1 - touch));
        a.reach("l", wrist, tip.add(v(-.04, 0, 0)), face, up, v(.55, -1, -.35), touch);
      }
      // Eyes: on you, unless she cannot look at you.
      const away = smooth(.22, .5, Math.abs(pose.yaw) + Math.max(0, pose.pitch) * 1.1), dart = Math.floor(time * 1.3), jump = (k: number) => (Math.sin(dart * 91.7 + k) * 43758.5 % 1) * .035;
      const look3 = (actor: Actor, at: ThreeTypes.Vector3, lookAway: number) => {
        for (const s of ["l", "r"]) {
          const bone = actor.bones[`eye_${s}`]; if (!bone) return;
          bone.quaternion.identity(); bone.updateMatrixWorld(true);
          const d = bone.parent!.worldToLocal(at.clone()).sub(bone.position);
          const y = clamp(Math.atan2(d.x, d.z), -.5, .5) * (1 - lookAway) + jump(1), x = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -.35, .35) * (1 - lookAway) + .12 * lookAway + jump(2);
          bone.rotation.set(x, y, 0, "YXZ");
        }
      };
      camera.position.set(0, bed ? 1.02 : bus ? 1.41 : 1.52, bed ? .80 : 1.05);
      look3(a, camera.position, away);

      // Face.
      blinkAt -= dt; if (blinkAt < -.18) blinkAt = 1.2 + 3.2 * Math.abs(Math.sin(time * 77.7));
      const blink = blinkAt < 0 ? Math.sin(clamp(-blinkAt / .18) * 3.14159) : 0, talk = pose.talk, mouth = Math.sin(time * 7.3) * Math.sin(time * 3.1 + 1), cry = clamp(pose.cry);
      // Under an actor the looks set by hand only lean the face one way; tears are nobody else's to give.
      const under = 1 - .62 * played, shut = Math.max(blink, cry * .30, Math.max(0, pose.pitch) * .55, pose.tired * .42), take: Record<string, number> = {};
      if (acting) for (const key in acting.shapes) take[key] = acting.shapes[key] * played;
      a.face({ ...take, open: talk * .95 + cry * .12, wide: talk * Math.max(0, mouth) * .8, round: talk * Math.max(0, -mouth) * .9, smile: pose.smile * (1 - talk * .35) * under, sad: pose.sad * (1 - .5 * pose.smile) * under, cry: cry * .8 * (1 - .3 * played),
        angry: pose.angry * under, brows: (pose.brows + talk * .18 * Math.max(0, Math.sin(time * 2.3))) * under, blink: Math.max(shut, take.blink || 0) });
      a.own.grey.value = look.grey; a.own.seen.value = clamp(pose.here);
      a.tints.shirt?.setRGB(...(look.shirt ?? [.19, .18, .165]) as [number, number, number], THREE.LinearSRGBColorSpace);
      a.tints.coat?.setRGB(...look.coat, THREE.LinearSRGBColorSpace); a.tints.skin?.setRGB(...(look.skin ?? [.36, .185, .105]) as [number, number, number], THREE.LinearSRGBColorSpace);

      if (seat) { seat.root.position.set(pose.x, H - 1.36, -.86); seat.tints.chair?.setRGB(.05, .075, .08, THREE.LinearSRGBColorSpace); seat.root.updateMatrixWorld(true); }

      // ── Camera: the same lens the room was painted with.
      camera.fov = 2 * Math.atan(.5 / (bed ? 1.42 : bus ? 2.1 : 1.85)) * 180 / Math.PI; camera.aspect = w / h; camera.rotation.set(bed ? .20 : 0, 0, bed ? .10 : 0, "ZYX");
      if (Math.abs(pose.orbit) > .001) { // round to the side of their head, for a profile
        const o = a.at("head"), arm = camera.position.clone().sub(o).applyAxisAngle(v(0, 1, 0), pose.orbit);
        camera.position.copy(o).add(arm); camera.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), pose.orbit));
      } camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      return print(plate, w, h);
    },
    dispose() { dead = true; shot++; for (const one of players) leave(one.actor); players = []; leave(lead); leave(seat); lead = seat = null; if (kit) { kit.target.dispose(); kit.plate.geometry.dispose(); (kit.plate.material as ThreeTypes.Material).dispose(); kit.renderer.dispose(); } },
  };
}
