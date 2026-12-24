const MODEL_ASSET_ROOT = "../assets/models";
const PLAYER_MODEL_ASSET_ROOT = `${MODEL_ASSET_ROOT}/player`;
export const EXTERIOR_CITY_MODEL_PATH = `${MODEL_ASSET_ROOT}/petstock_and_radio_rentals_building_low_poly.glb`;

export const PLAYER_ANIMATION_BANK_PATH = `${PLAYER_MODEL_ASSET_ROOT}/animation-bank.json.gz`;

export const PLAYER_MODEL_PATH = `../assets/Pete.fbx`;
export const PLAYER_ANIMATION_PATHS = {
  idle:         `${PLAYER_MODEL_ASSET_ROOT}/Rifle Aiming Idle.fbx`,
  walk:         `${PLAYER_MODEL_ASSET_ROOT}/Walking.fbx`,
  walkBack:     `${PLAYER_MODEL_ASSET_ROOT}/walking backwards.fbx`,
  startWalk:    `${PLAYER_MODEL_ASSET_ROOT}/start walking.fbx`,
  stopWalk:     `${PLAYER_MODEL_ASSET_ROOT}/stop walking.fbx`,
  startWalkBack:`${PLAYER_MODEL_ASSET_ROOT}/start walking backwards.fbx`,
  stopWalkBack: `${PLAYER_MODEL_ASSET_ROOT}/walk backwards stop.fbx`,
  strafe:       `${PLAYER_MODEL_ASSET_ROOT}/Strafe.fbx`,
  strafeAlt:    `${PLAYER_MODEL_ASSET_ROOT}/strafe (2).fbx`,
  sprint:       `${PLAYER_MODEL_ASSET_ROOT}/Sprint Forward.fbx`,
  sprintLeft:   `${PLAYER_MODEL_ASSET_ROOT}/Sprint Left.fbx`,
  sprintRight:  `${PLAYER_MODEL_ASSET_ROOT}/Sprint Right.fbx`,
  rifleRun:     `${PLAYER_MODEL_ASSET_ROOT}/rifle run.fbx`,
  runBack:      `${PLAYER_MODEL_ASSET_ROOT}/run backwards.fbx`,
  jump:         `${PLAYER_MODEL_ASSET_ROOT}/Rifle Jump.fbx`,
  jumpForward:  `${PLAYER_MODEL_ASSET_ROOT}/jump forward.fbx`,
  jumpBack:     `${PLAYER_MODEL_ASSET_ROOT}/jump backward.fbx`,
  fallbackJump: `${PLAYER_MODEL_ASSET_ROOT}/Jump.fbx`,
  fire:         `${PLAYER_MODEL_ASSET_ROOT}/Firing Rifle.fbx`,
  reload:       `${PLAYER_MODEL_ASSET_ROOT}/Reloading.fbx`,
  death:        `${PLAYER_MODEL_ASSET_ROOT}/walking to dying.fbx`,
  // Pistol set (Mixamo, user-supplied): real one-handed locomotion so the body
  // actually HOLDS the sidearm, plus the floor-grab used by the intro cutscene.
  pistolRun:    `../assets/Pistol Animations/Pistol Run.fbx`,
  pistolStrafe: `../assets/Pistol Animations/Pistol Strafe.fbx`,
  pistolJump:   `../assets/Pistol Animations/Pistol Jump.fbx`,
  grabPistol:   `../assets/Pistol Animations/Grabbing Pistol.fbx`,
  fallenIdle:   `../assets/Pistol Animations/Fallen Idle.fbx`,
};

export const PLAYER_MODEL_GLTF_PATH = PLAYER_MODEL_PATH.replace(/\.fbx$/i, ".glb");
// Every player clip has an animation-only GLB beside its FBX (the FBX is the
// fallback): src/scripts/convert-pistol-anims.mjs for the pistol set (their FBXs
// embed a full ~52 MB character), src/scripts/convert-fbx-anims.mjs for the rest.
export const PLAYER_ANIMATION_GLTF_PATHS = Object.fromEntries(
  Object.entries(PLAYER_ANIMATION_PATHS).map(([key, path]) => [key, path.replace(/\.fbx$/i, ".glb")])
);
// The reload clip's arm motion is reworked in Blender (src/scripts/reload-authoring/): the gun hand no longer
// swings out to the right, so the support hand isn't dragged across the body. Same clip, arm channels replaced.
PLAYER_ANIMATION_GLTF_PATHS.reload = `${PLAYER_MODEL_ASSET_ROOT}/Reloading Authored.glb`;

// Only the slab's maps are downloaded; walls are generated procedurally in
// environment.js (constructionMaterial), so there is nothing else to prefetch.
export const STARTUP_TEXTURE_ASSETS = [
  "../assets/textures/floor/Concrete034_1K-JPG_Color.jpg",
  "../assets/textures/floor/Concrete034_1K-JPG_NormalGL.jpg",
];
