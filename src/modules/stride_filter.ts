import { AnimationClip, Quaternion } from "three";

/** Condition Mixamo leg loops once, before grounding and upper-body splitting.
 * Sample in seconds since redundant keys were stripped from the animation bank.
 * The symmetric filter preserves stride timing and joins the two endpoint poses. */
export function prepareStride(key: string, clip: AnimationClip) {
  if (key !== "rifleRun" && key !== "strafe") return clip;
  const period = clip.duration;
  if (period < .2) return clip;
  const radius = key === "strafe" ? .038 : .029;
  for (const track of clip.tracks) {
    if (!/(Left|Right)(UpLeg|Leg|Foot|ToeBase)\.quaternion$/i.test(track.name)) continue;
    const curve = track.createInterpolant();
    const filtered = track.values.slice();
    const sample = (t: number) => new Quaternion().fromArray(curve.evaluate((t + period) % period)).normalize();
    track.times.forEach((time, i) => {
      const t = i === track.times.length - 1 ? 0 : time;
      const mid = t === 0
        ? new Quaternion().fromArray(track.values).slerp(new Quaternion().fromArray(track.values, track.values.length - 4), .5)
        : sample(t);
      const adjacent = sample(t - radius).slerp(sample(t + radius), .5);
      mid.slerp(adjacent, .52).normalize().toArray(filtered, i * 4);
    });
    track.values.set(filtered);
  }
  return clip;
}
