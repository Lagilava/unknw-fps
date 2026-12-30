// UNKNW — world landmark manifest (asset-pipeline drop-in point).
//
// HOW TO ADD A LANDMARK:
//   1. Put a CC0/licensed .glb (or .gltf) into  assets/landmarks/
//   2. Add an entry to the LANDMARKS array below.
//   3. Reload — it loads at boot, is placed in the world, picks up the scene's
//      image-based lighting (scene.environment) automatically, and can register a
//      collider so it blocks the player + enemies.
//
// COORDINATE REFERENCE (world units, y=0 is ground):
//   Interior building : x -68..68,  z -40..120  (collision is the MAP grid)
//   Exterior day zone : x -72..72,  z 120..230  (player exits south through 3 doors)
//   Colliders registered here apply to the EXTERIOR zone only.
//
// ENTRY FIELDS:
//   url        (required) e.g. "../assets/landmarks/statue.glb"
//   x, z       (required) world position (z into the exterior zone for big props)
//   y          (optional) vertical offset; default 0
//   scale      (optional) number for uniform, or [sx,sy,sz]; default 1
//   rotationY  (optional) yaw in radians; default 0
//   collider   (optional) { w, d } full-size AABB footprint (exterior) that blocks movement
//   dress      (optional) (THREE, root) => void, run once on the loaded model before its parts are merged
//   castShadow (optional) default false (this build runs shadows off for performance)
//
// Keep model poly/texture budgets modest — the renderer is draw-call bound, so a few
// well-made hero landmarks beat many small props.

// The city around the arena is generated: modules/skyline.ts.
const B = "../assets/world/";

/** The guardian is cast bronze that has stood outside for a century: brown metal, verdigris where rain lies and runs, black in
 *  the recesses, rubbed bright on the edges. The trim is brass gone dull. The parts that glow (Pilot) keep their own material. */
export function weatherBronze(THREE: any, root: any) {
  const environment = (window as any).RoomBreachEnvironment, arena = environment.atmoGLSL;
  root.traverse((o: any) => {
    const m = o.material, brass = /^Alloy/.test(m?.name);
    if (!o.isMesh || m.userData.bronze || !(brass || /^Enamel/.test(m.name))) return;
    m.userData.bronze = true;
    m.metalness = brass ? .8 : .62; m.roughness = brass ? .46 : .54;
    m.customProgramCacheKey = () => "guardian-bronze";
    m.onBeforeCompile = (shader: any) => {
      arena.use(shader); arena.useNoise(THREE, shader); environment.useWearSheet(THREE, shader);
      shader.vertexShader = "varying vec3 vCast, vCastN;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vCast = (modelMatrix * vec4(transformed, 1.)).xyz; vCastN = normalize(mat3(modelMatrix) * objectNormal);`);
      shader.fragmentShader = `varying vec3 vCast, vCastN; uniform sampler2D propSheet; ${arena.noise}\n` + shader.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec3 castN = normalize(vCastN), castA = abs(castN), was = vColor.rgb;
          vec2 castUv = castA.y > max(castA.x, castA.z) ? vCast.xz : castA.x > castA.z ? vCast.zy : vCast.xy;
          vec3 castFine = texture2D(propSheet, castUv * .55).rgb, castWide = texture2D(propSheet, castUv.yx * .21 + .37).rgb;
          float castFlow = texture2D(propSheet, vec2(castUv.x * .75, castUv.y * .045) + .13).g;   // rain runs, metres long
          // Rounded corners catch hands and weather; the edge between two flat faces is one pixel of the same.
          float castBend = length(fwidth(castN)) / max(length(fwidth(vCast)), 1e-5);
          float castEdge = smoothstep(4., 22., castBend) * smoothstep(.25, .6, castFine.g * .6 + castWide.g * .5);
          // What each part was painted says what it is: orange for trim, near black for recesses, green for the robe.
          float trim = smoothstep(.02, .10, was.r - was.b), deep = (1. - trim) * (1. - smoothstep(.015, .06, max(was.g, was.r)));
          float up = smoothstep(.15, .9, castN.y), under = smoothstep(.1, .8, -castN.y);
          float lies = castWide.g * .46 + castFlow * .30 * (1. - castA.y) + castFine.g * .20 + up * .16 - under * .22 - castEdge * .34 + .16;
          lies -= trim * .19 + deep * .10;
          float green = smoothstep(.30, .72, lies);
          vec3 metal = mix(vec3(.105, .078, .054), vec3(.072, .056, .042), castFine.g);
          metal = mix(metal, mix(vec3(.225, .168, .092), vec3(.135, .102, .062), castWide.g), trim);
          metal *= mix(1., .42, deep);
          vec3 verdigris = mix(vec3(.098, .182, .165), vec3(.195, .300, .272), smoothstep(.2, .9, castFine.g * .4 + castWide.g * .6));
          diffuseColor.rgb = mix(metal, verdigris * mix(1., .55, deep), green * .86);
          // Black crust under the ledges and beside the runs.
          float crust = clamp(under * .55 + smoothstep(.55, .85, 1. - castFlow) * .45 * (1. - castA.y) * (1. - castEdge), 0., .8);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.030, .029, .026), crust * .5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.31, .225, .120), castEdge * mix(.62, .5, trim));
        `)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + green * .34 + crust * .2 - castEdge * .14 + (castFine.r - .5) * .35, .22, 1.);`)
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
          metalnessFactor *= 1. - max(green * .92, crust * .7);`);
    };
    m.needsUpdate = true;
  });
}

export const LANDMARKS = [
  // ── Hero landmark: statue centrepiece in the reachable exterior plaza ──
  { url: B + "quay-guardian.glb", x: 0, z: 175, scale: 6, rotationY: Math.PI, collider: { w: 4, d: 4 }, dress: weatherBronze },
];
