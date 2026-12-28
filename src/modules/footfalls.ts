// When the feet come down. The step sounds are played from the legs you see, not from the distance walked: the legs have
// their own stride per clip and a top speed, so a distance counter ran ahead of them, most of all with the speed perk.
// `measureFootfalls` finds the two landings in a clip once, at load; `createFootfalls` watches the clip play past them.

/** Where in a looping clip each foot lands, 0 to 1, played forwards and played in reverse. */
export type Footfalls = { left: number; right: number; leftBack: number; rightBack: number };

/** How far off the ground a foot is still coming down, in metres above its lowest point in the clip. */
const DOWN = .04;
const wrap = (v: number) => ((v % 1) + 1) % 1;

/** The landing of one foot: it has reached as far ahead as it goes, and then it is down.
 *  `reach` is how far ahead of the body the foot is and `height` how far off the ground, for each sample of the loop. */
export function findLanding(reach: number[], height: number[], back = false) {
  const n = reach.length, step = back ? -1 : 1, low = Math.min(...height) + DOWN;
  let i = 0;
  for (let k = 1; k < n; k++) if ((reach[k] - reach[i]) * step > 0) i = k;
  for (let k = 0; k < n && height[i] > low; k++) i = (i + step + n) % n;
  return i / n;
}

type FootPoint = { bone: any; at: any };

/** The heel and the ball of a foot, as points on its bones. Call it while the body stands in its rest pose, feet flat. A heel
 *  comes down first with the toes still up, so the joints alone put a landing too late. */
export function footPoints(THREE: any, root: any, ankle: any, toe?: any): FootPoint[] {
  root.updateMatrixWorld(true);
  const place = (bone: any) => root.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  const a = place(ankle), t = toe ? place(toe) : null;
  const point = (bone: any, x: number, z: number) => ({ bone, at: bone.worldToLocal(root.localToWorld(new THREE.Vector3(x, 0, z))) });
  if (!t) return [point(ankle, a.x, a.z)];
  return [point(ankle, a.x - (t.x - a.x) * .4, a.z - (t.z - a.z) * .4), point(toe, t.x, t.z)];
}

/** Plays `clip` through on a scratch mixer. `feet` is the points of the left foot and of the right one, `dir` the way the
 *  clip travels in the space of `root`. The caller restores the bones. */
export function measureFootfalls(THREE: any, scratch: any, clip: any, root: any, feet: FootPoint[][], dir: number[], samples = 48): Footfalls {
  const action = scratch.clipAction(clip), p = new THREE.Vector3();
  const reach: number[][] = [[], []], height: number[][] = [[], []];
  action.play();
  for (let i = 0; i < samples; i++) {
    action.time = i / samples * clip.duration;
    scratch.update(0);
    root.updateMatrixWorld(true);
    feet.forEach((foot, side) => {
      let low = Infinity, ahead = 0;
      for (const { bone, at } of foot) {
        root.worldToLocal(bone.localToWorld(p.copy(at)));
        low = Math.min(low, p.y); ahead += (p.x * dir[0] + p.z * dir[1]) / foot.length;
      }
      height[side].push(low); reach[side].push(ahead);
    });
  }
  action.stop();
  scratch.uncacheAction(clip);
  const land = (side: number, back: boolean) => findLanding(reach[side], height[side], back);
  return { left: land(0, false), right: land(1, false), leftBack: land(0, true), rightBack: land(1, true) };
}

/** Says which foot has just landed. Clips are compared by where they are between two landings, so a change of clip in the
 *  middle of a stride neither loses a step nor plays one twice. */
export function createFootfalls() {
  let last = NaN, since = 1, foot = "", clip: Footfalls | null = null, reversed = false;

  /** 0 when the left foot lands, .5 when the right one does. */
  function stride(phase: number, f: Footfalls, back: boolean) {
    const way = back ? -1 : 1, left = back ? f.leftBack : f.left, right = back ? f.rightBack : f.right;
    const half = Math.min(.8, Math.max(.2, wrap((right - left) * way))), x = wrap((phase - left) * way);
    return x < half ? .5 * x / half : .5 + .5 * (x - half) / (1 - half);
  }

  return {
    /** Standing, in the air, or in a roll: the next stride starts afresh. */
    reset() { last = NaN; since = 1; foot = ""; },
    /** `phase` is how far through its loop the leading clip is, `back` whether it runs in reverse. */
    update(phase: number, f: Footfalls, back = false): "left" | "right" | null {
      const now = stride(phase, f, back), from = last, same = f === clip && back === reversed;
      last = now; clip = f; reversed = back;
      if (!Number.isFinite(from)) return null;
      const moved = wrap(now - from), round = now < from;
      if (moved > .5) { since = Math.max(0, since + moved - 1); return null; } // another clip, a little earlier in its stride
      if (same) since += moved; // a jump to another clip is not a stride taken
      const landed = from < .5 && (now >= .5 || round) ? "right" : round ? "left" : null;
      if (!landed) return null;
      const early = since < (landed === foot ? .7 : .3);
      foot = landed;
      if (early) return null;
      since = !same ? 0 : Math.max(0, from + moved - (landed === "right" ? .5 : 1));
      return landed;
    },
  };
}
