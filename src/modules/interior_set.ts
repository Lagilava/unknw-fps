import { createGLTFLoader } from "./three_loaders";

const SET_URL = "../assets/world/interior-set.glb";
const SKY_URL = "../assets/world/interior-sky.png";

/** Load the building-site set and hand it to environment.js. A missing file falls
 *  back to the plain cover boxes there, so the arena is never left without cover. */
export async function loadInteriorSet(THREE: any, scene: any, renderer: any, wallMeshes: any[], GLTFLoader: any) {
  const env = (window as any).RoomBreachEnvironment;
  const [gltf, sky, crane] = await Promise.all([
    createGLTFLoader(THREE, GLTFLoader).loadAsync(SET_URL).catch((e: unknown) => { console.warn("[interior] set failed to load:", e); return null; }),
    new THREE.TextureLoader().loadAsync(SKY_URL).catch(() => null),
    createGLTFLoader(THREE, GLTFLoader).loadAsync("../assets/world/crane-access.glb")
      .catch((error: unknown) => { console.warn("[interior] crane detail unavailable", error); return null; }),
  ]);
  const set = env.installInteriorSet(THREE, scene, renderer, wallMeshes, gltf, gltf ? sky : null);
  crane?.scene.traverse(part => { if ((part as any).isMesh) part.castShadow = part.receiveShadow = true; });
  if (set && crane) set.add(crane.scene);
  return set;
}
