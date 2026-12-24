// The clones' bodies: six construction workers, each with a build, clothes and kit of their own.
//
// The models come from src/scripts/build-site-crew.py: one skinned mesh and one material each, all on one skeleton.
// That skeleton is a Mixamo one like the player's, but its joints rest at slightly different angles, so the player's
// clips are turned to fit it here before they are used.

export const CREW = ["rigger", "groundworker", "welder", "sprayer", "foreman", "carpenter"] as const;
const PATH = "../assets/models/crew/";

export interface CrewBody { model: any; name: string; tall: number; girth: number }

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
        const { tall = 1.75, stands = 1.79, girth = 1 } = body.userData;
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
