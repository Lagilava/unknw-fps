// modules/fire_shading.ts — how baked fire becomes coloured light.
// ─────────────────────────────────────────────────────────────────────────────
// The fire textures (src/scripts/bake-fire-flipbook.py) are volume renders of 3D
// fluid simulations. They hold DATA, not colour: R = temperature, G = opacity,
// B = how much light from above gets through. This file owns the one place that
// turns temperature into colour, so the flamethrower, burning ground, burning
// enemies and muzzle flashes all burn with the same fire.

/** Page-relative, like every runtime asset path (see CLAUDE.md). */
const FX_ROOT = "../assets/textures/fx";
export const FIRE_FLIPBOOK_URL = `${FX_ROOT}/fire-flipbook.webp`;
export const MUZZLE_BLAST_URL = `${FX_ROOT}/muzzle-blast.webp`;

/** Shared by every fire fragment shader. No backticks in here (template literal). */
export const FIRE_GLSL = /* glsl */ `
// Temperature (0 cold soot .. 1 white hot) to scene-linear light. The
// climb is steep on purpose: most of a flame is deep orange, a little is white hot,
// and the dark folds between are what make it read as fire. Lifting all of it
// washes it to cream. The game's grade clamps each channel to 1 before tone
// mapping, so hue at the top comes from green and blue catching up with red.
vec3 fireLight(float heat) {
  float h = clamp(heat, 0.0, 1.25);
  float hot = smoothstep(0.42, 1.15, h);
  vec3 c = vec3(1.0, mix(0.10, 0.38, hot), 0.07 * hot * hot);
  return c * 3.4 * pow(h, 3.4);
}
`;

/** Load a data texture. Until it arrives (or if it never does) `target.value`
 *  keeps a neutral 1x1 stand-in, so effects are soft blobs rather than missing. */
export function loadFireTexture(THREE: any, url: string): { uniform: { value: any }; ready: Promise<void> } {
  const blank = new THREE.DataTexture(new Uint8Array([190, 150, 160, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniform = { value: blank };
  if (typeof document === "undefined") return { uniform, ready: Promise.resolve() };
  const ready = new Promise<void>((resolve) => {
    new THREE.TextureLoader().load(url, (texture: any) => {
      texture.colorSpace = THREE.NoColorSpace;
      texture.flipY = false;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      uniform.value = texture;
      blank.dispose();
      resolve();
    }, undefined, () => {
      console.warn(`Fire texture failed to load: ${url}`);
      resolve();
    });
  });
  return { uniform, ready };
}
