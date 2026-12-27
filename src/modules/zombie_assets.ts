// Zombie enemy assets — base mesh + Mixamo animation clips.
//
// The base mesh (Parasite L Starkie.fbx) ships as legacy FBX 6100 which three's
// FBXLoader cannot read, so it is converted to GLB (scripts/convert-zombie.mjs /
// fbx2gltf). The animation FBX files are 7.x and load directly as skeleton-only clips
// (69 mixamorig bones) that bind to the GLB skeleton.
//

const ZOMBIE_ASSET_ROOT = "../assets/zombies";

export const ZOMBIE_MODEL_GLB_PATH = `${ZOMBIE_ASSET_ROOT}/parasite_zombie.glb`;
export const ZOMBIE_MODEL_FBX_PATH = `${ZOMBIE_ASSET_ROOT}/Parasite L Starkie.fbx`; // legacy 6100, not loadable directly

// Gaits, the scream and two falls. Everything else it does is in assets/zombies/motion.json.gz (zombie_motion.ts).
export const ZOMBIE_ANIMATION_PATHS: Record<string, string> = {
  idle:       `${ZOMBIE_ASSET_ROOT}/zombie idle.fbx`,
  walk:       `${ZOMBIE_ASSET_ROOT}/zombie walk.fbx`,
  run:        `${ZOMBIE_ASSET_ROOT}/zombie run.fbx`,
  scream:     `${ZOMBIE_ASSET_ROOT}/zombie scream.fbx`,
  crawl:      `${ZOMBIE_ASSET_ROOT}/zombie crawl.fbx`,
  runCrawl:   `${ZOMBIE_ASSET_ROOT}/running crawl.fbx`,
  dying:      `${ZOMBIE_ASSET_ROOT}/zombie dying.fbx`,
  death:      `${ZOMBIE_ASSET_ROOT}/zombie death.fbx`,
};

// Animation-only GLB beside each clip's FBX (src/scripts/convert-fbx-anims.mjs); the
// game loads these first and falls back to the FBX. Glb clips carry hips height in
// metres, FBX in centimetres, so the loader never mixes the two sources.
export const ZOMBIE_ANIMATION_GLTF_PATHS: Record<string, string> = Object.fromEntries(
  Object.entries(ZOMBIE_ANIMATION_PATHS).map(([key, path]) => [key, path.replace(/\.fbx$/i, ".glb")])
);

// Animation states that play once and clamp on the last frame (not looped).
export const ZOMBIE_ONCE_ANIMATIONS = new Set(["scream", "dying", "death"]);
