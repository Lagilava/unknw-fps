// Weight-normalised cross-fade layer for a THREE.AnimationMixer.
//
// Why not action.fadeIn()/fadeOut(): three's fades restart the incoming action at
// weight 0 (reset() + fadeIn ramps 0→1) while the outgoing one ramps down from
// wherever it was. Flip back to an action that is still fading out and its weight
// snaps to 0, so for a few frames the layer's total weight is < 1 — and
// PropertyMixer fills the missing weight with the skeleton's ORIGINAL binding
// (for Mixamo rigs: the T-pose). That is the arms-flare / knees-pop seen on
// rapid state changes. Here the target ramps in at 1/fade per second and every
// other action is rescaled to the remainder, so the layer always sums to exactly
// `master` (normally 1). An action still in the stack keeps its phase when it
// becomes the target again instead of restarting.
//
// Looping clips entering from nothing can adopt the normalised phase of the
// dominant looping clip (`sync`), so a strafe→run swap lands mid-stride instead
// of snapping both feet back to frame 0.

export interface BlendOptions {
  /** Seconds to reach full weight. 0 = cut. */
  fade?: number;
  /** Match the dominant looping action's normalised phase on entry. */
  sync?: boolean;
  /** Always restart the clip from frame 0 (one-shots re-triggered while still weighted). */
  restart?: boolean;
  /** Start time in seconds for a fresh entry (overrides sync). */
  startAt?: number;
}

const EPS = 1e-3;

export function createBlendLayer(THREE: any) {
  const weights = new Map<any, number>();
  let target: any = null;
  let fade = 0.15;

  function dominantLoop(exclude: any) {
    let best = null, bestW = 0;
    for (const [a, w] of weights) {
      if (a === exclude || a.loop !== THREE.LoopRepeat || w <= bestW) continue;
      best = a; bestW = w;
    }
    return best;
  }

  function play(action: any, opts: BlendOptions = {}) {
    if (!action) return false;
    fade = Math.max(0, opts.fade ?? 0.15);
    const inStack = weights.has(action);
    if (action === target && !opts.restart) return false;
    if (!inStack || opts.restart) {
      const from = opts.sync && action.loop === THREE.LoopRepeat ? dominantLoop(action) : null;
      action.reset();
      if (Number.isFinite(opts.startAt)) action.time = opts.startAt;
      else if (from) {
        const d = from.getClip().duration || 1;
        const phase = ((from.time % d) + d) % d / d;
        action.time = phase * action.getClip().duration;
      }
      action.play();
      if (!inStack) weights.set(action, 0);
    } else if (!action.isRunning()) {
      // Still weighted but finished (LoopOnce without clamp disables itself).
      action.enabled = true;
      action.paused = false;
      action.play();
    }
    target = action;
    return true;
  }

  /** Advance the blend and write effective weights. `master` scales the whole layer. */
  function update(dt: number, master = 1) {
    if (target) {
      const cur = weights.get(target) ?? 0;
      let others = 0;
      for (const [a, w] of weights) if (a !== target) others += w;
      // Nothing to blend from → take full weight immediately (never under-weight).
      const next = others <= EPS || fade <= 0 ? 1 : Math.min(1, cur + dt / fade);
      const k = others > EPS ? (1 - next) / others : 0;
      for (const [a, w] of weights) {
        if (a === target) continue;
        const nw = w * k;
        if (nw <= EPS) { weights.delete(a); a.stop(); }
        else weights.set(a, nw);
      }
      weights.set(target, next);
    }
    for (const [a, w] of weights) a.setEffectiveWeight(w * master);
  }

  function weightOf(action: any) { return weights.get(action) ?? 0; }

  function clear() {
    for (const a of weights.keys()) a.stop();
    weights.clear();
    target = null;
  }

  function describe() {
    const rows = [];
    for (const [a, w] of weights) {
      rows.push({ clip: a.getClip().name, w: +w.toFixed(3), t: +a.time.toFixed(2), ts: +a.timeScale.toFixed(2), target: a === target });
    }
    return rows;
  }

  return {
    play, update, weightOf, clear, describe,
    get target() { return target; },
    entries: () => weights.entries(),
  };
}

export type BlendLayer = ReturnType<typeof createBlendLayer>;

// Gait measurements of a looping in-place locomotion clip on a specific rig, in
// the space of `root` (sampled on a scratch mixer; the caller restores bones).
//  - nativeSpeed: in an in-place clip the planted foot slides backwards at exactly
//    the speed the body would travel, so the mean velocity of a foot while it sits
//    at the bottom of its arc IS the clip's ground speed at this rig's scale.
//    timeScale = realSpeed / nativeSpeed pins planted feet to the ground.
//  - contactPhase: loop phase (0..1) at which the left foot is lowest (planted).
//  - minFootY: lowest foot height over the loop, root space (grounding check).
export function measureGait(THREE: any, scratch: any, clip: any, root: any, leftFoot: any, rightFoot: any, samples = 48) {
  const a = scratch.clipAction(clip);
  a.play();
  const step = clip.duration / samples;
  const feet: any[][] = [[], []];
  for (let i = 0; i < samples; i++) {
    a.time = i * step;
    scratch.update(0);
    root.updateMatrixWorld(true);
    feet[0].push(root.worldToLocal(leftFoot.getWorldPosition(new THREE.Vector3())));
    feet[1].push(root.worldToLocal(rightFoot.getWorldPosition(new THREE.Vector3())));
  }
  a.stop();
  scratch.uncacheAction(clip);
  let contact = 0;
  for (let i = 1; i < samples; i++) if (feet[0][i].y < feet[0][contact].y) contact = i;
  const BAND = 0.025;
  let vx = 0, vz = 0, count = 0, minFootY = Infinity;
  for (const foot of feet) {
    const minY = Math.min(...foot.map(p => p.y));
    minFootY = Math.min(minFootY, minY);
    for (let i = 0; i < samples; i++) {
      const p = foot[i], q = foot[(i + 1) % samples];
      if (p.y > minY + BAND || q.y > minY + BAND) continue;
      vx += (q.x - p.x) / step; vz += (q.z - p.z) / step; count++;
    }
  }
  const nativeSpeed = count ? Math.hypot(vx / count, vz / count) : 0;
  return {
    nativeSpeed,
    contactPhase: contact / samples,
    minFootY,
    // Travel direction in root space (-z = forward), for diagnostics.
    nativeDir: nativeSpeed > 0 ? [-(vx / count) / nativeSpeed, -(vz / count) / nativeSpeed] : null,
  };
}
