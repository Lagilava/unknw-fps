// The arm that works the device on the player's back (the ability on G). The support hand leaves
// the gun, goes up past the ear and over its own shoulder, comes down flat on the lever, then
// throws the wave away from the body and takes the gun again.
//
// Each frame starts from the pose the gun hold just made. The first and last keys ARE that pose, so
// the hand leaves the gun and comes back to it whatever the legs and the gun are doing.
// Body space: x right, y up, -z the way the player faces.

/** Seconds from the button until the hand lands on the lever, which is when time slows. */
export const GESTURE_STRIKE = .3;
export const GESTURE_SECONDS = 1.25;

type V = [number, number, number];
type Key = {
  t: number;
  /** The wrist. `lever` = measured from the lever, `grip` = where the gun hold has it. */
  at: V | "grip"; lever?: boolean;
  /** Where the elbow points, seen from the shoulder. */
  elbow?: V;
  /** Which way the fingers and the palm face. */
  fingers?: V; palm?: V;
  /** 0 a relaxed curl, 1 flat. */
  flat?: number;
  /** How far the shoulder is lifted, radians. */
  lift?: number;
  /** The hand stops here instead of passing through. */
  stop?: boolean;
};
const S = GESTURE_STRIKE;
export const GESTURE_KEYS: Key[] = [
  { t: 0, at: "grip", stop: true },
  { t: S * .42, at: [-.36, 1.44, -.26], elbow: [-.55, -.75, -.35], fingers: [.1, .95, -.2], palm: [.35, .1, .9], flat: .5, lift: .12 },
  { t: S * .76, at: [-.22, 1.66, -.02], elbow: [-.45, .35, -.85], fingers: [.15, .6, .8], palm: [.2, -.75, .6], flat: .9, lift: .34 },
  { t: S, at: [-.075, .075, -.05], lever: true, elbow: [-.4, .75, -.6], fingers: [.4, -.35, .85], palm: [.1, -.95, -.35], flat: 1, lift: .42, stop: true },
  { t: S + .1, at: [-.075, .06, -.05], lever: true, elbow: [-.4, .75, -.6], fingers: [.4, -.4, .8], palm: [.1, -.9, -.4], flat: 1, lift: .4, stop: true },
  { t: S + .25, at: [-.36, 1.58, -.12], elbow: [-.75, .1, -.5], fingers: [-.3, .85, -.2], palm: [-.2, -.2, -.95], flat: .9, lift: .24 },
  { t: S + .39, at: [-.58, 1.22, -.24], elbow: [-.7, -.45, .5], fingers: [-.75, .1, -.65], palm: [-.35, -.9, .1], flat: 1, lift: .05 },
  { t: S + .56, at: [-.42, 1.14, -.40], elbow: [-.7, -.5, .5], fingers: [-.55, -.1, -.85], palm: [-.1, -1, .1], flat: .9 },
  { t: GESTURE_SECONDS, at: "grip", stop: true },
];

type Rotate = (bone: any, worldDelta: any) => void;
export type GestureRig = { root: any; upper: any; fore: any; hand: any; lever: any };

export function createTimeGesture(THREE: typeof import("three"), rotate: Rotate) {
  const vec = () => new THREE.Vector3(), quat = () => new THREE.Quaternion();
  type Sample = { at: any; elbow: any; turn: any; flat: number; lift: number };
  const samples: Sample[] = GESTURE_KEYS.map(() => ({ at: vec(), elbow: vec(), turn: quat(), flat: 0, lift: 0 }));
  const now: Sample = { at: vec(), elbow: vec(), turn: quat(), flat: 0, lift: 0 };
  const body = quat(), bodyInv = quat(), q = quat(), q2 = quat(), base = quat(), frameInv = quat(), m = new THREE.Matrix4();
  const shoulder = vec(), elbow = vec(), wrist = vec(), target = vec(), along = vec(), pole = vec(), hinge = vec(), hinge2 = vec(), a = vec(), b = vec(), c = vec(), tangent = vec(), tangent2 = vec();

  /** The hand as a frame: fingers, thumb side, out of the palm. */
  const frame = (fingers: any, palm: any, out: any) => {
    a.copy(fingers).normalize();
    c.copy(palm).addScaledVector(a, -palm.dot(a)).normalize();
    b.crossVectors(c, a);
    return out.setFromRotationMatrix(m.makeBasis(a, b, c));
  };
  const digits = new WeakMap<any, any>();
  const fingersOf = (hand: any) => {
    let found = digits.get(hand);
    if (!found) {
      found = {};
      hand.traverse((bone: any) => { const n = bone.name.match(/(Index|Middle|Ring|Pinky|Thumb)([1-4])$/); if (n) found[n[1] + n[2]] = bone; });
      digits.set(hand, found);
    }
    return found;
  };
  /** The hand's frame as it is posed now, in the world. For a left hand the palm is index x fingers. */
  const measure = (hand: any, out: any) => {
    const f = fingersOf(hand);
    if (!f.Index1 || !f.Pinky1 || !f.Middle1) return null;
    f.Middle1.getWorldPosition(target).sub(hand.getWorldPosition(wrist)).normalize();
    f.Index1.getWorldPosition(tangent).sub(f.Pinky1.getWorldPosition(tangent2));
    hinge.crossVectors(target, tangent).normalize();
    return frame(target, hinge, out);
  };
  const signedAngle = (from: any, to: any, axis: any) => {
    a.copy(from).addScaledVector(axis, -from.dot(axis)); b.copy(to).addScaledVector(axis, -to.dot(axis));
    return a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8 ? 0 : Math.atan2(c.crossVectors(a, b).dot(axis), a.dot(b));
  };

  /** Between two keys: a curve through the points that keeps its speed, or stops where a key says so. */
  function sample(t: number) {
    let i = 0;
    while (i < GESTURE_KEYS.length - 2 && t >= GESTURE_KEYS[i + 1].t) i++;
    const k0 = GESTURE_KEYS[i], k1 = GESTURE_KEYS[i + 1], s0 = samples[i], s1 = samples[i + 1];
    const span = k1.t - k0.t, u = THREE.MathUtils.clamp((t - k0.t) / span, 0, 1), u2 = u * u, u3 = u2 * u;
    const slope = (j: number, out: any) => GESTURE_KEYS[j].stop ? out.set(0, 0, 0)
      : out.subVectors(samples[j + 1].at, samples[j - 1].at).multiplyScalar(span / (GESTURE_KEYS[j + 1].t - GESTURE_KEYS[j - 1].t));
    slope(i, tangent); slope(i + 1, tangent2);
    now.at.copy(s0.at).multiplyScalar(2 * u3 - 3 * u2 + 1).addScaledVector(tangent, u3 - 2 * u2 + u)
      .addScaledVector(s1.at, 3 * u2 - 2 * u3).addScaledVector(tangent2, u3 - u2);
    const e = u * u * (3 - 2 * u);
    now.elbow.lerpVectors(s0.elbow, s1.elbow, e).normalize();
    now.turn.slerpQuaternions(s0.turn, s1.turn, e);
    now.flat = s0.flat + (s1.flat - s0.flat) * e;
    now.lift = s0.lift + (s1.lift - s0.lift) * e;
  }

  /** Poses the arm at `t`. `weight` below 1 gives the hand back to whatever else needs it. */
  function pose(t: number, weight: number, rig: GestureRig) {
    const { root, upper, fore, hand, lever } = rig;
    if (weight <= .001 || t <= 0 || t >= GESTURE_SECONDS) return;
    root.updateMatrixWorld(true);
    if (!measure(hand, base)) return;
    root.getWorldQuaternion(body); bodyInv.copy(body).invert();
    upper.getWorldPosition(shoulder); fore.getWorldPosition(elbow); hand.getWorldPosition(wrist);
    const upperLength = shoulder.distanceTo(elbow), foreLength = elbow.distanceTo(wrist);

    GESTURE_KEYS.forEach((key, i) => {
      const s = samples[i];
      s.flat = key.flat ?? 0; s.lift = key.lift ?? 0;
      if (key.at === "grip") {
        root.worldToLocal(s.at.copy(wrist));
        along.subVectors(wrist, shoulder).normalize();
        s.elbow.subVectors(elbow, shoulder);
        s.elbow.addScaledVector(along, -s.elbow.dot(along)).normalize().applyQuaternion(bodyInv);
        s.turn.copy(bodyInv).multiply(base);
        return;
      }
      s.at.fromArray(key.at);
      if (key.lever) s.at.add(root.worldToLocal(lever.getWorldPosition(target)));
      s.elbow.fromArray(key.elbow!).normalize();
      frame(target.fromArray(key.fingers!), hinge.fromArray(key.palm!), s.turn);
    });
    sample(t);
    if (weight < 1) {
      const rest = samples[0];
      now.at.lerpVectors(rest.at, now.at, weight);
      now.elbow.lerpVectors(rest.elbow, now.elbow, weight).normalize();
      now.turn.slerpQuaternions(rest.turn, now.turn, weight);
      now.flat *= weight; now.lift *= weight;
    }

    // The shoulder goes up with the arm, or the reach folds the collar.
    if (now.lift > .001) {
      rotate(upper.parent, q.setFromAxisAngle(a.set(0, 0, 1).applyQuaternion(body), -now.lift));
      upper.parent.updateMatrixWorld(true);
      upper.getWorldPosition(shoulder); fore.getWorldPosition(elbow); hand.getWorldPosition(wrist);
    }

    // Two bones, with the elbow placed outright.
    root.localToWorld(target.copy(now.at));
    along.subVectors(target, shoulder);
    const reach = THREE.MathUtils.clamp(along.length(), Math.abs(upperLength - foreLength) + .02, (upperLength + foreLength) * .985);
    along.normalize();
    target.copy(shoulder).addScaledVector(along, reach);
    pole.copy(now.elbow).applyQuaternion(body).addScaledVector(along, -pole.dot(along)).normalize();
    const down = (upperLength ** 2 - foreLength ** 2 + reach ** 2) / (2 * reach);
    const bent = c.copy(shoulder).addScaledVector(along, down).addScaledVector(pole, Math.sqrt(Math.max(0, upperLength ** 2 - down ** 2)));
    tangent.subVectors(bent, shoulder).normalize();      // new upper arm
    tangent2.subVectors(target, bent).normalize();       // new forearm
    a.subVectors(elbow, shoulder).normalize();
    b.subVectors(wrist, elbow).normalize();
    hinge.crossVectors(a, b);
    q.setFromUnitVectors(a, tangent);
    // Roll the upper arm so the elbow still bends the way an elbow bends.
    hinge.applyQuaternion(q); hinge2.crossVectors(tangent, tangent2);
    if (hinge.lengthSq() > 1e-4 && hinge2.lengthSq() > 1e-4) q.premultiply(q2.setFromAxisAngle(tangent, signedAngle(hinge, hinge2, tangent)));
    rotate(upper, q);
    upper.updateMatrixWorld(true);
    fore.getWorldPosition(elbow); hand.getWorldPosition(wrist);
    rotate(fore, q.setFromUnitVectors(a.subVectors(wrist, elbow).normalize(), b.subVectors(target, elbow).normalize()));
    fore.updateMatrixWorld(true);

    // The hand. Half of its turn about the forearm belongs to the forearm, as it does in an arm.
    if (!measure(hand, frameInv)) return;
    const want = base.copy(body).multiply(now.turn);
    q.copy(want).multiply(q2.copy(frameInv).invert());
    fore.getWorldPosition(elbow); hand.getWorldPosition(wrist);
    along.subVectors(wrist, elbow).normalize();
    let twist = 2 * Math.atan2(q.x * along.x + q.y * along.y + q.z * along.z, q.w);
    if (twist > Math.PI) twist -= 2 * Math.PI; else if (twist < -Math.PI) twist += 2 * Math.PI;
    rotate(fore, q2.setFromAxisAngle(along, twist * .5));
    fore.updateMatrixWorld(true);
    measure(hand, frameInv);
    rotate(hand, q.copy(want).multiply(frameInv.invert()));
    hand.updateMatrixWorld(true);

    // Open the hand: it slaps the lever flat, it does not hold a grip that is not there.
    if (now.flat > .01) {
      const f = fingersOf(hand);
      const ahead = tangent.set(1, 0, 0).applyQuaternion(want), side = tangent2.set(0, 1, 0).applyQuaternion(want), palm = hinge.set(0, 0, 1).applyQuaternion(want);
      for (const [name, spread] of [["Index", .1], ["Middle", 0], ["Ring", -.08], ["Pinky", -.17], ["Thumb", .75]] as const) for (let j = 1; j <= 3; j++) {
        const joint = f[name + j], next = f[name + (j + 1)];
        if (!joint || !next) continue;
        const curl = (name === "Thumb" ? .2 : .1 + .1 * j) + (1 - now.flat) * .35 * j;
        a.copy(ahead).multiplyScalar(Math.cos(curl)).addScaledVector(palm, Math.sin(curl)).addScaledVector(side, spread).normalize();
        b.subVectors(next.getWorldPosition(b), joint.getWorldPosition(c)).normalize();
        q.setFromUnitVectors(b, a);
        rotate(joint, q2.identity().slerp(q, Math.min(1, now.flat * 1.4)));
        joint.updateMatrixWorld(true);
      }
    }
  }
  return { pose };
}
