// Everyone you see in the story scenes, modelled in Blender by src/scripts/build-story-people.py (one GLB each in
// assets/models/story). This file brings them to life on the story canvas: it turns a Pose (story_stage.ts) into
// bones and face shapes, and draws them with a little lighting of its own. No game lights, no game shaders.
// Space here is three's: x right, y up, z towards the viewer. The glass is at z 0 and she faces it.
import { createGLTFLoader } from "./three_loaders";
import type * as ThreeTypes from "three";
import type { Look, Pose, SetName } from "./story_stage";

type Three = typeof ThreeTypes;
interface Loaded { THREE: Three; scene: ThreeTypes.Group }
const files = new Map<string, Promise<Loaded | null>>();
let library: Promise<{ THREE: Three; loader: any }> | null = null;

/** Fetch someone before they are needed. Safe to call as often as you like. */
export function fetchPerson(name: string) {
  let file = files.get(name);
  if (!file) {
    library ||= Promise.all([import("three"), import("three/examples/jsm/loaders/GLTFLoader.js")])
      .then(([THREE, { GLTFLoader }]) => ({ THREE: THREE as Three, loader: createGLTFLoader(THREE, GLTFLoader) }));
    file = library.then(async ({ THREE, loader }) => ({ THREE, scene: (await loader.loadAsync(`../assets/models/story/${name}.glb`)).scene as ThreeTypes.Group }))
      .catch(error => { console.warn(`Story: ${name} could not be loaded`, error); files.delete(name); return null; });
    files.set(name, file);
  }
  return file;
}

// What each mesh is made of; the number is `kind` in the shader.
const KIND: Record<string, number> = { skin: 0, mouth: 1, lash: 2, hair: 3, coat: 4, shirt: 5, trim: 6, paper: 7, eye: 8, chair: 9 };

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
uniform float grey, dim, seen;
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  if (h2(gl_FragCoord.xy) > seen) discard; // someone walking out of the dark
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
  else if (kind == 8) { alb = vC.rgb; gloss = 1.2; tight = 220.; ao = .75; }
  else if (kind == 6) { gloss = .5; tight = 40.; }
  float kd = dot(n, key), bd = dot(n, back);
  // Skin lets red light round the corner.
  vec3 wrap = kind == 0 ? clamp((kd + vec3(.55,.35,.28)) / vec3(1.55,1.35,1.28), 0., 1.) : vec3(max((kd + soft) / (1. + soft), 0.));
  // A grade that crushes shadows needs its faces lit up a stop, the way a gaffer would.
  if (kind == 0) alb *= 1.75;
  if (kind == 8) alb *= 1.3;
  vec3 lit = alb * (keyC * wrap * mix(.55, 1., ao) + fill * (.75 + .25 * n.y) ) * ao;
  float edge = 1. - max(dot(n, v), 0.);
  float past = smoothstep(.12, .85, open);
  lit += alb * backC * max(bd, 0.) * .75 * past;
  lit += (alb * .7 + .03) * backC * pow(edge, 3.) * .55 * max(bd + .45, 0.) * past;
  if (kind == 0) lit += alb * vec3(1.,.22,.10) * backC * pow(edge, 2.) * max(bd + .55, 0.) * .22 * past; // light through ears and cheeks
  if (gloss > 0.) {
    vec3 hk = normalize(key + v), hb = normalize(back + v);
    lit += gloss * (keyC * pow(max(dot(n, hk), 0.), tight) + .6 * backC * pow(max(dot(n, hb), 0.), tight)) * mix(.3, 1., open);
  }
  gl_FragColor = vec4(sqrt(clamp(lit * dim / 3., 0., 1.)), clamp(-vW.z / 1.7, 0., 1.)); // as the glass pass reads it: distance in alpha
}`;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** One actor. Every bone is bound facing the world's axes, so bones can be aimed in world terms. */
function createActor(THREE: Three, model: ThreeTypes.Group, uniforms: Record<string, { value: any }>) {
  const root = new THREE.Group(); root.add(model);
  const bones: Record<string, ThreeTypes.Object3D> = {}, meshes: ThreeTypes.SkinnedMesh[] = [], used: ThreeTypes.Material[] = [];
  const own = { grey: { value: 0 }, seen: { value: 1 } }, tints: Record<string, ThreeTypes.Color> = {};
  model.traverse((node: any) => {
    if (node.isBone) bones[node.name] = node;
    if (!node.isMesh) return;
    meshes.push(node); node.frustumCulled = false;
    const kind = node.name.replace(/^.*_/, ""), g = node.geometry;
    if (!g.attributes.color) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4).fill(1), 4));
    const face = node.userData.face ||= node.material.map || null;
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
    dispose() { for (const m of used) m.dispose(); for (const mesh of meshes) { mesh.geometry.dispose(); mesh.userData.face?.dispose(); } },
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

/** The cast, drawn into a texture the glass pass can read. Shares the stage's WebGL context. */
export function createCast(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement) {
  let kit: { THREE: Three; renderer: ThreeTypes.WebGLRenderer; scene: ThreeTypes.Scene; camera: ThreeTypes.PerspectiveCamera; plate: ThreeTypes.Mesh; behind: ThreeTypes.Texture; target: ThreeTypes.WebGLRenderTarget; uniforms: Record<string, { value: any }> } | null = null;
  let lead: Actor | null = null, child: Actor | null = null, seat: Actor | null = null, dead = false, wanted = "", blinkAt = 1.5, last = 0;

  const setup = (THREE: Three) => {
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
    renderer.autoClear = false; renderer.shadowMap.enabled = false;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .05, 12), behind = new THREE.Texture();
    // The room behind them is painted by the stage; this lays it down first so edges blend into it.
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: behind } },
      vertexShader: "varying vec2 q; void main(){ q = uv; gl_Position = vec4(position.xy, 0., 1.); }", fragmentShader: "varying vec2 q; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, q); }" }));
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
    const actor = createActor(file.THREE, file.scene, kit!.uniforms);
    kit!.scene.add(actor.root); return actor;
  };
  const leave = (actor: Actor | null) => { if (actor) { actor.root.removeFromParent(); actor.dispose(); } };

  return {
    /** Who is in this scene. They appear as soon as they are loaded. */
    cast(set: SetName, look: Look, withChild: boolean) {
      wanted = look.who; leave(lead); leave(child); leave(seat); lead = child = seat = null; blinkAt = 1.5; last = 0;
      void join(look.who).then(a => { if (a && wanted === look.who && !lead) lead = a; else leave(a); });
      if (withChild) void join("child_3").then(a => { child = a; });
      if (set === "bed") void join("chair").then(a => { seat = a; });
    },
    get ready() { return !!lead; },
    /** Pose everyone and draw them over `plate`. Returns the picture, or null if nobody is here yet. */
    draw(plate: WebGLTexture, w: number, h: number, set: SetName, look: Look, pose: Pose, time: number): WebGLTexture | null {
      if (!kit || !lead) return null;
      const { THREE, renderer, scene, camera, target, uniforms: u } = kit, bed = set === "bed", bus = set === "bus", v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const dt = Math.min(.2, time - last); last = time;

      // ── Light: one cool key, one warm lamp behind, as the room is painted.
      u.key.value.set(...(bed ? [.8, .35, .1] : bus ? [-.45, -.45, .85] : [-.75, .35, .55]) as [number, number, number]).normalize();
      u.back.value.set(...(bed ? [.7, .5, -.6] : [.35, .75, -.6]) as [number, number, number]).normalize();
      const flicker = 1 + .08 * Math.sin(time * 11) * Math.sin(time * 3.7);
      u.keyC.value.set(...(bed ? [2.1, 1.25, .66] : bus ? [.62, .92, 1.3] : [.52 * flicker, .60 * flicker, .70 * flicker]) as [number, number, number]);
      u.backC.value.set(...(bed ? [2, 1.3, .7] : bus ? [.5, .3, .14] : [3.4, 2, .95]) as [number, number, number]);
      u.fill.value.set(...(bed ? [.17, .18, .21] : [.045, .046, .052]) as [number, number, number]);
      u.dim.value = pose.light;

      // ── Her.
      const a = lead, H = look.height ?? 1.66, stoop = look.stoop ?? 0;
      const idle = (rate: number, amount: number, phase = 0) => amount * Math.sin(time * rate + phase);
      const yaw = -(pose.yaw + idle(.9, .035) + idle(2.3, .012)), pitch = pose.pitch + idle(1.3, .018) + pose.talk * .05 * Math.sin(time * 5.1), roll = -(pose.roll + idle(.8, .015));
      const breath = Math.sin(time * 1.6), sob = pose.shake * (Math.sin(time * 17) * .6 + Math.sin(time * 9.3) * .4);
      const lean = .10 * clamp(pose.near) + .05 * pose.hand;
      a.root.position.set(0, 0, 0);
      a.turn("spine_01", stoop * .28 + lean * .6, yaw * .06, 0);
      a.turn("spine_02", stoop * .30 + lean * .4, yaw * .08, roll * .10);
      a.turn("spine_03", stoop * .34 + breath * .008 + sob * .035, yaw * .14, roll * .15);
      a.turn("neck_01", -stoop * .10 - lean * .4 + pitch * .35, yaw * .27, roll * .30);
      a.turn("head", -stoop * .68 - lean * .6 + pitch * .60 - sob * .02, yaw * .45, roll * .45);
      const shrug = breath * .012 + pose.shake * .10 + sob * .05;
      a.turn("clavicle_l", 0, 0, shrug + .22 * smooth(.2, 1, pose.hand)); a.turn("clavicle_r", 0, 0, -shrug);
      for (const s of ["l", "r"]) for (const b of ["upperarm", "lowerarm", "hand"]) a.turn(`${b}_${s}`, b === "lowerarm" ? -.12 : 0, 0, 0);
      for (const name in a.bones) if (/_0\d_[lr]$/.test(name)) a.bones[name].quaternion.identity();
      a.root.updateMatrixWorld(true);
      // Keep her eyes where the camera is framed, however bent she is.
      const head = a.at("head"), depth = bed ? .62 - .30 * pose.near : .62 - .22 * pose.near, rise = a.rest.eye_l.y - a.rest.head.y;
      a.root.position.set(pose.x + idle(.7, .006) - head.x, H - .11 - rise - head.y + pose.shake * .008 * Math.sin(time * 17), -(depth - stoop * .10) - head.z);
      a.root.updateMatrixWorld(true);

      // The hand that comes up to the glass, palm flat, meeting yours.
      if (pose.hand > .002) {
        const up = clamp(pose.hand), touch = smooth(.55, .95, up), from = a.at("hand_l"), palm = v(pose.handX, pose.handY - .055 * a.size, -.034 - .02 * (1 - touch));
        const wrist = from.lerp(palm, up); wrist.z += .10 * Math.sin(up * 3.14159) * (1 - up);
        const tip = v(0, 1, 0).applyAxisAngle(v(1, 0, 0), .5 * (1 - touch)), face = v(0, 0, 1).applyAxisAngle(v(1, 0, 0), .5 * (1 - touch));
        a.reach("l", wrist, tip.add(v(-.04, 0, 0)), face, up, v(.55, -1, -.35), touch);
      }
      // The other one: a letter, or a child on the hip.
      const held = look.paper ? 1 : pose.child;
      if (held > .002) {
        const chest = a.at("spine_03"), top = a.at("neck_01");
        if (look.paper) a.reach("r", v(top.x - .135, top.y - .375, top.z + .25), v(.35, .80, .12), v(.18, .40, -.85), held, v(-.7, -1, -.1));
        else a.reach("r", v(top.x - .20, top.y - .38, chest.z + .315), v(.95, .22, -.05), v(.05, .1, -1), held, v(-.8, -1, .1));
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
      camera.position.set(0, bed ? 1.02 : 1.52, bed ? .80 : 1.05);
      look3(a, camera.position, look.paper && pose.pitch > .2 ? 1 : away);

      // Face.
      blinkAt -= dt; if (blinkAt < -.18) blinkAt = 1.2 + 3.2 * Math.abs(Math.sin(time * 77.7));
      const blink = blinkAt < 0 ? Math.sin(clamp(-blinkAt / .18) * 3.14159) : 0, talk = pose.talk, mouth = Math.sin(time * 7.3) * Math.sin(time * 3.1 + 1), cry = clamp(pose.cry);
      a.face({ open: talk * .95 + cry * .12, wide: talk * Math.max(0, mouth) * .8, round: talk * Math.max(0, -mouth) * .9, smile: pose.smile * (1 - talk * .35), sad: pose.sad * (1 - .5 * pose.smile), cry: cry * .8,
        angry: pose.angry, brows: pose.brows + talk * .18 * Math.max(0, Math.sin(time * 2.3)), blink: Math.max(blink, cry * .30, Math.max(0, pose.pitch) * .55) });
      a.own.grey.value = look.grey; a.own.seen.value = clamp(pose.here);
      a.tints.shirt?.setRGB(...(look.shirt ?? [.19, .18, .165]) as [number, number, number], THREE.LinearSRGBColorSpace);
      a.tints.coat?.setRGB(...look.coat, THREE.LinearSRGBColorSpace); a.tints.skin?.setRGB(...(look.skin ?? [.36, .185, .105]) as [number, number, number], THREE.LinearSRGBColorSpace);

      // ── The someone she brings, hiding against her neck.
      if (child) {
        child.root.visible = pose.child > .02;
        if (child.root.visible) {
          const c = child, hip = a.at("neck_01"), hide = pose.childTurn;
          const q = -hide * .75;
          c.root.position.set(0, 0, 0); c.root.rotation.set(0, q * .45, .06, "YXZ");
          c.turn("spine_03", .05, q * .1, 0); c.turn("neck_01", .10 * Math.abs(hide), q * .5, 0); c.turn("head", .10 * Math.abs(hide), q * .75, -.10 * hide);
          for (const s of ["l", "r"]) { c.turn(`upperarm_${s}`, -.35, 0, 0); c.turn(`lowerarm_${s}`, -.9, 0, 0); c.turn(`hand_${s}`, 0, 0, 0); }
          c.root.updateMatrixWorld(true);
          const ch = c.at("head"); c.root.position.set(hip.x - .205 - ch.x, hip.y - .045 - (1 - pose.child) * .5 - ch.y + idle(1.1, .004), hip.z + .10 - ch.z); c.root.updateMatrixWorld(true);
          if (pose.wave > .01) { const sh = c.at("upperarm_r"); c.reach("r", v(sh.x - .085 + .030 * Math.sin(time * 9), sh.y + .125, sh.z + .10), v(-.1 + .35 * Math.sin(time * 9), 1, .05), v(0, .05, 1), pose.wave, v(-1, -.8, 0), pose.wave); }
          look3(c, hide > -.35 ? camera.position : a.at("head"), 0);
          c.face({ smile: .5 * pose.wave, brows: .3, blink });
          c.own.grey.value = 0; c.tints.coat?.setRGB(.52, .29, .035, THREE.LinearSRGBColorSpace); c.tints.skin?.setRGB(.36, .19, .11, THREE.LinearSRGBColorSpace); c.tints.shirt?.setRGB(.5, .48, .44, THREE.LinearSRGBColorSpace);
        }
      }
      if (seat) { seat.root.position.set(pose.x, H - 1.36, -.86); seat.tints.chair?.setRGB(.05, .075, .08, THREE.LinearSRGBColorSpace); seat.root.updateMatrixWorld(true); }

      // ── Camera: the same lens the room was painted with.
      camera.fov = 2 * Math.atan(.5 / (bed ? 1.42 : bus ? 2.1 : 1.85)) * 180 / Math.PI; camera.aspect = w / h; camera.rotation.set(bed ? .20 : 0, 0, bed ? .10 : 0, "ZYX"); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      const known = (renderer.properties as any).get(kit.behind); known.__webglTexture = plate; known.__webglInit = true;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      renderer.resetState(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.resetState();
      gl.bindVertexArray(null); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      return (renderer.properties as any).get(target.texture).__webglTexture as WebGLTexture;
    },
    dispose() { dead = true; leave(lead); leave(child); leave(seat); lead = child = seat = null; if (kit) { kit.target.dispose(); kit.plate.geometry.dispose(); (kit.plate.material as ThreeTypes.Material).dispose(); kit.renderer.dispose(); } },
  };
}
