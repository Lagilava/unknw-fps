/**
 * What an upgraded gun looks like. The press engraves it and lays metal into the cuts: copper first,
 * then silver, then gold, with one more ring for every level. Between the lines the gun keeps its own
 * baked finish untouched. It must never be tinted as a whole again: that hid all of its detail.
 *
 * Drawn in the gun's own shader from gun-local position (x along the barrel, y up), so it costs no
 * draw, no light and no texture, and a level change is one uniform. WebGPU ignores the patch.
 */
import type { GunType } from './gun_config';

/**
 * Where the metal goes, on parts of each gun with nothing else on them.
 * `rings`: x of the first ring and the gap between rings, on the barrel (pistols: the plain bit of slide).
 * `top`: x of the first mark along the top, the ones seen while aiming. `rear`: height of the first
 * chevron on the back plate instead, where that is what the eye sees. `line`: height, start and end of the flank line.
 */
interface Place { rings: [number, number]; top?: number; rear?: number; line: [number, number, number] }
const PLACES: Record<GunType, Place> = {
  pistol: { rings: [.122, .0075], rear: .078, line: [.012, -.17, .27] },
  rifle: { rings: [.72, .02], top: -.2, line: [.064, -.24, .62] },
  shotgun: { rings: [.70, .017], top: -.2, line: [.088, -.27, .22] },
  smg: { rings: [.40, .014], top: -.17, line: [-.018, -.17, .25] },
  lmg: { rings: [.98, .024], top: -.2, line: [-.024, -.36, .31] },
  dmr: { rings: [.76, .02], top: -.2, line: [-.05, -.28, .22] },
  akimbo: { rings: [.105, .0065], rear: .078, line: [.008, -.17, .30] },
  flak: { rings: [.76, .024], top: -.2, line: [.082, -.38, .27] },
  sniper: { rings: [.72, .024], top: -.2, line: [-.042, -.3, .25] },
};
const NOWHERE = 99;
/** How much more light dark gun metal sends back than what was baked. */
const STEEL_LIFT = 5.2;

/** level now, level before, sweep (0 = none, else the flash runs 0..1 down the gun), seconds */
export interface UpgradeMark { value: { x: number; y: number; z: number; w: number } }

/** The gun's mark, made on first use: the model may arrive long after the level is known. */
export function upgradeMark(THREE: any, gun: any): UpgradeMark {
  return gun.userData.upgradeMark ||= { value: new THREE.Vector4(0, 0, 0, 0) };
}

export function setUpgradeLevel(THREE: any, gun: any, level: number) {
  const mark = upgradeMark(THREE, gun).value;
  if (mark.x === level) return;
  mark.y = level > mark.x ? mark.x : level;
  mark.x = level;
}

/** Every frame: `press` runs 1 to 0 while the gun comes out of the machine. */
export function updateUpgradeMark(THREE: any, gun: any, press: number, seconds: number) {
  const mark = upgradeMark(THREE, gun).value;
  mark.z = press > 0 ? 1 - press : 0;
  if (press <= 0) mark.y = mark.x;
  mark.w = seconds;
}

/** Writes each vertex's place on the whole gun, so the lines run on across its separate parts. */
export function placeOnGun(THREE: any, model: any) {
  if (model.userData.placedOnGun) return;
  model.userData.placedOnGun = true;
  model.updateMatrixWorld(true);
  const inverse = model.matrixWorld.clone().invert(), toGun = new THREE.Matrix4(), v = new THREE.Vector3();
  model.traverse((mesh: any) => {
    if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial) return;
    const position = mesh.geometry.attributes.position, place = new Float32Array(position.count * 3);
    toGun.multiplyMatrices(inverse, mesh.matrixWorld);
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(toGun).toArray(place, i * 3);
    mesh.geometry.setAttribute('gunPlace', new THREE.BufferAttribute(place, 3));
  });
}

const ENGRAVING = /* glsl */`
varying vec3 vGunPlace;
uniform vec4 uMark;
uniform vec3 uLine;
uniform vec2 uRings, uAimed;
float gInlay = 0., gGroove = 0.;
vec3 gMetal = vec3(0.);
// A line of half width w around d = 0: x is the metal, y the dark cut it sits in. Thin with distance, never jagged.
vec2 inlayLine(float d, float w, float px) {
  float fade = clamp(w * 2.6 / px, 0., 1.);
  float metal = 1. - smoothstep(w - px * .5, w + px * .5, d);
  return vec2(metal, (1. - smoothstep(w * 1.9, w * 1.9 + px, d)) * (1. - metal)) * fade;
}
void engrave() {
  float sweepX = mix(.95, -.75, uMark.z);
  float level = uMark.z > 0. && vGunPlace.x < sweepX ? uMark.y : uMark.x;
  if (level < .5) return;
  vec3 dx = dFdx(vGunPlace), dy = dFdy(vGunPlace);
  vec3 face = abs(normalize(cross(dx, dy)));
  float px = max(length(dx), length(dy));
  vec2 line = vec2(0.);
  // Rings round the barrel, one for each level.
  float x = vGunPlace.x - uRings.x, n = clamp(floor(x / uRings.y + .5), 0., level - 1.);
  if (face.x < .8 && vGunPlace.y > -.02 && vGunPlace.y < .125) line = max(line, inlayLine(abs(x - n * uRings.y), uRings.y * .17, px));
  // The same count where the aiming eye finds it: across the top, or as chevrons on the back plate.
  x = vGunPlace.x - uAimed.x; n = clamp(floor(x / .03 + .5), 0., level - 1.);
  if (face.y > .6 && vGunPlace.y > .045 && vGunPlace.y < .145) line = max(line, inlayLine(abs(x - n * .03), .0034, px));
  float z = abs(vGunPlace.z); if (z > .15) z = abs(z - .285); // the akimbo pair sit either side of the middle
  x = uAimed.y - vGunPlace.y - z * .45; n = clamp(floor(x / .0095 + .5), 0., level - 1.);
  if (face.x > .6 && z < .017) line = max(line, inlayLine(abs(x - n * .0095), .0017, px));
  // One line along each flank, longer with every level; from silver on, water runs beside it.
  if (face.z > .6 && vGunPlace.x > uLine.y && vGunPlace.x < mix(uLine.y, uLine.z, min(1., level / 5.))) {
    line = max(line, inlayLine(abs(vGunPlace.y - uLine.x), .0016, px));
    if (level > 2.5) line = max(line, inlayLine(abs(vGunPlace.y - uLine.x - .0085 - .0028 * sin(vGunPlace.x * 120.)), .0011, px));
  }
  gInlay = line.x; gGroove = line.y * (1. - line.x);
  gMetal = level < 2.5 ? vec3(.78, .36, .2) : level < 4.5 ? vec3(.8, .84, .88) : vec3(.95, .66, .24);
}
`;

export function engraveMaterial(THREE: any, material: any, gun: any, gunType: GunType) {
  const place = PLACES[gunType], mark = upgradeMark(THREE, gun);
  const previous = material.onBeforeCompile;
  const key = `${material.customProgramCacheKey()}|gun-upgrade`;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = function (shader: any, renderer: any) {
    previous.call(this, shader, renderer);
    shader.uniforms.uMark = mark;
    shader.uniforms.uLine = { value: new THREE.Vector3(...place.line) };
    shader.uniforms.uRings = { value: new THREE.Vector2(...place.rings) };
    shader.uniforms.uAimed = { value: new THREE.Vector2(place.top ?? NOWHERE, place.rear ?? NOWHERE) };
    shader.vertexShader = 'attribute vec3 gunPlace;\nvarying vec3 vGunPlace;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGunPlace = gunPlace;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${ENGRAVING}\nvoid main() {\n  engrave();`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .75 * gGroove), gMetal, gInlay);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, .3, gInlay);')
      // The baked steel is as dark as the plastic beside it (it reflected 5%), so both read as one black lump. Bare and
      // parkerised metal gets a real metal's reflection here; plastic, rubber, brass and worn edges stay as they are.
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float gSteel = smoothstep(.12, .7, metalnessFactor) * exp(-6. * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
        diffuseColor.rgb *= 1. + vec3(1.05, 1., .9) * ${STEEL_LIFT.toFixed(2)} * gSteel * (1. - gInlay); // a touch warm: it mirrors a blue sky
        metalnessFactor = mix(metalnessFactor, .9, gInlay);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += gMetal * gInlay * .06;
        // The top level keeps a slow glint travelling through the gold.
        totalEmissiveRadiance += gMetal * gInlay * step(6.5, uMark.x) * .9 * pow(.5 + .5 * sin(vGunPlace.x * 7. + uMark.w * 1.6), 12.);
        if (uMark.z > 0.) {
          float hot = vGunPlace.x - mix(.95, -.75, uMark.z);
          totalEmissiveRadiance += vec3(1., .62, .28) * (3. * exp(-abs(hot) * 60.) + 2.2 * gInlay * exp(-max(hot, 0.) * 5.) * step(0., hot));
        }`);
  };
}
