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

/**
 * The model came with one shine for the whole body, half metal, so dead skin looked like polished plastic. What each spot is made
 * of is read off its own colour: raw flesh stays wet, skin is dull with a little grease, the shorts are plain cloth.
 */
export function deadSkin(material: any) {
  material.metalness = 0;
  material.roughness = .72;
  material.customProgramCacheKey = () => "dead-skin2";
  material.onBeforeCompile = (shader: any) => {
    const lite = !!(window as any).__rbLite;
    shader.fragmentShader = "float rbFlesh = 0.;\n" + (lite ? shader.fragmentShader : (window as any).RoomBreachEnvironment.skinGLSL.put(shader.fragmentShader)).replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      {
        float light = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) + .003;
        float raw = smoothstep(.45, .8, (diffuseColor.r - diffuseColor.g) / light) * smoothstep(.01, .05, light); // blood and flesh
        float cloth = smoothstep(.12, .35, (diffuseColor.b - diffuseColor.r) / light);                            // the denim
        // Without the false metal the scan is a healthy pink: take blood out of the skin, keep it in the wounds.
        diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))) * vec3(1.04, 1., .9), diffuseColor.rgb, .62) * .56, diffuseColor.rgb * .8, max(raw, cloth));
        roughnessFactor = mix(mix(roughnessFactor + .10 * smoothstep(.25, .02, light), .30, raw), .95, cloth);
        ${lite ? "" : `// Sweat, slime and seeping: whole patches of the skin are wet, more of it round the wounds, and it breaks up along the pores.
        rbFlesh = 1. - cloth;
        vec2 sk = vMapUv * 2000.; float seep = skNoise(sk * .011) * .65 + skNoise(sk * .042 + 3.) * .35, wet = smoothstep(.50, .66, seep + raw * .12) * rbFlesh;
        roughnessFactor = mix(roughnessFactor, .30 + .16 * skNoise(sk * .5), wet * .85); diffuseColor.rgb *= 1. - .22 * wet;`}
      }`).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      ${lite ? "" : "normal = skPores(normal, vMapUv * 2000., faceDirection, 2.4 * rbFlesh);"}`);
  };
}
