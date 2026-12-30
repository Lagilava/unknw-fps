// The clones' bodies: six construction workers, each with a build, clothes and kit of their own.
//
// The models come from src/scripts/build-site-crew.py: one skinned mesh and one material each, all on one skeleton.
// That skeleton is a Mixamo one like the player's, but its joints rest at slightly different angles, so the player's
// clips are turned to fit it here before they are used.

export const CREW = ["rigger", "groundworker", "welder", "sprayer", "foreman", "carpenter"] as const;
const PATH = "../assets/models/crew/";

export interface CrewBody { model: any; name: string; tall: number; girth: number }

/**
 * Thread, close up. The painted atlas ends at about a millimetre; this carries on from there on workers built with real
 * cloth (REAL in the build script), who say per texel what they wear in the red channel of the roughness map:
 * flannel .35, denim .6, vest .85, anything else 1. It fades out before the threads get smaller than a pixel.
 */
function wearThread(material: any) {
  material.customProgramCacheKey = () => "crew-thread";
  material.onBeforeCompile = (shader: any) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      #include <map_fragment>
      { // The creases are painted in far too dark: next to the cloth round them they read as camouflage. Bring them back to
        // the cloth's own tone, and leave the folds to the light. Clothes only: faces, gloves and kit lie elsewhere on the sheet.
        const vec3 grey = vec3(.3, .6, .1);
        float clothes = max(step(.52, vMapUv.y), step(.365, vMapUv.x) * step(vMapUv.x, .5) * step(.31, vMapUv.y));
        float around = dot(textureLod(map, vMapUv, 6.).rgb, grey), here = dot(diffuseColor.rgb, grey) + .002;
        diffuseColor.rgb *= pow(clamp(around / here, 1., 4.), .8 * clothes);
      }`).replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      {
        float worn = texture2D(roughnessMap, vRoughnessMapUv).r;
        vec2 mm = vMapUv * vec2(4850., 2430.);               // about a millimetre each
        float near = (1. - smoothstep(.25, .9, length(fwidth(mm)) * .55)) * step(worn, .95);
        if (near > .001) {
          vec2 t = mm / 1.9;
          float threads;
          if (worn < .47) threads = sin(t.x * 6.283) * sin(t.y * 6.283) * .6 + sin((t.x + t.y) * 2.1) * .4;           // brushed check
          else if (worn < .72) threads = sin((t.x + t.y) * 6.283) * .75 + sin(t.x * 12.566) * .25;                    // twill
          else threads = 1. - 2. * smoothstep(.16, .34, length(fract(t * .8) - .5));                                 // holes in the mesh
          float fuzz = fract(52.982 * fract(dot(floor(mm * 1.6), vec2(.06711, .00584)))) - .5;
          diffuseColor.rgb *= 1. + near * (threads * .13 + fuzz * .20);
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection, high = threads * .00022 * near;
          normal = normalize(abs(det) * normal - sign(det) * (clamp(dFdx(high), -.004, .004) * r1 + clamp(dFdy(high), -.004, .004) * r2));
        }
      }`);
  };
}

export function createSiteCrew(THREE: any, skeletonClone: (o: any) => any) {
  const bodies: CrewBody[] = [];
  let deck: number[] = [];
  const turned = new Map<any, any>();

  /** Fetches everyone. A worker that fails to load is simply not on shift. */
  async function load(loader: any) {
    await Promise.all(CREW.map(async name => {
      try {
        const scene = (await loader.loadAsync(new URL(`${PATH}${name}.glb`, window.location.href).href)).scene;
        let body: any = null;
        scene.traverse((o: any) => { if (o.isMesh) { body = o; o.frustumCulled = false; } });
        const { tall = 1.75, stands = 1.79, girth = 1, real = 0 } = body.userData;
        if (real) { wearThread(body.material); body.material.normalScale?.multiplyScalar(.7); } // the simulated folds, a little calmer
        scene.scale.setScalar(tall / stands);
        bodies.push({ model: scene, name, tall, girth });
      } catch (err) { console.warn(`${name} did not turn up for work.`, err); }
    }));
    bodies.sort((a, b) => CREW.indexOf(a.name as any) - CREW.indexOf(b.name as any));
  }

  /** The next worker: everyone has a turn before anyone is seen twice. */
  function next(): CrewBody | null {
    if (!bodies.length) return null;
    if (!deck.length) deck = bodies.map((_, i) => i).sort(() => Math.random() - .5);
    const body = bodies[deck.pop()!];
    return { ...body, model: skeletonClone(body.model) };
  }

  /** World rotation of every joint at rest, by name. Call on a model nothing has animated yet. */
  function rest(model: any) {
    const out = new Map<string, { q: any; parent: any; y: number }>();
    model.updateWorldMatrix(true, true);
    const base = model.getWorldQuaternion(new THREE.Quaternion()).invert();
    model.traverse((o: any) => {
      if (o.isBone) out.set(o.name, { q: o.getWorldQuaternion(new THREE.Quaternion()).premultiply(base), parent: o.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(base), y: o.position.y });
    });
    return out;
  }
  let theirs: any = null;

  /**
   * The same movement for this skeleton. Turning a joint away from rest by the same amount in the world comes down to
   * one fixed turn before and one after every key, so nothing is resampled.
   */
  function fitClip(clip: any, player: Map<string, any>) {
    let fitted = turned.get(clip);
    if (fitted) return fitted;
    theirs ||= rest(bodies[0].model);
    fitted = clip.clone();
    const before = new THREE.Quaternion(), after = new THREE.Quaternion(), q = new THREE.Quaternion();
    for (const track of fitted.tracks) {
      const dot = track.name.lastIndexOf("."), name = track.name.slice(0, dot).replace(/^.*[/:]/, ""), a = player.get(name), b = theirs.get(name);
      if (!a || !b) continue;
      if (track.name.endsWith(".quaternion")) {
        before.copy(b.parent).invert().multiply(a.parent);
        after.copy(a.q).invert().multiply(b.q);
        for (let i = 0; i < track.values.length; i += 4) q.fromArray(track.values, i).premultiply(before).multiply(after).toArray(track.values, i);
      } else if (track.name.endsWith(".position") && Math.abs(a.y) > 1e-4) {
        for (let i = 0; i < track.values.length; i++) track.values[i] *= b.y / a.y;
      }
    }
    turned.set(clip, fitted);
    return fitted;
  }
  return { load, next, rest, fitClip, bodies, get ready() { return bodies.length > 0; } };
}
