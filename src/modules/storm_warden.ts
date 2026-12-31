import { createDronePerformance } from './celestial_performance.js';
import type { DroneKind } from './celestial_performance.js';
import { MOTION_JOINTS } from './drone_motion.js';
import type { MotionJoint } from './drone_motion.js';
// Loaded once at boot by whoever shows a drone. Import it from here, so there is only ever one copy of the bank.
export { loadDroneMotion } from './drone_motion.js';
import { finishCrystal, finishPlate, measurePlate, shadePlates } from './drone_finish.js';
import type { FinishKind } from './drone_finish.js';
import { armourUniforms, createArmourDamage } from './armor_damage.js';

// The Storm Warden — procedural skinned enemy character.
//
// Adapted from a standalone Three.js showcase into a per-instance, engine-ready
// factory for UNKNW. Changes vs the original demo:
//   * No renderer/scene/camera/OrbitControls/bloom/HUD/lightning-demo — pure model.
//   * Per-instance: every call builds its own group, bones, skeleton, skinned mesh
//     and materials, so many can exist at once (the demo used module globals).
//   * WebGPU-safe materials only: the original energy parts used a GLSL
//     ShaderMaterial, which the game's WebGPURenderer cannot compile. They are
//     replaced with emissive built-in materials (additive, tone-mapping off) that
//     pulse via emissiveIntensity/opacity — same glow read, WebGPU-compatible.
//   * Self-driving animation via update(dt, enemyRef): idle ↔ move ↔ attack states
//     are derived from the enemy's own world-space movement and live combat state,
//     so no external animation plumbing is needed.
//
// Returns { root, rig, update, setDead, dispose } — root is a THREE.Group that
// stands on y≈0 (feet grounded) so the caller can scale/position it like any model.

// THREE and mergeGeometries are passed in by the caller (matching how the rest of
// this project hands the dynamically-imported THREE to its helper modules), so we
// never statically import three here — keeps a single THREE instance and avoids a
// duplicate copy in the bundle.
// The soft round glow, shared by every suit. The armour's own look is in drone_finish.ts.
let _sharedWardenTex = null;
function getSharedWardenTextures(THREE) {
  if (_sharedWardenTex) return _sharedWardenTex;
  const haze=document.createElement("canvas");
  haze.width=haze.height=96;
  const brush=haze.getContext("2d");
  const light=brush.createRadialGradient(48,48,0,48,48,48);
  light.addColorStop(0,"white");
  light.addColorStop(.23,"rgba(255,255,255,.52)");
  light.addColorStop(.58,"rgba(255,255,255,.12)");
  light.addColorStop(1,"rgba(255,255,255,0)");
  brush.fillStyle=light;
  brush.fillRect(0,0,96,96);
  _sharedWardenTex = { hazeMap:new THREE.CanvasTexture(haze) };
  return _sharedWardenTex;
}

/** Resting float height (rig units) the Warden hovers above its grounded build
 *  pose once update() runs. Callers that measure the model at build time (hit
 *  centres, overhead anchors) add this, scaled, to match the in-play body. */
export const STORM_WARDEN_HOVER = 0.85;

// Stagger consecutive spawns, including recycled characters, even when
// several controllers start their charge on the same frame.
let flightSequence = 0;
const flightOrigin = Math.random() * Math.PI * 2;

/** Heights of the three waist rings below the chest joint, and where the shoulder armour hinges on the chest. */
const WAIST = [-.18, -.29, -.39], PAD_HINGE = { x: .3, y: .42 };
/** Which loose part a chest or pelvis plate belongs to, by where it sits; null when it is fixed to its joint. */
function loosePart(joint: string, vertices: number[]): string | null {
  const mid = [0, 1, 2].map(axis => {
    let low = Infinity, high = -Infinity;
    for (let i = axis; i < vertices.length; i += 3) { low = Math.min(low, vertices[i]); high = Math.max(high, vertices[i]); }
    return (low + high) / 2;
  });
  const side = mid[0] > 0 ? "L" : "R", out = Math.abs(mid[0]);
  if (joint === "pelvis") return mid[2] < .1 ? null : (out > .2 ? "skirtOut" : "skirtIn") + side;
  if (joint !== "chest") return null;
  if (out > .35 && mid[2] > -.2) return "pad" + side;
  if (out < .05 && mid[2] < .1 && mid[1] < -.12) return "waist" + (mid[1] > -.24 ? 0 : mid[1] > -.33 ? 1 : 2);
  return null;
}

// Finished body shapes by kind; suits share them.
const bodies: Record<string, any> = {};

/**
 * Draws a suit's small glowing shapes in one go. They stay where they are in the rig, moved, scaled and faded as before,
 * but on no render layer; one mesh carries copies of them all and asks each where it is and how bright. They only add
 * light, so the order they are drawn in never mattered. WebGL only.
 */
const MAX_LIGHTS = 24;
function joinLights(THREE: any, mergeGeometries: any, parts: any[]) {
  if (!parts.length || parts.length > MAX_LIGHTS) return null;
  const geometry = mergeGeometries(parts.map((part, i) => {
    const from = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry, out = new THREE.BufferGeometry();
    out.setAttribute("position", from.attributes.position.clone());
    out.setAttribute("rbPart", new THREE.BufferAttribute(new Float32Array(from.attributes.position.count).fill(i), 1));
    return out;
  }), false);
  const at = { value: new Float32Array(MAX_LIGHTS * 16) }, tint = { value: new Float32Array(MAX_LIGHTS * 4) };
  const material = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  material.customProgramCacheKey = () => "drone-lights";
  material.onBeforeCompile = (shader: any) => {
    shader.uniforms.rbAt = at; shader.uniforms.rbTint = tint;
    shader.vertexShader = `attribute float rbPart; uniform mat4 rbAt[${MAX_LIGHTS}]; uniform vec4 rbTint[${MAX_LIGHTS}]; varying vec4 vRbTint;\n`
      + shader.vertexShader.replace("#include <project_vertex>", `int part = int(rbPart + .5); vRbTint = rbTint[part];
      vec4 mvPosition = rbAt[part] * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = "varying vec4 vRbTint;\n" + shader.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vRbTint;");
  };
  const mesh = new THREE.Mesh(geometry, material), seen = new THREE.Matrix4();
  mesh.name = "StormWardenLights";
  mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false;
  mesh.onBeforeRender = (_renderer: any, _scene: any, camera: any) => {
    parts.forEach((part, i) => {
      seen.multiplyMatrices(camera.matrixWorldInverse, part.matrixWorld).toArray(at.value, i * 16);
      const { color, opacity } = part.material;
      tint.value[i * 4] = color.r; tint.value[i * 4 + 1] = color.g; tint.value[i * 4 + 2] = color.b; tint.value[i * 4 + 3] = part.visible ? opacity : 0;
    });
  };
  for (const part of parts) part.layers.disableAll();
  return mesh;
}

/**
 * The same triangles in the same order, with corners that are exactly alike in every one of `names` stored once, so the
 * graphics chip works each out once instead of once per triangle.
 */
function shareCorners(THREE: any, geometry: any, names = Object.keys(geometry.attributes)) {
  const total = geometry.attributes.position.count, index = new Uint32Array(total), kept: number[] = [];
  const bits = names.map((name) => {
    const a = geometry.attributes[name], width = a.itemSize * a.array.BYTES_PER_ELEMENT;
    return { width, bytes: new Uint8Array(a.array.buffer, a.array.byteOffset, total * width) };
  });
  const buckets = new Map<number, number[]>();
  const alike = (i: number, j: number) => {
    for (const { width, bytes } of bits) for (let k = 0, x = i * width, y = j * width; k < width; k++) if (bytes[x + k] !== bytes[y + k]) return false;
    return true;
  };
  for (let i = 0; i < total; i++) {
    let hash = 2166136261;
    for (const { width, bytes } of bits) for (let k = 0, x = i * width; k < width; k++) hash = Math.imul(hash ^ bytes[x + k], 16777619);
    const bucket = buckets.get(hash);
    let found = -1;
    if (bucket) for (const n of bucket) if (alike(i, kept[n])) { found = n; break; }
    if (found < 0) { found = kept.length; kept.push(i); if (bucket) bucket.push(found); else buckets.set(hash, [found]); }
    index[i] = found;
  }
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const a = geometry.attributes[name], size = a.itemSize, array = new a.array.constructor(kept.length * size);
    kept.forEach((from, to) => { for (let k = 0; k < size; k++) array[to * size + k] = a.array[from * size + k]; });
    out.setAttribute(name, new THREE.BufferAttribute(array, size, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(kept.length < 65536 ? new Uint16Array(index) : index, 1));
  for (const g of geometry.groups) out.addGroup(g.start, g.count, g.materialIndex);
  return out;
}

export function createStormWarden(THREE: any, mergeGeometries: any, options: any = {}) {
  const palette = options.palette || {};
  const DIAG = !!options.diagnostics; // when true, expose rig.gait for warden_diagnostics.mjs
  const accent = new THREE.Color(palette.accent ?? 0x4fc3ff);
  const accent2 = new THREE.Color(palette.accent2 ?? 0x66d4ff);
  const accent3 = new THREE.Color(palette.accent3 ?? 0xb266ff);
  const { hazeMap } = getSharedWardenTextures(THREE);

  // ── Materials (per instance) ────────────────────────────────────────────────
  const kind: FinishKind = options.kind ?? "warden";
  const hurt = armourUniforms(THREE, accent.clone().lerp(new THREE.Color(0xffffff), .15));
  const metal = (slot) => {
    const m = new THREE.MeshStandardMaterial();
    finishPlate(THREE, m, kind, slot, hurt);
    return m;
  };

  // WebGPU-safe "energy" material: emissive, additive, untouched by tone mapping.
  const energyMats = [];
  const energy = (color) => {
    const m = new THREE.MeshBasicMaterial({
      color: color.clone(),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    m.userData.baseColor = color.clone();
    energyMats.push(m);
    return m;
  };

  // Four finishes per suit: lacquer, brushed steel, burnt alloy and gold (drone_finish.ts).
  const matMetalDark = metal("dark"), matMetalSteel = metal("steel"), matMetalScorch = metal("scorch"), matMetalGold = metal("gold");
  const matCoreGlow = energy(accent);
  const matVeinGlow = energy(accent2);
  const matCrownGlow = energy(accent3);
  const allMaterials = [matMetalDark, matMetalSteel, matMetalScorch, matMetalGold, matCoreGlow, matVeinGlow, matCrownGlow];
  // Armour hit flare: plates flash toward a hot version of the accent when struck
  // (driven by enemyRef.hitFlash). Emissive colour/intensity are uniforms, so this
  // never recompiles a shader. Base values are captured on the first update —
  // after the game's variant pass has re-tinted these materials.
  const armorMats = [matMetalDark, matMetalSteel, matMetalScorch, matMetalGold];
  const armorFlashColor = accent.clone().lerp(new THREE.Color(0xffffff), 0.25);
  // Peak ADDED emissive radiance. Kept low on purpose: the whole shell is a big
  // surface under ACES + bloom, and a stronger flare (tried: ~0.4) turned the
  // entire body into a flat white/violet cut-out on every hit.
  const ARMOR_FLASH_PEAK = 0.16;
  let armorBase = null;
  let armorFlashOn = false;
  function setArmorFlash(k) {
    if (!armorBase) return;
    for (let i = 0; i < armorMats.length; i++) {
      const m = armorMats[i], b = armorBase[i];
      // emissive × intensity = the material's own glow + the flare, additively,
      // so plate shading and the variant tint survive underneath.
      if (k <= 0) { m.emissive.copy(b.color); m.emissiveIntensity = b.intensity; continue; }
      const f = ARMOR_FLASH_PEAK * k;
      m.emissive.setRGB(
        b.color.r * b.intensity + armorFlashColor.r * f,
        b.color.g * b.intensity + armorFlashColor.g * f,
        b.color.b * b.intensity + armorFlashColor.b * f,
      );
      m.emissiveIntensity = 1;
    }
    armorFlashOn = k > 0;
  }

  const warden = new THREE.Group();
  warden.name = "StormWarden";
  const rig: Record<string, any> = {};

  function addMesh(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.scale.set(...scl);
    m.castShadow = false;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  // ── Pelvis / spine / chest ──────────────────────────────────────────────────
  let pelvis = new THREE.Group();
  pelvis.position.y = 1.05;
  warden.add(pelvis);
  rig.pelvis = pelvis;
  addMesh(pelvis, new THREE.BoxGeometry(0.5, 0.32, 0.34), matMetalDark);
  addMesh(pelvis, new THREE.CylinderGeometry(0.16, 0.2, 0.22, 8), matMetalSteel, [0, 0.18, 0]);
  // Gold waist belt + hanging tassets to finish the silhouette below the cuirass.
  addMesh(pelvis, new THREE.BoxGeometry(0.56, 0.07, 0.38), matMetalGold, [0, 0.1, 0]);
  addMesh(pelvis, new THREE.BoxGeometry(0.17, 0.28, 0.14), matMetalScorch, [0.22, -0.16, 0.08], [0, 0, 0.16]);
  addMesh(pelvis, new THREE.BoxGeometry(0.17, 0.28, 0.14), matMetalScorch, [-0.22, -0.16, 0.08], [0, 0, -0.16]);

  let spine = new THREE.Group();
  spine.position.y = 0.22;
  pelvis.add(spine);
  rig.spine = spine;

  const chest = new THREE.Group();
  chest.position.y = 0.42;
  spine.add(chest);
  rig.chest = chest;

  // Parts that answer the big joints instead of being welded to them: the waist bends ring by ring, the shoulder
  // armour rides up with the arm, and the front plates of the skirt hang.
  const part = (key, parent, x, y, z) => {
    const joint = new THREE.Group();
    joint.position.set(x, y, z);
    parent.add(joint);
    return rig[key] = joint;
  };
  WAIST.forEach((y, i) => part("waist" + i, spine, 0, .42 + y, 0));
  for (const [side, sx] of [["L", 1], ["R", -1]] as const) {
    part("pad" + side, chest, sx * PAD_HINGE.x, PAD_HINGE.y, 0);
    part("skirtIn" + side, pelvis, sx * .13, .08, .17);
    part("skirtOut" + side, pelvis, sx * .29, .08, .13);
  }

  // Cuirass — a rounded 8-sided torso shell reads as forged plate, not a flat box.
  addMesh(chest, new THREE.CylinderGeometry(0.34, 0.24, 0.62, 8, 1), matMetalDark, [0, 0.12, 0]);
  // Upper-chest / pectoral bevel flaring up to the collar.
  addMesh(chest, new THREE.CylinderGeometry(0.3, 0.34, 0.2, 8, 1), matMetalSteel, [0, 0.4, 0]);
  // Raised sternum ridge with a ceremonial gold inlay.
  addMesh(chest, new THREE.BoxGeometry(0.1, 0.5, 0.12), matMetalSteel, [0, 0.22, 0.24], [0.06, 0, 0]);
  addMesh(chest, new THREE.BoxGeometry(0.05, 0.5, 0.05), matMetalGold, [0, 0.24, 0.31], [0.06, 0, 0]);
  // Collar / gorget ring at the throat.
  addMesh(chest, new THREE.TorusGeometry(0.16, 0.03, 8, 18), matMetalGold, [0, 0.52, 0], [Math.PI / 2, 0, 0]);
  // Segmented abdominal plates with a gold belt line.
  addMesh(rig.waist0, new THREE.BoxGeometry(0.52, 0.12, 0.4), matMetalDark, [0, -0.14 - WAIST[0], 0.02]);
  addMesh(rig.waist1, new THREE.BoxGeometry(0.4, 0.1, 0.36), matMetalScorch, [0, -0.26 - WAIST[1], 0.02]);
  addMesh(chest, new THREE.BoxGeometry(0.58, 0.035, 0.42), matMetalGold, [0, -0.06, 0.02]);

  // Layered pauldrons (decorative shoulder armor sitting over the arm pivots).
  // Right (cannon) side is the heavier, spiked pauldron; left is a clean dome —
  // gives the imposing asymmetric silhouette without a jumble of loose cones.
  const pauldron = (sx, big) => {
    const r = big ? 0.27 : 0.22, pad = rig[sx > 0 ? "padL" : "padR"], at = (x, y, z) => [x - sx * PAD_HINGE.x, y - PAD_HINGE.y, z];
    // Raised ribs follow the dome instead of intersecting the rotating arm.
    for (const angle of [-.67, 0, .67]) {
      const arc = new THREE.TorusGeometry(r+.003, .009, 5, 10, 1.44);
      arc.rotateZ(.04);
      arc.rotateY(angle - Math.PI/2);
      addMesh(pad, arc, matMetalGold, at(sx*.5,.42,0));
    }
    addMesh(pad, new THREE.TorusGeometry(r*.972,.014,5,16),matMetalScorch,at(sx*.5,.42-r*.22,0),[Math.PI/2,0,0]);
    for (const a of [-.87,-.31,.31,.87]) {
      addMesh(pad,new THREE.SphereGeometry(.019,6,4),matMetalGold,at(sx*.5+Math.sin(a)*r*.98,.42-r*.18,Math.cos(a)*r*.98));
    }
    addMesh(pad, new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), matMetalSteel, at(sx * 0.5, 0.42, 0));
    addMesh(pad, new THREE.TorusGeometry(r * 0.92, 0.028, 8, 16, Math.PI), matMetalGold, at(sx * 0.5, 0.42, 0), [Math.PI / 2, 0, 0]);
    addMesh(pad, new THREE.SphereGeometry(r * 0.6, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), matMetalDark, at(sx * 0.5, 0.5, 0));
    if (big) {
      addMesh(pad, new THREE.ConeGeometry(0.06, 0.36, 5), matMetalScorch, at(sx * 0.64, 0.58, 0), [0, 0, sx * -0.4]);
      addMesh(pad, new THREE.ConeGeometry(0.04, 0.22, 4), matMetalGold, at(sx * 0.58, 0.62, 0.06), [0, 0, sx * -0.5]);
    }
  };
  pauldron(-1, false);
  pauldron(1, true);

  // Reactor core (energy)
  const reactorGroup = new THREE.Group();
  reactorGroup.position.set(0, 0.18, 0.368);
  addMesh(reactorGroup,new THREE.CylinderGeometry(.15,.15,.07,24),matMetalScorch,[0,0,-.034],[Math.PI/2,0,0]);
  chest.add(reactorGroup);
  addMesh(reactorGroup, new THREE.TorusGeometry(0.14, 0.025, 8, 20), matMetalGold);
  addMesh(reactorGroup, new THREE.TorusGeometry(0.1, 0.012, 8, 24), matMetalSteel);
  rig.reactorCore = addMesh(reactorGroup, new THREE.IcosahedronGeometry(0.085, 1), matCoreGlow, [0, 0, 0.02]);
  // The six chest veins never move apart, so they are one mesh: one draw call instead of
  // six, same triangles (additive, no depth write, so the merge cannot change blending).
  const veinGeos = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.02, 0.18, 0.02);
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(Math.cos(a) * 0.18, 0.18 + Math.sin(a) * 0.18 * 0.6, 0.23),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a)), new THREE.Vector3(1, 1, 1)));
    veinGeos.push(g);
  }
  addMesh(chest, mergeGeometries(veinGeos, false), matVeinGlow);
  veinGeos.forEach((g) => g.dispose());

  // ── Head + halo ─────────────────────────────────────────────────────────────
  const neck = new THREE.Group();
  neck.position.y = 0.62;
  chest.add(neck);
  const head = new THREE.Group();
  neck.add(head);
  rig.head = head;
  // Helm — a rounded skull with a knightly/celestial visor read instead of a
  // bare octahedron. Gold brow crest gives the menacing sentinel silhouette.
  addMesh(head, new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.8), matMetalSteel, [0, 0.1, 0], [0, 0, 0], [1, 1.12, 0.98]);
  // Angled faceplate housing the visor.
  addMesh(head, new THREE.BoxGeometry(0.2, 0.17, 0.09), matMetalDark, [0, 0.08, 0.09], [0.18, 0, 0]);
  // Gold brow crest sweeping back over the crown.
  addMesh(head, new THREE.BoxGeometry(0.05, 0.05, 0.24), matMetalGold, [0, 0.24, -0.01], [-0.2, 0, 0]);
  addMesh(head, new THREE.ConeGeometry(0.045, 0.16, 4), matMetalGold, [0, 0.26, -0.14], [-1.35, 0, 0]);
  // Temple pivots, swept cheek guards and an inset respirator. These join
  // the existing rigid skin batches so they follow the head through a hit.
  for (const side of [-1, 1]) {
    addMesh(head, new THREE.CylinderGeometry(.078,.078,.043,10),matMetalScorch,[side*.147,.1,0],[0,0,Math.PI/2]);
    addMesh(head, new THREE.CylinderGeometry(.057,.057,.017,10),matMetalGold,[side*.171,.1,0],[0,0,Math.PI/2]);
    addMesh(head, new THREE.CylinderGeometry(.036,.036,.02,8),matVeinGlow,[side*.176,.1,0],[0,0,Math.PI/2]);
    addMesh(head, new THREE.BoxGeometry(.044,.176,.072),matMetalGold,[side*.102,.053,.123],[.23,side*.19,-side*.34]);
    addMesh(head, new THREE.BoxGeometry(.035,.135,.05),matMetalScorch,[side*.101,.048,.14],[.23,side*.19,-side*.34]);
    addMesh(head, new THREE.BoxGeometry(.148,.027,.05),matMetalGold,[side*.068,.147,.148],[0,side*.28,side*.28]);
    addMesh(head, new THREE.ConeGeometry(.031,.19,4),matMetalGold,[side*.162,.233,-.037],[-.5,0,-side*.23]);
  }
  addMesh(head,new THREE.BoxGeometry(.115,.075,.04),matMetalScorch,[0,.029,.141],[.2,0,0]);
  for(let i=-2;i<=2;i++) addMesh(head,new THREE.BoxGeometry(.011,.04,.009),matMetalSteel,[i*.02,.03,.163],[.2,0,0]);
  // Cheek fins framing the face.
  addMesh(head, new THREE.ConeGeometry(0.03, 0.17, 4), matMetalScorch, [0.11, 0.05, 0.02], [0, 0, -0.5]);
  addMesh(head, new THREE.ConeGeometry(0.03, 0.17, 4), matMetalScorch, [-0.11, 0.05, 0.02], [0, 0, 0.5]);
  // Visor slit — the glowing eye band recessed into the faceplate.
  rig.faceCore = addMesh(head, new THREE.BoxGeometry(0.15, 0.028, 0.02), matCoreGlow, [0, 0.09, 0.16], [0.18, 0, 0]);
  // Visor slit gets its own cloned energy material so it can quick-pulse on
  // attacks independently of the bulk glow pass (clone at rig-build time only —
  // same MeshBasicMaterial program, no new shaders).
  const matVisor = matCoreGlow.clone();
  matVisor.userData.baseColor = accent.clone();
  matVisor.userData.isVisor = true;
  allMaterials.push(matVisor);
  energyMats.push(matVisor);
  rig.faceCore.material = matVisor;

  const crown = new THREE.Group();
  crown.position.set(0.04, 0.34, -0.02);
  head.add(crown);
  rig.crown = crown;
  addMesh(crown, new THREE.TorusGeometry(0.34, 0.022, 8, 28, Math.PI * 1.5), matCrownGlow, [0, 0, 0], [Math.PI / 2.1, 0, 0.5]);
  addMesh(crown, new THREE.TorusGeometry(0.34, 0.008, 6, 28, Math.PI * 1.5), matMetalGold, [0, 0, 0], [Math.PI / 2.1, 0, 0.5]);
  rig.crownShards = [];
  [0.45, -0.55, 2.1, 2.9].forEach((a, i) => {
    const r = 0.34;
    rig.crownShards.push(addMesh(crown, new THREE.ConeGeometry(0.03, 0.13, 4), matCrownGlow,
      [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55 + 0.05, 0.05 + i * 0.02], [Math.PI, 0, a]));
  });

  // ── Arms (asymmetric: R = cannon, L = clawed) ───────────────────────────────
  function buildArm(side, isCannon) {
    const s = side === "L" ? 1 : -1;
    const scale = isCannon ? 1.0 : 0.82;
    const length = isCannon ? 1.0 : 1.18;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(s === -1 ? -0.5 : 0.42, 0.36, 0);
    chest.add(shoulderPivot);

    const upperArm = new THREE.Group();
    shoulderPivot.add(upperArm);
    addMesh(upperArm, new THREE.CylinderGeometry(0.1 * scale, 0.09 * scale, 0.42 * length, 8), matMetalSteel, [0, -0.21 * length, 0]);
    // Rounded shoulder cap plate seating the arm into the pauldron.
    addMesh(upperArm, new THREE.SphereGeometry(0.12 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), matMetalDark, [0, 0.0, 0]);
    addMesh(upperArm, new THREE.BoxGeometry(0.16 * scale, 0.12 * scale, 0.16 * scale), matMetalDark, [0, -0.02, 0]);
    addMesh(upperArm, new THREE.CylinderGeometry(0.022, 0.022, 0.4 * length, 6), matVeinGlow, [0.07 * scale, -0.21 * length, 0.06]);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -0.42 * length;
    upperArm.add(elbowPivot);

    const forearm = new THREE.Group();
    elbowPivot.add(forearm);
    addMesh(forearm, new THREE.CylinderGeometry(0.085 * scale, 0.075 * scale, 0.4 * length, 8), matMetalSteel, [0, -0.2 * length, 0]);
    // Armored vambrace plate with a gold cuff.
    addMesh(forearm, new THREE.BoxGeometry(0.16 * scale, 0.3 * length, 0.14 * scale), matMetalDark, [0, -0.2 * length, 0.012]);
    for (let j=0;j<3;j++) {
      const y = (-.107-j*.076)*length;
      addMesh(forearm,new THREE.BoxGeometry(.182*scale,.054*length,.046*scale),matMetalSteel,[0,y,.092*scale],[-.24,0,0]);
      addMesh(forearm,new THREE.BoxGeometry(.112*scale,.009,.012*scale),matMetalGold,[0,y-.016*length,.12*scale]);
    }
    addMesh(forearm, new THREE.BoxGeometry(0.17 * scale, 0.035, 0.15 * scale), matMetalGold, [0, -0.34 * length, 0.012]);
    addMesh(forearm, new THREE.CylinderGeometry(0.02, 0.02, 0.38 * length, 6), matVeinGlow, [0.065 * scale, -0.2 * length, 0.05]);

    if (isCannon) {
      const cannon = new THREE.Group();
      cannon.position.set(0, -0.42 * length, 0);
      forearm.add(cannon);
      addMesh(cannon, new THREE.CylinderGeometry(0.1, 0.14, 0.3, 6), matMetalDark, [0, -0.14, 0]);
      addMesh(cannon, new THREE.CylinderGeometry(0.06, 0.1, 0.16, 6), matMetalScorch, [0, -0.32, 0]);
      addMesh(cannon, new THREE.TorusGeometry(0.1, 0.018, 8, 14), matMetalGold, [0, -0.26, 0], [Math.PI / 2, 0, 0]);
      rig.muzzle = addMesh(cannon, new THREE.SphereGeometry(0.065, 10, 10), matCoreGlow, [0, -0.41, 0]);
      rig["cannon" + side] = cannon;
    } else {
      const hand = new THREE.Group();
      hand.position.set(0, -0.42 * length, 0);
      forearm.add(hand);
      addMesh(hand, new THREE.BoxGeometry(0.09, 0.08, 0.1), matMetalSteel);
      // Three claws that bend in two places, and a thumb against them.
      const fingers = part("fingers", hand, 0, -.04, .01), tips = part("fingertips", fingers, 0, -.085, 0), thumb = part("thumb", hand, -.045, -.02, .03);
      for (let i = -1; i < 2; i++) {
        addMesh(fingers, new THREE.CylinderGeometry(.019, .015, .09, 5), matMetalSteel, [i * .034, -.045, 0]);
        addMesh(tips, new THREE.ConeGeometry(.016, .13, 5), matMetalDark, [i * .034, -.06, 0], [Math.PI, 0, 0]);
      }
      addMesh(thumb, new THREE.ConeGeometry(.018, .13, 5), matMetalDark, [-.01, -.055, .01], [Math.PI, 0, 0]);
      rig["hand" + side] = hand;
    }
    rig["shoulder" + side] = shoulderPivot;
    rig["upperArm" + side] = upperArm;
    rig["elbow" + side] = elbowPivot;
    rig["forearm" + side] = forearm;
  }
  buildArm("L", false);
  buildArm("R", true);

  // ── Legs ────────────────────────────────────────────────────────────────────
  function buildLeg(side) {
    const s = side === "L" ? 1 : -1;
    const hipPivot = new THREE.Group();
    hipPivot.position.set(s * 0.2, -0.16, 0);
    pelvis.add(hipPivot);

    const thigh = new THREE.Group();
    hipPivot.add(thigh);
    addMesh(thigh, new THREE.CylinderGeometry(0.12, 0.1, 0.46, 8), matMetalSteel, [0, -0.23, 0]);
    addMesh(thigh, new THREE.BoxGeometry(0.2, 0.16, 0.2), matMetalDark, [0, -0.02, 0]);

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.46;
    thigh.add(kneePivot);
    kneePivot.rotation.x = 0.25;

    const shin = new THREE.Group();
    kneePivot.add(shin);
    addMesh(shin, new THREE.CylinderGeometry(0.09, 0.06, 0.42, 8), matMetalSteel, [0, -0.21, 0]);
    addMesh(shin, new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6), matVeinGlow, [0.06, -0.21, 0.04]);

    const anklePivot = new THREE.Group();
    anklePivot.position.y = -0.42;
    shin.add(anklePivot);
    anklePivot.rotation.x = -0.35;

    const foot = new THREE.Group();
    anklePivot.add(foot);
    addMesh(foot, new THREE.BoxGeometry(0.14, 0.08, 0.26), matMetalDark, [0, -0.04, 0.06]);
    addMesh(foot, new THREE.ConeGeometry(0.06, 0.12, 4), matMetalScorch, [0, -0.04, 0.2], [Math.PI / 2, 0, 0]);

    rig["hip" + side] = hipPivot;
    rig["thigh" + side] = thigh;
    rig["knee" + side] = kneePivot;
    rig["shin" + side] = shin;
    rig["ankle" + side] = anklePivot;
    rig["foot" + side] = foot;
  }
  // Legs intentionally NOT built — the Warden is a flying entity (redesign). The
  // buildLeg factory is retained above but never invoked, so no leg bones/meshes exist.

  // ── Back: tesla-coil conductor fan ──────────────────────────────────────────
  const backRig = new THREE.Group();
  backRig.position.set(0, 0.26, -0.3);
  chest.add(backRig);
  rig.backRig = backRig; // exposed for consistency (arc lines & rods live under it)
  rig.rods = [];
  [
    { x: -0.32, baseY: 0.0, h: 0.34, tilt: -0.5 },
    { x: -0.14, baseY: 0.08, h: 0.5, tilt: -0.22 },
    { x: 0.04, baseY: 0.16, h: 0.66, tilt: 0.0 },
    { x: 0.22, baseY: 0.1, h: 0.46, tilt: 0.25 },
    { x: 0.38, baseY: 0.02, h: 0.3, tilt: 0.45 },
  ].forEach((d, i) => {
    const rodGroup = new THREE.Group();
    rodGroup.position.set(d.x, d.baseY, 0);
    rodGroup.rotation.z = d.tilt;
    backRig.add(rodGroup);
    addMesh(rodGroup, new THREE.CylinderGeometry(0.02, 0.028, d.h, 8), matMetalGold, [0, d.h * 0.5, 0]);
    // Store the tip mesh reference for independent animation (same geometry/material, just saving returned value)
    const tipMesh = addMesh(rodGroup, new THREE.ConeGeometry(0.05, 0.1, 6), matCrownGlow, [0, d.h + 0.04, 0]);
    // Clone the crown glow material per rod so each tip can animate opacity independently
    const tipMat = matCrownGlow.clone();
    // Material.clone() deep-copies userData through JSON, which turns the Color
    // into a plain hex NUMBER. The rage lerp / spawn reset then did
    // color.lerpColors(number, …) / color.copy(number) → a NaN colour, and the
    // NaN pixels it rendered were smeared across the frame by bloom (a white
    // haze with black specks once MSAA resolved them). Re-attach a real Color.
    tipMat.userData.baseColor = matCrownGlow.userData.baseColor.clone();
    tipMat.userData.isRodTip = true; // animated separately below → skip in the bulk glow pass
    energyMats.push(tipMat);
    tipMesh.material = tipMat;
    rig.rods.push({ group: rodGroup, basePos: [d.x, d.baseY, 0], baseTilt: d.tilt, tipMesh, tipMat, tipY: d.h + 0.04 });
  });

  // ── Skeleton conversion: pivot groups → Bones + Skeleton + one SkinnedMesh ───
  function convertToBone(obj, name) {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.copy(obj.position);
    bone.quaternion.copy(obj.quaternion);
    bone.scale.copy(obj.scale);
    const parent = obj.parent;
    [...obj.children].forEach((c) => bone.add(c));
    if (parent) { parent.add(bone); parent.remove(obj); }
    return bone;
  }
  // Bake the Blender reliefs into the same skin and material batches as the host.
  const wings = new Map<string,any>();
  rig.wings = wings;
  const matCrystal = matCoreGlow.clone();
  matCrystal.userData.baseColor = accent.clone();
  finishCrystal(matCrystal);
  allMaterials.push(matCrystal);
  energyMats.push(matCrystal);
  const shellMats = [matMetalDark,matMetalSteel,matMetalScorch,matMetalGold,matCrystal];
  for (const [joint, slot, vertices, triangles] of options.plates ?? []) {
    let anchor=rig[joint], hinge=null;
    const loose=loosePart(joint,vertices);
    if(loose){anchor=rig[loose];hinge=anchor.position;}
    if(joint.startsWith("wing")) {
      if(!wings.has(joint)) {
        const [side,index]=joint.slice(4).split(":").map(Number);
        const bone=new THREE.Bone();
        bone.name=joint;
        bone.position.set(0,.21,-.29);
        chest.add(bone);
        wings.set(joint,{bone,side,index});
      }
      anchor=wings.get(joint).bone;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geo.setIndex(triangles);
    if(wings.has(joint)) geo.translate(0,-.21,.29);
    else if(hinge) geo.translate(-hinge.x,-hinge.y+(loose.startsWith("waist")?.42:0),-hinge.z);
    geo.computeVertexNormals();
    addMesh(anchor,geo,shellMats[slot]).userData.relief=true;
  }

  const boneKeys = [
    "pelvis", "spine", "chest", "head", "crown",
    "shoulderL", "upperArmL", "elbowL", "forearmL", "handL",
    "shoulderR", "upperArmR", "elbowR", "forearmR", "cannonR",
    "waist0", "waist1", "waist2", "padL", "padR", "skirtInL", "skirtInR", "skirtOutL", "skirtOutR", "fingers", "fingertips", "thumb",
    // legs removed — flying redesign
  ];
  boneKeys.forEach((key) => { if (rig[key]) rig[key] = convertToBone(rig[key], key); });
  pelvis = rig.pelvis;
  spine = rig.spine;

  const bones = [];
  warden.traverse((o) => { if (o.isBone) bones.push(o); });
  const skeleton = new THREE.Skeleton(bones);

  // Energy/VFX parts animate beyond their parent bone, so keep them OUT of the
  // baked skin (left as live bone-attached children).
  const excludeFromSkin = new Set([rig.reactorCore, rig.faceCore]);
  if (rig.muzzle) excludeFromSkin.add(rig.muzzle);
  rig.crownShards.forEach((s) => excludeFromSkin.add(s));
  backRig.traverse((o) => { if (o.isMesh) excludeFromSkin.add(o); });
  const energySet = new Set([matCoreGlow, matVeinGlow, matCrownGlow]);
  warden.traverse((o) => { if (o.isMesh && !o.userData.relief && energySet.has(o.material)) excludeFromSkin.add(o); });
  // Also exclude individually-cloned rod tip materials
  rig.rods.forEach((r) => { if (r.tipMesh) excludeFromSkin.add(r.tipMesh); });

  function buildSkinnedBody() {
    warden.updateMatrixWorld(true);
    const candidates = [];
    warden.traverse((o) => { if (o.isMesh && !excludeFromSkin.has(o)) candidates.push(o); });

    const uniqueMaterials = [];
    const matIndexOf = (m) => {
      let i = uniqueMaterials.indexOf(m);
      if (i < 0) { i = uniqueMaterials.length; uniqueMaterials.push(m); }
      return i;
    };
    const prepared = [];
    candidates.forEach((mesh) => {
      mesh.updateWorldMatrix(true, false);
      let anc = mesh.parent;
      while (anc && !anc.isBone) anc = anc.parent;
      if (!anc) return;
      const boneIdx = bones.indexOf(anc);
      if (boneIdx < 0) return;
      let geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld); // bake to bind-pose world space
      if (geo.index) geo = geo.toNonIndexed();
      const vCount = geo.attributes.position.count;
      const skinIndex = new Uint16Array(vCount * 4);
      const skinWeight = new Float32Array(vCount * 4);
      for (let i = 0; i < vCount; i++) { skinIndex[i * 4] = boneIdx; skinWeight[i * 4] = 1; }
      geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
      geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
      if (!bodies[kind]) { measurePlate(THREE, geo, prepared.length); geo.deleteAttribute("uv"); }
      prepared.push({ geo, materialIndex: matIndexOf(mesh.material) });
      mesh.parent.remove(mesh);
      mesh.geometry?.dispose?.();
    });

    prepared.sort((a, b) => a.materialIndex - b.materialIndex);
    // Measuring takes a moment, and every suit of one kind is the same shape: do it once.
    let merged = bodies[kind] ?? mergeGeometries(prepared.map((p) => p.geo), false);
    const first = merged && !bodies[kind];
    if (first) shadePlates(merged);
    prepared.forEach((p) => p.geo.dispose?.());
    if (!merged) return null;
    let offset = 0;
    if (first) prepared.forEach((p) => {
      const count = p.geo.attributes.position.count;
      const previous = merged.groups[merged.groups.length - 1];
      if (previous && previous.materialIndex === p.materialIndex) previous.count += count;
      else merged.addGroup(offset, count, p.materialIndex);
      offset += count;
    });
    if (first) {
      const loose = merged;
      merged = bodies[kind] = shareCorners(THREE, loose);
      // In a shadow only the outline counts, and there far more corners are alike (render_savings.ts draws this one).
      merged.userData.shadowShape = shareCorners(THREE, loose, ["position", "skinIndex", "skinWeight"]);
    }
    const skinnedMesh = new THREE.SkinnedMesh(merged, uniqueMaterials);
    skinnedMesh.castShadow = true; // per-frame shadow map: Warden casts a sun shadow
    skinnedMesh.receiveShadow = false;
    skinnedMesh.frustumCulled = false;
    skinnedMesh.name = "StormWardenBody";
    warden.add(skinnedMesh);
    warden.updateMatrixWorld(true);
    skinnedMesh.bind(skeleton);
    return skinnedMesh;
  }
  const body = buildSkinnedBody();
  // The conductor rods stay loose, so they are measured by themselves.
  backRig.traverse((o) => {
    if (!o.isMesh || !armorMats.includes(o.material)) return;
    if (o.geometry.index) o.geometry = o.geometry.toNonIndexed();
    measurePlate(THREE, o.geometry, 1);
  });
  // The core, veins, crown and rod tips are some twenty small shapes: a full wave spent four in ten of its draws on them.
  const lights = options.joinLights ? joinLights(THREE, mergeGeometries, [...excludeFromSkin].filter((o: any) => o.isMesh && energyMats.includes(o.material))) : null;
  if (lights) warden.add(lights);
  // Soft emission without adding a per-enemy shadow or light pass.
  const auraMat=new THREE.SpriteMaterial({map:hazeMap,color:accent,transparent:true,
    blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
  const aura=new THREE.Sprite(auraMat);
  aura.position.set(0,.18,.48);
  aura.scale.setScalar(.56);
  rig.chest.add(aura);
  allMaterials.push(auraMat);

  // ── Ground the model so feet sit at y≈0 (callers stand it on the floor) ──────
  warden.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(warden);
  if (!box.isEmpty()) warden.position.y -= box.min.y;

  // ── VFX geometry (live children, NOT baked into the SkinnedMesh) ───────────

  // Discharge ring: flat horizontal ring parented to the chest bone.
  // On every lightning fire it blasts outward from scale 0 to ~6, then fades.
  const dischargeRingMat = new THREE.MeshBasicMaterial({
    color: accent, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false,
  });
  allMaterials.push(dischargeRingMat);
  const dischargeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 0.90, 64), dischargeRingMat);
  const dial = new THREE.Group();
  rig.chest.add(dial);
  dial.position.set(0,.18,.407);
  const dialMat = dischargeRingMat.clone();
  allMaterials.push(dialMat);
  // Three dial arcs, one mesh (they only ever turn together with the dial).
  const arcGeos = [0, 1, 2].map((i) => new THREE.RingGeometry(.151,.16,20,1,i*2*Math.PI/3,1.68));
  dial.add(new THREE.Mesh(mergeGeometries(arcGeos, false), dialMat));
  arcGeos.forEach((g) => g.dispose());
  dischargeRing.rotation.x = Math.PI / 2; // lie flat
  dischargeRing.frustumCulled = false;
  rig.chest.add(dischargeRing);

  // Arc lines: electricity crackling between adjacent rod tips every frame.
  // Geometry vertices are re-randomized each frame for a jagged lightning look.
  const ARC_PTS = 9; // intermediate jagged points per arc segment
  const arcBaseMat = new THREE.LineBasicMaterial({
    color: 0xff99ff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  allMaterials.push(arcBaseMat);
  rig.arcLines = [];
  for (let i = 0; i < rig.rods.length - 1; i++) {
    const nPts   = ARC_PTS + 2; // 2 endpoints + ARC_PTS intermediate
    const posArr = new Float32Array(nPts * 3);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const mat    = arcBaseMat.clone();
    allMaterials.push(mat);
    const arcLine = new THREE.Line(arcGeo, mat);
    arcLine.frustumCulled = false;
    backRig.add(arcLine); // backRig follows chest bone
    rig.arcLines.push({ arcLine, posArr, nPts, mat });
  }
  // Reusable vector for world→local arc tip calculations
  const _arcV = new THREE.Vector3();

  // Footstep impact rings: a flat energy ring flashes on the floor when a foot
  // plants, expanding and fading. Sells the weight of each step now that the legs
  // are load-bearing. Parented to each foot bone so they sit at the contact point.
  const footRingMatBase = new THREE.MeshBasicMaterial({
    color: 0x9ab8ff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false,
  });
  allMaterials.push(footRingMatBase);
  const makeFootRing = (footBone) => {
    const mat = footRingMatBase.clone();
    allMaterials.push(mat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.22, 22), mat);
    ring.rotation.x = -Math.PI / 2;  // lie flat on the floor
    ring.position.y = -0.06;         // at the sole
    ring.frustumCulled = false;
    footBone.add(ring);
    return { ring, mat };
  };
  rig.footRingL = rig.footL ? makeFootRing(rig.footL) : null;
  rig.footRingR = rig.footR ? makeFootRing(rig.footR) : null;

  // ── Animation ───────────────────────────────────────────────────────────────
  const damp = THREE.MathUtils.damp;
  const clamp      = (v, a, b) => Math.max(a, Math.min(b, v));
  const clamp01    = (v) => clamp(v, 0, 1);
  // S-curve: slow → fast → slow. Removes the "linear jerk" from raw lerps.
  const smoothstep  = (t) => { const c = clamp01(t); return c * c * (3 - 2 * c); };
  // Extra-smooth S-curve: used for arms/spine where any sharpness reads as a jerk.
  const smootherStep= (t) => { const c = clamp01(t); return c * c * c * (c * (c * 6 - 15) + 10); };

  // ── Two-bone leg IK (analytic, sagittal plane) ──────────────────────────────
  // ── Flying Warden animation ─────────────────────────────────────────────────
  // Redesign: the Warden is a legless flying entity. When it RUSHES the player at
  // speed its parts (arms, head, crown, rods, shards) detach and float apart; when
  // it slows to ATTACK they snap back together and it fires a lightning strike.
  const HOVER_BASE = STORM_WARDEN_HOVER; // resting float height above the grounded base
  let elapsed = 0;
  let baseY = null;
  let dead = false, deadTime = 0;
  let prevIsAttacking = false;

  let attackWindUp = 0;             // 0→1 charge
  let attackFireFlash = 0;          // 0→1→0 on fire
  let fireHoldTimer = 0;
  let reactorPulsePhase = 0;
  let crownSpin = 0;

  let separation = 0;               // 0 = assembled (attacking), 1 = scattered (flying fast)
  let ringPulseScale = 0.08, ringPulseOpacity = 0;
  let rageBlend = 0;
  const rageColor = new THREE.Color(palette.rage ?? 0xffb8ff);

  // ── Per-instance desync seeds (zombie-organic pattern) ──────────────────────
  // Random phase offsets + detuned frequencies so several angels on screen never
  // move in unison. Reseeded on pool recycle via setDead(false).
  const seed: Record<string, any> = {};
  function reseed() {
    const flight = flightSequence++;
    seed.p1 = flightOrigin + (flight * 2.39996323) % (Math.PI * 2);
  }

  let flinch = 0, flinchVel = 0, prevHitFlash = 0, flinchSide = 1; // hit reaction spring (visor, halo)
  let hitSerial = 0;
  let crownWobble = 0, crownWobbleVel = 0, prevTurn = 0; // halo wobble on hard turns
  let shardFlare = 0;                   // Warden crown shards flare when aggroed
  let barrageCount = 0;                 // shells of the current barrage already thrown
  let channelBlend = 0;                 // Cherub Sanctuary Collapse channel
  let empFlash = 0, prevEmpT = 0;       // Cherub Null Field EMP release pop
  let arrivalWhip = 0, prevPhaseOut = 0; // Seraph blink arrival
  // How it acts: joint angles come from celestial_performance.ts, per type.
  let performance: ReturnType<typeof createDronePerformance> = null, performanceKind: DroneKind = null;
  // Velocity and acceleration of the body as it really moves, so guests' copies fly like the host's.
  let lastX = NaN, lastZ = 0, velX = 0, velZ = 0, accX = 0, accZ = 0, lastLift = 0, climb = 0;
  reseed();

  // Separable parts, captured on first update (after the skeleton settles into bind).
  // Each stores its base local transform + a scatter direction/amplitude + a tumble.
  let _captured = false;
  const sepParts = [];
  let deathParts = null;
  let fault = null, shorted = 0;
  let trails, smoke, impactTime=-1;
  const burstOrigin=new THREE.Vector3(), impactOrigin=new THREE.Vector3();
  function beginBurst() {
    impactTime=-1;
    rig.reactorCore.getWorldPosition(burstOrigin);
    if(trails)return;
    // Two compact batches, created only for enemies that actually die.
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(48*6),3));
    const sparkMat=new THREE.LineBasicMaterial({color:accent.clone().lerp(new THREE.Color(0xffe2ae),.56),
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
    trails=new THREE.LineSegments(geo,sparkMat);
    trails.frustumCulled=false;
    const vapor=new THREE.SpriteMaterial({map:hazeMap,color:0x8594ab,transparent:true,depthWrite:false});
    smoke=new THREE.Sprite(vapor);
    allMaterials.push(sparkMat,vapor);
    warden.add(trails,smoke);
    trails.visible=smoke.visible=false;
  }
  const inverseRoot=new THREE.Matrix4();
  function updateBurst() {
    inverseRoot.copy(warden.matrixWorld).invert();
    const age=deadTime-impactTime;
    const impact=impactTime>=0;
    const t=impact?age:deadTime;
    const origin=impact?impactOrigin:burstOrigin;
    trails.visible=t<.52;
    if(trails.visible) {
      const pos=trails.geometry.attributes.position;
      for(let j=0;j<48;j++) {
        const angle=j*2.39996+seed.p1, speed=1.1+(j%7)*.45;
        const vy=impact ? .6+(j%9)*.21 : Math.sin(j*13.31)*3;
        for(let end=0;end<2;end++) {
          const u=Math.max(0,t-end*.036);
          deathPoint.set(origin.x+Math.cos(angle)*speed*u,
            Math.max(impact?origin.y:.01,origin.y+vy*u-4.905*u*u),
            origin.z+Math.sin(angle)*speed*u).applyMatrix4(inverseRoot);
          pos.setXYZ(j*2+end,deathPoint.x,deathPoint.y,deathPoint.z);
        }
      }
      pos.needsUpdate=true;
      trails.material.opacity=1-t/.52;
    }
    smoke.visible=impact && age<1.15;
    if(smoke.visible) {
      smoke.position.copy(impactOrigin).applyMatrix4(inverseRoot);
      smoke.position.y+=.1+age*.46;
      smoke.scale.set(1+age*2,.45+age,1);
      smoke.material.opacity=.63*(1-age/1.15);
    }
  }
  const deathPoint=new THREE.Vector3(),deathScale=new THREE.Vector3();
  const deathParentQ=new THREE.Quaternion();
  const deathEuler=new THREE.Euler();
  // What each kind does when its core goes. `hold`: how long the parts hang together or in the air before the field lets
  // go of them. `carry`: how much of its own flight they keep. `throwOf`: how much of the last round they take.
  const FALLS = {
    warden: { hold: .34, stagger: .16, carry: .8, throwOf: 1.5, burst: 1.5, lift: 1.1 },
    seraph: { hold: 0, stagger: .07, carry: 1.15, throwOf: 2.1, burst: .8, lift: .9 },
    cherub: { hold: .16, stagger: .85, carry: .5, throwOf: .9, burst: .45, lift: .1 },
  };
  const deathDrift = new THREE.Vector3(), deathShove = new THREE.Vector3();
  let deathHold = 0, coreGone = false;
  /** The game listens here: 'core' when the reactor goes, 'ground' when the wreck lands. */
  let onDeath: ((event: 'core' | 'ground', at: any) => void) | null = null;
  function startDeath(enemyRef = null) {
    if(dead)return;
    if(!_captured)captureParts();
    dead=true;deadTime=0;
    for(const o of [body,lights])if(o?.boundingSphere)o.boundingSphere.radius*=3; // its parts fly
    warden.updateWorldMatrix(true,true);
    beginBurst();
    // Simulate in metres/world space: enemy variants have different rig scales.
    // Parent parts are applied first; children keep their own world trajectory.
    const fall=FALLS[kind], speed=Math.hypot(velX,velZ), keep=speed>6 ? 6/speed : 1;
    const impulse=clamp(enemyRef?.hitPower ?? .8,.4,2);
    deathDrift.set(velX*keep*fall.carry,0,velZ*keep*fall.carry);
    deathShove.set(enemyRef?.hitDirX || 0,0,enemyRef?.hitDirZ || 0).multiplyScalar(impulse*fall.throwOf);
    deathHold=fall.hold;coreGone=false;
    const struck={head:rig.head,shoulderL:rig.shoulderL,shoulderR:rig.shoulderR,armL:rig.shoulderL,armR:rig.shoulderR,lower:rig.pelvis}[enemyRef?.impact?.region] ?? rig.chest;
    const objects=[rig.pelvis,rig.chest,...sepParts.map(p=>p.obj),...[...wings.values()].map(w=>w.bone)];
    deathParts=objects.map((obj,i)=>({obj,position:obj.getWorldPosition(new THREE.Vector3()),
      quaternion:obj.getWorldQuaternion(new THREE.Quaternion()).normalize(),
      localPosition:obj.position.clone(),localQuaternion:obj.quaternion.clone(),
      bounds:new THREE.Box3(),corners:[],
      velocity:new THREE.Vector3(Math.sin(i*2.4)*fall.burst,(.3+(i%3)*.2)*fall.lift,Math.cos(i*2.4)*fall.burst),
      spin:new THREE.Vector3(.7+(i%3)*.3,(i%2?1:-1)*1.2,.5),settled:false,
      // The plates let go one after another, outermost first; pelvis and chest go last.
      wait:fall.hold+(i<2 ? fall.stagger*.7 : Math.random()*fall.stagger)}));
    const owner=new Map(deathParts.map(p=>[p.obj,p]));
    for(const {bone,index,side} of wings.values()) {
      const part=deathParts.find(p=>p.obj===bone);
      part.velocity.set(side*(.78+index*.24),.28+index*.21,-.35-index*.25).applyQuaternion(part.quaternion);
      part.spin.set(2+index*.54,side*1.4,side*(1.9+index*.3));
    }
    // The round and the flight go into every part, most into the one that was hit. Heavy parts take the least.
    for(const p of deathParts) {
      const share=p.obj===rig.pelvis || p.obj===rig.chest ? (p.obj===struck ? .95 : .6) : p.obj===struck ? 1.7 : .75+Math.random()*.5;
      p.velocity.add(deathDrift).addScaledVector(deathShove,share);
      if(p.obj===struck){p.velocity.y+=.5*impulse;p.wait*=.35;}
      // Tumble over in the direction of travel.
      p.spin.x+=p.velocity.z*.55;p.spin.z-=p.velocity.x*.55;
    }
    const boneOwners=skeleton.bones.map(bone=>{
      for(let node=bone;node;node=node.parent)if(owner.has(node))return owner.get(node);
      return null;
    });
    // The body is one rigid-weighted SkinnedMesh. Measure each fragment's actual
    // posed vertices instead of colliding the shared body box at hover height.
    // SkinnedMesh refreshes bindMatrixInverse in updateMatrixWorld. The root
    // may have turned since the last render, even on the very last frame.
    body.updateMatrixWorld(true);
    skeleton.update();
    const indices=body.geometry.attributes.skinIndex;
    for(let i=0;i<body.geometry.attributes.position.count;i++) {
      const p=boneOwners[indices.getX(i)];if(!p)continue;
      body.getVertexPosition(i,deathPoint).applyMatrix4(body.matrixWorld);
      p.bounds.expandByPoint(p.obj.worldToLocal(deathPoint));
    }
    for(const p of deathParts) {
      p.obj.traverse(obj=>{
        if(!obj.isMesh || obj===body || obj===dischargeRing || obj.parent===dial)return;
        for(let node=obj;node && node!==p.obj;node=node.parent)if(owner.has(node))return;
        obj.geometry.computeBoundingBox();
        const box=obj.geometry.boundingBox;
        for(let i=0;i<8;i++) {
          deathPoint.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z);
          deathPoint.applyMatrix4(obj.matrixWorld);p.bounds.expandByPoint(p.obj.worldToLocal(deathPoint));
        }
      });
      if(p.bounds.isEmpty())p.bounds.set(new THREE.Vector3(-.06,-.06,-.06),new THREE.Vector3(.06,.06,.06));
      // Keep the whole bind transform, including the nonuniform scale of the
      // Seraph and Cherub. Rotating under a scaled parent otherwise shears debris.
      const center=p.bounds.getCenter(new THREE.Vector3());
      p.position.copy(center).applyMatrix4(p.obj.matrixWorld);
      p.shape=new THREE.Matrix4().makeRotationFromQuaternion(p.quaternion.clone().invert())
        .multiply(p.obj.matrixWorld.clone().setPosition(0,0,0));
      p.center=center.clone().applyMatrix4(p.shape);
      for(let i=0;i<8;i++)p.corners.push(new THREE.Vector3(
        i&1?p.bounds.max.x:p.bounds.min.x,i&2?p.bounds.max.y:p.bounds.min.y,i&4?p.bounds.max.z:p.bounds.min.z).applyMatrix4(p.shape).sub(p.center));
      p.obj.matrixAutoUpdate=false;
    }
  }
  function captureParts() {
    const add = (obj, dir, amp, spin, isShard?) => {
      if (!obj) return;
      sepParts.push({
        obj, isCrown: obj === rig.crown, isShard: !!isShard,
        bx: obj.position.x, by: obj.position.y, bz: obj.position.z,
        rx: obj.rotation.x, ry: obj.rotation.y, rz: obj.rotation.z,
        dx: dir[0], dy: dir[1], dz: dir[2], amp,
        sx: spin[0], sy: spin[1], sz: spin[2],
      });
    };
    add(rig.shoulderL, [-1.0, 0.35, 0.5], 0.55, [0.6, 0.8, -0.7]);
    add(rig.shoulderR, [ 1.0, 0.35, 0.5], 0.55, [0.6, -0.8, 0.7]);
    add(rig.head,      [ 0.0, 0.7, -0.35], 0.34, [0.3, 0.5, 0.0]);
    add(rig.crown,     [ 0.0, 0.9, 0.0],  0.42, [0.0, 1.4, 0.0]);
    rig.rods.forEach((r, i) => add(r.group, [(i - 2) * 0.5, 0.45, -0.8], 0.5, [0.7, 0.3, (i - 2) * 0.4]));
    rig.crownShards.forEach((s, i) => {
      const a = i * 1.7;
      add(s, [Math.cos(a), 0.5, Math.sin(a)], 0.6, [0.8, 0.8, 0.8], true);
    });
    _captured = true;
  }

  // Scatter parts outward by `sep` (0..1) with a floating tumble; crown.y is left for
  // the spin term applied afterwards.
  function applySeparation(sep, tumble) {
    for (const p of sepParts) {
      const o = sep * p.amp;
      p.obj.position.set(p.bx + p.dx * o, p.by + p.dy * o, p.bz + p.dz * o);
      const wobX = Math.sin(tumble * 0.9 + p.bx * 4);
      const wobZ = Math.cos(tumble * 0.7 + p.bz * 4);
      p.obj.rotation.set(
        p.rx + p.sx * sep * wobX,
        p.ry + p.sy * sep,
        p.rz + p.sz * sep * wobZ,
      );
    }
  }

  const euler = new THREE.Euler(), turnA = new THREE.Quaternion(), turnB = new THREE.Quaternion(), moved = new THREE.Vector3(), AXIS_Z = new THREE.Vector3(0, 0, 1);
  const JOINT_AT = Object.fromEntries(MOTION_JOINTS.map((name, i) => [name, i])) as Record<MotionJoint, number>;
  const home: Partial<Record<MotionJoint, any>> = {};
  /** Puts the Blender pose on the bones, with the springs' own angles (what the fight adds) on the outside of it. */
  function putPose(motion, add) {
    const joint = (key: MotionJoint, x = 0, y = 0, z = 0) => {
      const bone = rig[key], i = JOINT_AT[key], rest = home[key] ??= bone.position.clone();
      bone.quaternion.fromArray(motion.turn, i * 4);
      if (x || y || z) bone.quaternion.premultiply(turnA.setFromEuler(euler.set(x, y, z)));
      bone.position.fromArray(motion.shift, i * 3).add(rest);
      return bone;
    };
    // The head and the shoulders have just been put back, or scattered, by applySeparation: work from there.
    const loose = (key: MotionJoint, x: number, y: number, z: number) => {
      const bone = rig[key], i = JOINT_AT[key];
      bone.position.add(moved.fromArray(motion.shift, i * 3));
      bone.quaternion.multiply(turnA.setFromEuler(euler.set(x, y, z))).multiply(turnB.fromArray(motion.turn, i * 4));
    };
    joint("pelvis", add.bow, add.turn, add.bank).position.add(moved.set(add.px, add.py, add.pz));
    joint("spine", add.spineX, add.spineY, add.spineZ);
    joint("chest", add.chestX, add.chestY, add.chestZ);
    WAIST.forEach((_, i) => { const part = [.74, .47, .22][i]; joint(("waist" + i) as MotionJoint, add.chestX * part, add.chestY * part, add.chestZ * part); });
    loose("head", add.headX, add.headY, add.headZ);
    loose("shoulderL", add.lArm, add.lTwist, add.lOut);
    loose("shoulderR", add.rArm, -add.rTwist, -add.rOut);
    // Elbows only bend one way, whatever the springs say.
    for (const [key, extra] of [["elbowL", add.lElbow], ["elbowR", add.rElbow]] as const) {
      const i = JOINT_AT[key] * 4, bent = 2 * Math.atan2(motion.turn[i], motion.turn[i + 3]);
      joint(key, clamp(bent + extra, -2.5, .04) - bent);
    }
    joint("forearmL"); joint("forearmR");
    joint("handL", add.lHand, 0, add.lHandZ);
    joint("cannonR", add.rHand);
    joint("padL", add.lArm * .3, 0, add.lOut * .4); joint("padR", add.rArm * .3, 0, -add.rOut * .4);
    // The skirt can swing out as far as it likes, but not into the body.
    for (const key of ["skirtInL", "skirtInR", "skirtOutL", "skirtOutR"] as const) {
      const i = JOINT_AT[key] * 4, now = 2 * Math.atan2(motion.turn[i], motion.turn[i + 3]);
      joint(key, clamp(now + add.hemX * (key.startsWith("skirtOut") ? 1.25 : 1), -1.1, .13) - now, 0, add.hemZ);
    }
    joint("fingers"); joint("fingertips"); joint("thumb");
  }

  function update(dt, enemyRef) {
    if (dt > 0.1) dt = 0.1;
    elapsed += dt;
    if (!_captured) captureParts();
    if (baseY === null) baseY = warden.position.y;

    const alive       = enemyRef ? enemyRef.alive !== false : true;
    const isAttacking = !!enemyRef?.isAttacking;
    const atkPulse    = clamp01((enemyRef?.attackPulse || 0) / 1.2);
    const windUpTimer = enemyRef?.lightningWindUp || 0;
    const windUpDuration = Math.max(0.01, enemyRef?.lightningWindUpDuration || 0.34);
    const windUpProgress = windUpTimer > 0 ? clamp01(1 - windUpTimer / windUpDuration) : 0;
    const visualTurn  = enemyRef?.visualTurn || 0;
    const visualSpeed = enemyRef?.visualSpeed || 0;
    const hpRatio     = (enemyRef && enemyRef.maxHp > 0) ? clamp01(enemyRef.hp / enemyRef.maxHp) : 1;

    // Variant identity (all three angels share this rig factory).
    const tn = enemyRef?.typeName;
    const isSeraph = tn === "Blink Seraph";
    const isCherub = tn === "Null Cherub";

    if (!alive && !dead) startDeath(enemyRef);
    if (dead) { _updateDead(dt); return; }

    // ── Ability stance blends (anticipation → release, keyed off existing AI
    //    timings; no AI/ability logic changed here) ───────────────────────────
    channelBlend = damp(channelBlend, (enemyRef?.megaBlastTimer || 0) > 0 ? 1 : 0, 7, dt);
    const empT = enemyRef?.empWindUp || 0;
    const empCharge = empT > 0 ? clamp01(1 - empT / 0.6) : 0; // parts contract as EMP charges
    if (prevEmpT > 0 && empT <= 0) empFlash = 1;              // release pop on detonation
    prevEmpT = empT;
    empFlash = damp(empFlash, 0, 8, dt);

    // ── Hit reaction: underdamped flinch spring driven by enemyRef.hitFlash ──
    const hitFlash = enemyRef?.hitFlash || 0;
    // A burst keeps the flash lit, so its rounds are counted by serial.
    const struck = (enemyRef?.hitSerial || 0) > hitSerial || (!(enemyRef?.hitSerial > 0) && hitFlash > prevHitFlash + 0.2);
    if (struck) {
      flinchVel = Math.min(14, flinchVel + 3 + hitFlash * 6);   // impulse; spring below snaps then settles
      flinchSide = -flinchSide;        // alternate jerk direction per hit
      crownWobbleVel = clamp(crownWobbleVel + flinchSide * 2.2, -9, 9); // halo kicked by the impact too
    }
    prevHitFlash = hitFlash;
    // Integrate impacts at a stable step even on distant, throttled rigs.
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    for (let i=0;i<steps;i++) {
      flinchVel += (-flinch * 110 - flinchVel * 12) * h;
      flinch += flinchVel * h;
    }
    // Squared so the flare snaps on with the hit and falls off fast (hitFlash
    // itself decays linearly in the game); a body hit (0.62) is a clear pulse,
    // a head hit (1.0) about 2.5× that.
    if (!armorBase) armorBase = armorMats.map((m) => ({ color: m.emissive.clone(), intensity: m.emissiveIntensity }));
    const armorK = Math.min(1, hitFlash * hitFlash);
    if (armorK > 0.002) setArmorFlash(armorK);
    else if (armorFlashOn) setArmorFlash(0);

    // ── Halo wobble on hard direction changes (spring on turn-rate delta) ────
    crownWobbleVel += (visualTurn - prevTurn) * 2.4;
    prevTurn = visualTurn;
    crownWobbleVel += (-crownWobble * 90 - crownWobbleVel * 7) * dt;
    crownWobble += crownWobbleVel * dt;

    // ── Charge / fire ───────────────────────────────────────────────────────
    attackWindUp = damp(attackWindUp, (windUpTimer > 0 ? 0.18 + windUpProgress * 0.82 : atkPulse), isAttacking ? 10 : 8, dt);
    if (isAttacking && !prevIsAttacking) { attackFireFlash = 1; fireHoldTimer = 0.08; ringPulseScale = 0.08; ringPulseOpacity = 1; }
    prevIsAttacking = isAttacking;
    if (fireHoldTimer > 0) fireHoldTimer -= dt; else attackFireFlash = damp(attackFireFlash, 0, 14, dt);
    const charge = smoothstep(attackWindUp);

    // ── Separation: rush fast → parts shift apart slightly, slow/charging → snap ─────
    // Kept SUBTLE (×0.32) with a slower tumble — the old full scatter read as a janky
    // "fly-apart". Now it's a cohesive body that only loosens a little at speed.
    // EXCEPT during a Blink phase-out (enemyRef.phaseOut 0..1): the Seraph's body
    // FULLY scatters for the teleport hold, then snaps back together on arrival —
    // "reassembles out of the lightning".
    const speedNorm = clamp01(visualSpeed / 6.0);
    const phaseOut = clamp01(enemyRef?.phaseOut || 0);
    const sepTarget = Math.max(phaseOut, clamp01(smoothstep(speedNorm) * (1 - charge) - charge * 0.5) * 0.32);
    // assemble FAST (snap to attack), scatter a touch slower; phase-out scatters fast too
    separation = damp(separation, sepTarget, sepTarget > separation ? (phaseOut > 0 ? 14 : 5) : 9, dt);
    applySeparation(separation, elapsed * 2.4);

    if (prevPhaseOut > 0.5 && phaseOut <= 0.01) arrivalWhip = 1; // reassembled — snap
    prevPhaseOut = phaseOut;
    arrivalWhip = damp(arrivalWhip, 0, 6, dt);

    // ── Post-separation part offsets (applySeparation just reset every part to
    //    its base pose, so these are pure per-frame offsets — never accumulate) ─
    // Cherub: parts contract inward while channeling Sanctuary Collapse or
    // charging the EMP, then pop outward on the EMP release.
    const contract = Math.max(channelBlend * 0.45, empCharge * 0.75);
    if (contract > 0.01 || empFlash > 0.01) {
      const k = -contract * 0.3 + empFlash * 0.5;
      for (const p of sepParts) {
        p.obj.position.x += p.dx * p.amp * k;
        p.obj.position.y += p.dy * p.amp * k;
        p.obj.position.z += p.dz * p.amp * k;
      }
    }
    // Warden: crown shards flare outward on aggro, charge INWARD during the
    // Judgment Lance wind-up, then blast out with the shot (anticipation-snap).
    shardFlare = damp(shardFlare, enemyRef?.aggroed ? 1 : 0, 3, dt);
    const shardK = shardFlare * 0.10 - smootherStep(attackWindUp) * 0.16 + attackFireFlash * 0.22;
    if (Math.abs(shardK) > 0.005) {
      for (const p of sepParts) {
        if (!p.isShard) continue;
        p.obj.position.x += p.dx * shardK;
        p.obj.position.y += p.dy * shardK;
        p.obj.position.z += p.dz * shardK;
      }
    }

    // ── The performance ─────────────────────────────────────────────────────
    const kind: DroneKind = isSeraph ? "seraph" : isCherub ? "cherub" : "warden";
    if (performanceKind !== kind) {
      performance = createDronePerformance(kind); performanceKind = kind;
    }
    if (enemyRef?.enters) { enemyRef.enters = false; performance.enter(); }
    const mesh = enemyRef?.mesh, yawNow = mesh ? mesh.rotation.y : 0, cos = Math.cos(yawNow), sin = Math.sin(yawNow);
    if (mesh && dt > 0) {
      const mx = mesh.position.x - lastX, mz = mesh.position.z - lastZ;
      // A blink or a respawn is not flight.
      const jumped = !(Math.hypot(mx, mz) < 1.2);
      const k = 1 - Math.exp(-9 * dt), nx = jumped ? 0 : mx / dt, nz = jumped ? 0 : mz / dt;
      const ox = velX, oz = velZ;
      velX += (nx - velX) * k; velZ += (nz - velZ) * k;
      const ka = 1 - Math.exp(-7 * dt);
      accX += ((velX - ox) / dt - accX) * ka; accZ += ((velZ - oz) / dt - accZ) * ka;
      lastX = mesh.position.x; lastZ = mesh.position.z;
      const lift = enemyRef.verticalLift || 0;
      climb += ((lift - lastLift) / dt - climb) * ka; lastLift = lift;
    }
    // Where the target is, as the head has to turn to see it.
    let lookYaw = 0, lookPitch = 0;
    if (mesh && enemyRef.aggroed && Number.isFinite(enemyRef.goalX)) {
      const tx = enemyRef.goalX - mesh.position.x, tz = enemyRef.goalZ - mesh.position.z;
      lookYaw = clamp(Math.atan2(tx * cos - tz * sin, tx * sin + tz * cos), -.9, .9);
      lookPitch = clamp(Math.atan2(.55 + (enemyRef.verticalLift || 0) * .22, Math.max(1, Math.hypot(tx, tz))), 0, .4);
    }
    const serial = enemyRef?.hitSerial || 0;
    if (struck) {
      const known = serial !== hitSerial, a = Math.random() * 6.28;
      const wx = known ? enemyRef.hitDirX || 0 : Math.sin(a), wz = known ? enemyRef.hitDirZ || 0 : Math.cos(a);
      const impact = known ? enemyRef.impact : null;
      performance.strike(wx * cos - wz * sin, wx * sin + wz * cos, clamp(known ? enemyRef.hitPower || 1 : .5, .2, 2), impact?.region ?? (enemyRef.hitHigh ? "head" : "chest"), !!impact?.broke);
    }
    hitSerial = serial;
    const thrown = enemyRef?.barrageActive ? enemyRef.barrageSpawned || 0 : 0;
    const beat = thrown > barrageCount ? 1 : 0;
    barrageCount = thrown;
    const pose = performance.update(dt, {
      time: elapsed, vx: velX * cos - velZ * sin, vz: velX * sin + velZ * cos, ax: accX * cos - accZ * sin, az: accX * sin + accZ * cos,
      climb, turnRate: visualTurn, phase: enemyRef?.aiPhase || null, aggroed: !!enemyRef?.aggroed, staged: !!enemyRef?.staged,
      windUp: windUpTimer > 0 ? windUpProgress : -1, barrage: enemyRef?.barrageActive === true, barrageBeat: beat,
      channel: channelBlend > .02 && (enemyRef?.megaBlastTimer || 0) > 0 ? channelBlend : 0, empCharge, phaseOut,
      lookYaw, lookPitch, hurt: rageBlend, cut: enemyRef?.shock === "cut",
      slip: enemyRef?.act === "slip" ? Math.sign(Math.cos(enemyRef.actWay) * cos - Math.sin(enemyRef.actWay) * sin) : 0, guard: enemyRef?.act === "guard",
    });
    if (enemyRef) enemyRef.handsFull = performance.occupied;
    if (mesh && performance.cues.length) mesh.userData.cues = [...(mesh.userData.cues || []), ...performance.cues.splice(0)].slice(-8);
    warden.position.y = baseY + HOVER_BASE + separation * 0.18;
    putPose(performance.motion, pose);
    for (let ri = 0; ri < rig.rods.length; ri++) {
      const rod = rig.rods[ri];
      rod.group.rotation.z -= ((ri - 2) / 2) * pose.fan * 0.42;
      rod.group.rotation.x += Math.min(0, pose.fan) * .55 - pose.chestX * .5;
    }

    // ── Reactor / face core / crown spin ────────────────────────────────────
    reactorPulsePhase += (1.2 + atkPulse * 2.8) * Math.PI * 2 * dt;
    if (rig.reactorCore) rig.reactorCore.scale.setScalar(Math.max(0.1, 1 + Math.sin(reactorPulsePhase) * 0.13 + charge * 0.7 + attackFireFlash * 1.6));
    if (rig.faceCore)    rig.faceCore.scale.setScalar(1 + charge * 0.7 + attackFireFlash * 2.2);
    crownSpin += (0.6 + charge * charge * 7 + separation * 5 + attackFireFlash * 14 + rageBlend * 6) * dt;
    if (rig.crown) {
      rig.crown.rotation.y = crownSpin; // override the separation Y term
      rig.crown.rotation.z += crownWobble; // halo wobble on hard turns / hits
    }

    fault = armour.update(dt);
    // ── Energy glow ─────────────────────────────────────────────────────────
    // A blow to the core browns the lights out for a moment.
    if (fault) shorted = fault.strong ? 1 : .6;
    shorted = damp(shorted, 0, 7, dt);
    const brownOut = Math.max(performance.shock, shorted) * (.55 + .45 * Math.sin(elapsed * 61) * Math.sin(elapsed * 23));
    if (rig.reactorCore && brownOut > .01) rig.reactorCore.scale.multiplyScalar(1 - brownOut * .55);
    const glow = clamp01((1 - brownOut * .8) * (0.78 + 0.19 * Math.sin(reactorPulsePhase) + charge * 0.6 + attackFireFlash * 0.5));
    energyMats.forEach((m) => { if (!m.userData.isRodTip && !m.userData.isVisor) m.opacity = damp(m.opacity, glow, brownOut > .05 ? 34 : 10, dt); });
    rig.rods.forEach((r) => { if (r.tipMat) r.tipMat.opacity = damp(r.tipMat.opacity, glow, 10, dt); });
    // Visor slit: quick-pulses on attacks/EMP (fast attack, slower settle).
    const visorTarget = clamp01(0.55 + charge * 0.5 + attackFireFlash * 1.4 + empFlash * 1.2 + Math.abs(flinch) * 0.3);
    matVisor.opacity = damp(matVisor.opacity, visorTarget, (attackFireFlash > 0.3 || empFlash > 0.3) ? 30 : 8, dt);

    // ── Arc electricity between rod tips (matches the lightning aesthetic) ───
    // rig.ownArcs: the game lays real arcs between the rods (modules/arc_fx.ts), and no ring is thrown off.
    const arcIntensity = rig.ownArcs ? 0 : clamp01(smoothstep(clamp01((attackWindUp - 0.25) / 0.75)) * 0.85 + rageBlend * 0.5 + attackFireFlash * 0.6);
    for (const { arcLine } of rig.arcLines) arcLine.visible = arcIntensity > 0.01;
    if (arcIntensity > 0.01) {
      rig.rods.forEach((r) => { if (!r._wt) r._wt = new THREE.Vector3(); r.tipMesh.getWorldPosition(r._wt); });
      rig.arcLines.forEach(({ arcLine, posArr, nPts, mat }, ai) => {
        const rA = rig.rods[ai], rB = rig.rods[ai + 1];
        backRig.worldToLocal(_arcV.copy(rA._wt)); const ax = _arcV.x, ay = _arcV.y, az = _arcV.z;
        backRig.worldToLocal(_arcV.copy(rB._wt)); const bx = _arcV.x, by = _arcV.y, bz = _arcV.z;
        const jag = 0.14 * arcIntensity;
        for (let p = 0; p < nPts; p++) {
          const tt = p / (nPts - 1), env = Math.sin(tt * Math.PI);
          posArr[p * 3]     = ax + (bx - ax) * tt + (Math.random() - 0.5) * 2 * jag * env;
          posArr[p * 3 + 1] = ay + (by - ay) * tt + (Math.random() - 0.5) * 2 * jag * env;
          posArr[p * 3 + 2] = az + (bz - az) * tt + (Math.random() - 0.5) * jag * env;
        }
        arcLine.geometry.attributes.position.needsUpdate = true;
        mat.opacity = arcIntensity * clamp01(0.45 + Math.sin(elapsed * 19.3 + ai * 2.1) * 0.55);
      });
    } else {
      rig.arcLines.forEach(({ mat }) => { mat.opacity = 0; });
    }

    // ── Discharge ring on fire ──────────────────────────────────────────────
    const dialCharge = Math.max(windUpProgress,channelBlend,empCharge,empFlash,arrivalWhip,atkPulse);
    // The Cherub's ring turns by itself, with its plates tipping inside it.
    turnA.setFromAxisAngle(AXIS_Z, isCherub ? performance.spin : 0);
    for(const {bone,side,index} of wings.values()) {
      const joint = JOINT_AT[bone.name as MotionJoint], step = isCherub ? 1 : 1 + index * .16;
      turnB.setFromEuler(euler.set(pose.wingCurl * .35, side * -pose.wingOpen * step * (isCherub ? .4 : 1), side * pose.wingLift * step * (isCherub ? .3 : 1))).premultiply(turnA);
      moved.fromArray(performance.motion.shift, joint * 3).applyQuaternion(turnB);
      bone.quaternion.fromArray(performance.motion.turn, joint * 4).premultiply(turnB);
      bone.position.set(moved.x + side * .055 * attackFireFlash, .21 + moved.y, -.29 + moved.z);
      if(isCherub) bone.scale.setScalar(1 + contract*-.12 + empFlash*.4);
    }
    dial.rotation.z += dt*(isSeraph ? -1 : 1)*(.65+dialCharge*6);
    dial.scale.setScalar(1+.32*dialCharge);
    dialMat.opacity = (.46+.14*Math.sin(elapsed*4)+.5*dialCharge)*(1-phaseOut);
    auraMat.opacity=(.66+.25*glow)*(1-phaseOut);
    aura.scale.set(.58+dialCharge*1.12,.52+dialCharge*.26,1);
    dischargeRing.rotation.x = isSeraph ? 0 : Math.PI/2;
    dischargeRing.visible = !rig.ownArcs && ringPulseOpacity > 0.01;
    if (ringPulseOpacity > 0.01) {
      ringPulseScale += (2.5 + ringPulseScale * 2.8) * dt;
      ringPulseOpacity = damp(ringPulseOpacity, 0, 2.6, dt);
      dischargeRing.scale.setScalar(ringPulseScale);
      dischargeRingMat.opacity = ringPulseOpacity * 0.8;
    } else {
      dischargeRingMat.opacity = 0; ringPulseScale = 0.08;
    }

    // ── Rage (< 40% HP): overload colour (the body's sag and shorts are in the performance) ───────────────────────────
    rageBlend = damp(rageBlend, smoothstep(clamp01(1 - hpRatio / 0.40)), 1.2, dt);
    if (rageBlend > 0.01) {
      const rt = rageBlend * (.75 + .25 * Math.sin(elapsed * 23) * Math.sin(elapsed * 7.3));
      energyMats.forEach((m) => { if (m.userData.baseColor) m.color.lerpColors(m.userData.baseColor, rageColor, rt * 0.7); });
    }
  }

  function _updateDead(dt) {
    deadTime += dt; fault = null; armour.cool(dt);
    if (armorFlashOn) setArmorFlash(0);
    if (!_captured) captureParts();
    const t = clamp01(deadTime / 1.4), swell = Math.max(.12, deathHold);
    // The core swells, stutters, then goes.
    if (rig.reactorCore) {
      const rs = deadTime < swell ? 1 + deadTime/swell*1.7 + Math.sin(deadTime*90)*.3 : Math.max(0,2.8-(deadTime-swell)*10);
      rig.reactorCore.scale.setScalar(Math.max(0, rs));
    }
    if (!coreGone && deadTime >= swell) { coreGone = true; burstOrigin.copy(deathParts?.[1]?.position ?? burstOrigin); onDeath?.('core', burstOrigin); }
    if (rig.faceCore) rig.faceCore.scale.setScalar(Math.max(0, 1 - t * 1.5));
    for(const p of deathParts || []) {
      const steps=Math.ceil(dt*120);
      for(let step=0;step<steps && !p.settled;step++) {
        const h=dt/steps;
        if(p.wait>0) {
          // Still held: the whole body drifts on, sags as the lift fails and shakes.
          p.wait-=h;
          const fail=deathHold>0 ? Math.min(1,deadTime/deathHold) : 1, shake=kind==='cherub' ? .5 : 1.1;
          p.position.x+=(deathDrift.x*.8+deathShove.x*.35+Math.sin(deadTime*71+p.position.y*9)*shake*fail)*h;
          p.position.y-=(kind==='cherub' ? .15 : .9)*fail*h;
          p.position.z+=(deathDrift.z*.8+deathShove.z*.35+Math.cos(deadTime*63+p.position.y*9)*shake*fail)*h;
          continue;
        }
        p.velocity.y-=9.81*h;p.position.addScaledVector(p.velocity,h);
        // A wall stops a piece instead of swallowing it.
        if(step===0 && options.blocked?.(p.position.x+Math.sign(p.velocity.x)*.12,p.position.z+Math.sign(p.velocity.z)*.12)) {
          p.position.addScaledVector(p.velocity,-h*2);p.velocity.x*=-.25;p.velocity.z*=-.25;
        }
        deathParentQ.setFromEuler(deathEuler.set(p.spin.x*h,p.spin.y*h,p.spin.z*h));
        p.quaternion.premultiply(deathParentQ).normalize();
        if(p.resting) p.quaternion.slerp(p.resting,1-Math.exp(-12*h));
        let bottom=Infinity;
        for(const corner of p.corners)bottom=Math.min(bottom,deathPoint.copy(corner).applyQuaternion(p.quaternion).y);
        const floor=options.groundHeight?.(p.position.x,p.position.z,p.position.y) ?? 0;
        if(p.position.y+bottom<floor) {
          p.position.y=floor-bottom;
          const heavy=p.obj===rig.chest || p.obj===rig.pelvis;
          if(heavy && impactTime<0 && p.velocity.y<-.85) {
            impactTime=deadTime;
            impactOrigin.set(p.position.x,floor+.025,p.position.z);
            onDeath?.('ground',impactOrigin);
          }
          if(!p.resting && (wings.has(p.obj.name) || heavy || p.obj===rig.shoulderL || p.obj===rig.shoulderR)) {
            const normal=deathPoint.set(0,0,1).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(p.shape)).applyQuaternion(p.quaternion);
            p.resting=new THREE.Quaternion().setFromUnitVectors(normal,deathScale.set(0,Math.sign(normal.y)||1,0)).multiply(p.quaternion);
            p.spin.set(0,0,0);
          }
          if(p.velocity.y<-.85) {
            p.velocity.y*=heavy ? -.13 : -.26;
            p.spin.multiplyScalar(.56);
            p.velocity.x*=.69;p.velocity.z*=.69;
          } else {
            p.velocity.y=Math.max(0,p.velocity.y);
            const friction=Math.exp(-(heavy?14:9)*h);
            p.velocity.x*=friction;p.velocity.z*=friction;
            p.spin.multiplyScalar(friction);
            p.settled=p.velocity.lengthSq()<.001 && p.spin.lengthSq()<.002;
          }
        }
      }
      deathPoint.copy(p.center).applyQuaternion(p.quaternion).negate().add(p.position);
      p.obj.matrix.makeRotationFromQuaternion(p.quaternion).multiply(p.shape).setPosition(deathPoint);
      p.obj.matrix.premultiply(inverseRoot.copy(p.obj.parent.matrixWorld).invert());
      p.obj.updateMatrixWorld(true);
    }
    energyMats.forEach((m) => { m.opacity = damp(m.opacity, Math.max(0, 1 - t * 1.3), 8, dt); });
    updateBurst();
    auraMat.opacity=Math.max(0,1-deadTime*2.6);
    aura.scale.setScalar(.6+deadTime*3);
    dischargeRingMat.opacity = 0;
    dial.scale.setScalar(1+deadTime*5);
    dialMat.opacity=Math.max(0,1-deadTime*3);
    rig.arcLines?.forEach(({ mat }) => { mat.opacity = 0; });
  }

  function setDead(v = true, enemyRef = null) {
    if(v){startDeath(enemyRef);return;}
    dead = false;
    if (!v) {
      for(const p of deathParts || []) {
        p.obj.matrixAutoUpdate=true;
        p.obj.position.copy(p.localPosition);
        p.obj.quaternion.copy(p.localQuaternion);
        p.obj.updateMatrix();
      }
      if(deathParts)for(const o of [body,lights])if(o?.boundingSphere)o.boundingSphere.radius/=3;
      deathParts=null;
      if(trails)trails.visible=smoke.visible=false;
      aura.scale.setScalar(.56);
      auraMat.opacity=.72;
      dial.scale.setScalar(1);
      deadTime = 0; separation = 0; attackWindUp = 0; attackFireFlash = 0;
      prevIsAttacking = false; fireHoldTimer = 0;
      ringPulseOpacity = 0; rageBlend = 0; crownSpin = 0;
      flinch = 0; flinchVel = 0; prevHitFlash = 0; flinchSide = 1; hitSerial = 0;
      if (armorFlashOn) setArmorFlash(0);
      crownWobble = 0; crownWobbleVel = 0; prevTurn = 0; shardFlare = 0;
      barrageCount = 0; channelBlend = 0; empFlash = 0; prevEmpT = 0; arrivalWhip = 0; prevPhaseOut = 0;
      lastX = NaN; velX = velZ = accX = accZ = lastLift = climb = 0;
      performance?.reset();
      armour.reset(); fault = null; shorted = 0;
      reseed();
      if (baseY !== null) warden.position.y = baseY + HOVER_BASE;
      for (const p of sepParts) { p.obj.position.set(p.bx, p.by, p.bz); p.obj.rotation.set(p.rx, p.ry, p.rz); }
      energyMats.forEach((m) => { if (m.userData.baseColor) m.color.copy(m.userData.baseColor); });
      if(rig.reactorCore)rig.reactorCore.scale.setScalar(1);
      if(rig.faceCore)rig.faceCore.scale.setScalar(1);
      warden.rotation.set(0, 0, 0);
      for (const joint of [rig.pelvis, rig.spine, rig.chest, rig.elbowL, rig.elbowR, rig.handL, rig.cannonR]) joint?.rotation.set(0, 0, 0);
      for (const [key, rest] of Object.entries(home)) rig[key].position.copy(rest);
      for (const { bone } of wings.values()) bone.scale.setScalar(1);
    }
  }
  const armour = createArmourDamage(THREE, body, hurt);
  function dispose() {
    trails?.geometry.dispose();
    warden.traverse((o) => { if (o.isMesh && o !== body) o.geometry?.dispose?.(); });
    allMaterials.forEach((m) => m.dispose?.()); lights?.material.dispose();
    rig.rods.forEach((r) => r.tipMat?.dispose?.());
    rig.arcLines?.forEach(({ arcLine }) => arcLine.geometry?.dispose?.());
  }

  return { root: warden, rig, skeleton, body, armour, update, setDead, dispose, perform: (name: string) => performance?.perform(name),  doing: () => performance?.doing,
    /** The wiring shorted out this frame: where, or null. */
    get fault() { return fault; }, set onDeath(listener) { onDeath = listener; } };
}
