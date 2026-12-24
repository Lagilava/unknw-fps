// Fits the raw Mixamo zombie clips to the zombie's own skeleton. Shared by the game and anim_lab.html.
import { groundClip, measureFootRest } from "./anim_grounding";
import { inPlaceClip } from "./anim_inplace";

/** `model` is the loaded source scene, still in its bind pose. */
export function prepareZombieClips(THREE: any, model: any, raw: Record<string, any>) {
  const clips: Record<string, any> = {}, ground: Record<string, number> = {};
  // Mixamo hips travel in centimetres while the skeleton is in metres, so played as they are the
  // body lands 100 units up. The in-place clip drops that and keeps, at most, the pelvis height.
  // Crawls start below standing height: measure them against the idle, not their own first frame.
  const standing = raw.idle?.tracks.find(t => /Hips\.position$/.test(t.name))?.values[1];
  for (const [key, clip] of Object.entries(raw)) {
    const crawl = key === "crawl" || key === "runCrawl";
    clips[key] = inPlaceClip(THREE, clip, model, {
      preserveHipsHeight: key === "death" || key === "dying" || (crawl && !!standing),
      sourceHipsHeight: crawl ? standing : undefined,
    });
  }
  const bone = (name: string) => model.getObjectByName(`mixamorig${name}`);
  const hips = bone("Hips"), leftFoot = bone("LeftFoot"), rightFoot = bone("RightFoot");
  if (hips && leftFoot && rightFoot) {
    const frame = model.parent || model;
    const rig = { model, frame, hips, leftFoot, rightFoot, footRestY: measureFootRest(THREE, frame, leftFoot, rightFoot) };
    // Standing clips lost their pelvis height with the strip: ground them on the real rig.
    for (const key of ["idle", "walk", "run", "scream"]) {
      if (!clips[key]) continue;
      clips[key] = groundClip(THREE, clips[key], raw[key], rig, "loop");
      ground[key] = +(clips[key].userData?.groundCorrection ?? 0).toFixed(3);
    }
  }
  return { clips, ground };
}
