// modules/muzzle_flash.ts — muzzle blasts.
// ─────────────────────────────────────────────────────────────────────────────
// One mesh per gun, one draw call, no lights (the game's permanent gunFlash light
// does the lighting). The mesh is two cards showing the same simulated blast:
//   side card   lies along the barrel and turns to face the camera — the plume;
//   front card  faces the camera — the star you see looking down the barrel.
// The over-the-shoulder camera looks ~25 degrees off the barrel, where either one
// alone falls apart: the plume foreshortens to nothing and the star has no length.
// Each is weighted by how well the current angle shows it.
//
// The mesh rides on the muzzle, so the flash never lags behind a moving gun. What
// should stay behind in the world (gas, sparks) is thrown into the shared particle
// system by blastDebris().
//
// Preview: __fxLab.muzzle("rifle") in src/fx_lab.html.
import { FIRE_GLSL, MUZZLE_BLAST_URL, loadFireTexture } from "./fire_shading";

export type BlastStyle = "rifle" | "compact" | "shot" | "brake";
/** Texture row per style (see BLASTS in bake-fire-flipbook.py). */
const ROW: Record<BlastStyle, number> = { rifle: 0, compact: 1, shot: 2, brake: 3 };

interface Blast {
  style: BlastStyle;
  /** Metres covered by the whole tile; the visible plume is about 60% of it. */
  size: number;
  /** Brightness. 1 = a full rifle round. */
  gain: number;
  /** Gas left behind, and burning flecks thrown. */
  smoke: number;
  sparks: number;
}

/** The look of every gun, keyed by gun type. */
export const MUZZLE_BLASTS: Record<string, Blast> = {
  rifle:   { style: "rifle", size: 1.22, gain: 1, smoke: 1, sparks: 3 },
  smg:     { style: "compact", size: 1.07, gain: 0.9, smoke: 0.7, sparks: 2 },
  pistol:  { style: "compact", size: 1.01, gain: 0.9, smoke: 0.8, sparks: 2 },
  akimbo:  { style: "compact", size: 1.01, gain: 0.9, smoke: 0.7, sparks: 2 },
  lmg:     { style: "rifle", size: 1.44, gain: 1.1, smoke: 1.2, sparks: 4 },
  dmr:     { style: "brake", size: 1.28, gain: 1, smoke: 1.4, sparks: 4 },
  sniper:  { style: "brake", size: 1.55, gain: 1.2, smoke: 2.4, sparks: 6 },
  shotgun: { style: "shot", size: 1.33, gain: 1.1, smoke: 2.4, sparks: 10 },
  flak:    { style: "shot", size: 1.44, gain: 1.15, smoke: 2.8, sparks: 12 },
};
const blastFor = (gun: string): Blast => MUZZLE_BLASTS[gun] ?? MUZZLE_BLASTS.rifle;

const VERT = /* glsl */ `
uniform float uSize;
uniform float uRoll;
uniform vec2 uFlip;
varying vec2 vUv;
varying float vFront;
varying float vWeight;
void main() {
  vec3 at = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 axis = normalize((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vec3 sight = normalize(at);
  float along = abs(dot(axis, sight));          // 1 = looking down the barrel
  float across = sqrt(max(0.0, 1.0 - along * along));
  vec2 c = position.xy;                         // corner, 0..1
  vFront = position.z;
  vec3 p;
  if (vFront > 0.5) {
    vec2 q = (c - 0.5) * uSize * 0.92;
    float cs = cos(uRoll), sn = sin(uRoll);
    q = mat2(cs, sn, -sn, cs) * q;
    p = at + axis * uSize * 0.05 + vec3(q, 0.0);
    vWeight = smoothstep(0.35, 0.80, along);
    vUv = vec2(uFlip.x > 0.0 ? c.x : 1.0 - c.x, 1.0 - c.y);
  } else {
    vec3 up = cross(axis, sight);
    up = dot(up, up) > 1e-5 ? normalize(up) : vec3(0.0, 1.0, 0.0);
    p = at + axis * (c.x - 0.14) * uSize + up * (c.y - 0.5) * uSize * uFlip.y;
    vWeight = smoothstep(0.05, 0.32, across);
    vUv = vec2(c.x, 1.0 - c.y);
  }
  gl_Position = projectionMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uBlast;
uniform float uAge;      // 0 at the shot, 1 when the flash is over
uniform float uRow;
uniform float uVariant;  // 0 or 1
uniform float uGain;
varying vec2 vUv;
varying float vFront;
varying float vWeight;
${FIRE_GLSL}
vec4 tileAt(float col, vec2 uv) {
  return texture2D(uBlast, (vec2(col, uRow) + clamp(uv, 0.004, 0.996)) / vec2(8.0, 4.0));
}
void main() {
  // The gas keeps expanding, so the picture grows a little over its short life.
  vec2 pivot = vFront > 0.5 ? vec2(0.5) : vec2(0.14, 0.5);
  vec2 uv = pivot + (vUv - pivot) / (0.80 + 0.30 * sqrt(uAge));
  float col = uVariant * 4.0 + (vFront > 0.5 ? 1.0 : 0.0);
  vec4 d = mix(tileAt(col, uv), tileAt(col + 2.0, uv), smoothstep(0.15, 0.75, uAge));
  float fade = 1.0 - smoothstep(0.55, 1.0, uAge);
  float heat = d.r * mix(1.3, 0.78, uAge);
  // Dense enough to hold its own against a sunlit street.
  float a = min(1.0, d.g * 1.6) * vWeight * fade;
  // White-hot gas right at the barrel, for the first moment only.
  float r = length((uv - pivot) * vec2(vFront > 0.5 ? 1.0 : 0.7, 1.0));
  float core = exp(-r * r * 1100.0) * (1.0 - smoothstep(0.0, 0.5, uAge)) * vWeight;
  vec3 light = fireLight(heat) * uGain * mix(3.6, 1.1, uAge) * a + vec3(1.0, 0.66, 0.32) * core * 4.0 * uGain;
  gl_FragColor = vec4(light, a * 0.75);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface MuzzleFlashFX {
  /** A flash mesh to parent to a muzzle whose +X points out of the barrel. */
  create(gun: string): any;
  /** t: 1 at the shot, 0 when over. A rising t starts a new, different blast. */
  set(mesh: any, visible: boolean, t: number, scale?: number): void;
  ready: Promise<void>;
  texture(): any;
}

/** WebGL only: three r166's WebGPU backend cannot compile a ShaderMaterial, so the
 *  game keeps its plain flash sprite there. */
export function createMuzzleFlashFX(THREE: any): MuzzleFlashFX {
  const { uniform: uBlast, ready } = loadFireTexture(THREE, MUZZLE_BLAST_URL);
  const geometry = new THREE.BufferGeometry();
  const corners: number[] = [];
  for (const card of [0, 1]) for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) corners.push(x, y, card);
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);

  return {
    ready,
    texture: () => uBlast.value,
    create(gun) {
      const blast = blastFor(gun);
      const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        name: "MuzzleBlast",
        // Sharing the uBlast object means one texture load serves every gun.
        uniforms: {
          uBlast, uAge: { value: 0 }, uRow: { value: ROW[blast.style] }, uVariant: { value: 0 },
          uGain: { value: blast.gain }, uSize: { value: blast.size }, uRoll: { value: 0 },
          uFlip: { value: new THREE.Vector2(1, 1) },
        },
        vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        // Premultiplied: bright like additive, but it also covers what is behind it,
        // so the flash keeps its colour against a bright sky.
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      mesh.name = "MuzzleBlast";
      mesh.visible = false;
      mesh.frustumCulled = false;     // the cards are placed in the vertex shader
      mesh.raycast = () => {};
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.renderOrder = 36;
      mesh.userData.blast = blast;
      mesh.userData.t = 0;
      return mesh;
    },
    set(mesh, visible, t, scale = 1) {
      mesh.visible = visible;
      if (!visible) { mesh.userData.t = 0; return; }
      const u = mesh.material.uniforms;
      if (t > mesh.userData.t) {
        // New shot: never the same picture twice in a row.
        u.uVariant.value = Math.random() < 0.5 ? 0 : 1;
        u.uFlip.value.set(Math.random() < 0.5 ? 1 : -1, Math.random() < 0.5 ? 1 : -1);
        const blast = mesh.userData.blast as Blast;
        // A muzzle brake vents sideways; the others have no fixed "up".
        u.uRoll.value = blast.style === "brake" ? (Math.random() - 0.5) * 0.25 : Math.random() * 6.283;
        mesh.userData.size = blast.size * (0.88 + Math.random() * 0.26);
      }
      mesh.userData.t = t;
      u.uSize.value = mesh.userData.size * scale;
      u.uAge.value = 1 - t;
    },
  };
}

/** Presets for what a shot leaves in the air. Registered once per particle system. */
export function defineBlastDebris(particleFX: any): void {
  particleFX.definePreset("muzzleGas", {
    layer: "alpha", shape: 14, life: [0.35, 0.7], size: [0.16, 0.95], sizePow: 0.45, clip: [0.45, 0.95],
    color: [0xb9b2a8, 0x9a958e], alpha: 0.30, gravity: -0.35, drag: 6.5, attack: 0.06, turb: 5,
  });
  // The thread of smoke that curls off a hot barrel after the shot.
  particleFX.definePreset("muzzleWisp", {
    layer: "alpha", shape: 14, delay: 0.09, life: [0.7, 1.25], size: [0.07, 0.55], sizePow: 0.7, clip: [0.5, 0.95],
    color: [0xc4beb5, 0x9f9a93], alpha: 0.20, gravity: -0.75, drag: 2.6, attack: 0.2, turb: 3,
  });
  particleFX.definePreset("muzzleSpark", {
    layer: "add", shape: 1, life: [0.05, 0.16], size: [0.34, 0.08],
    color: [0xffe2a0, 0xff5a10], alpha: 1, gravity: 6, drag: 5, hard: 2.4,
  });
}

/**
 * Gas and burning flecks for one shot. `dir` is a unit vector out of the barrel,
 * `vx/vz` the shooter's own velocity (the gas starts out moving with the gun).
 */
export function blastDebris(particleFX: any, gun: string, pos: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number }, vx = 0, vz = 0): void {
  const blast = blastFor(gun);
  const rnd = () => Math.random() - 0.5;
  // Horizontal unit vector across the barrel, for gas vented by a muzzle brake.
  const len = Math.hypot(dir.x, dir.z) || 1;
  const sx = -dir.z / len, sz = dir.x / len;
  const puff = (name: string, speed: number, side: number, scatter: number, size: number) =>
    particleFX.spawn(name, pos.x + dir.x * 0.05, pos.y + dir.y * 0.05, pos.z + dir.z * 0.05,
      dir.x * speed + sx * side + rnd() * scatter + vx, dir.y * speed + rnd() * scatter, dir.z * speed + sz * side + rnd() * scatter + vz,
      0, 0, size);
  const gas = blast.smoke * 1.6;
  const n = Math.floor(gas) + (Math.random() < gas % 1 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const side = blast.style === "brake" ? (i % 2 ? 1 : -1) * (3 + Math.random() * 3) : 0;
    puff("muzzleGas", (blast.style === "brake" ? 1.5 : 3) + Math.random() * 4, side, 1.6, 0.75 + blast.size * 0.35);
  }
  if (Math.random() < 0.55 * blast.smoke) puff("muzzleWisp", 0.35, 0, 0.3, 1);
  for (let i = 0; i < blast.sparks; i++) puff("muzzleSpark", 7 + Math.random() * 13, 0, 7, 0.7 + Math.random() * 0.6);
}
