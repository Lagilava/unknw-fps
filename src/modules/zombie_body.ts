// The zombie's own body on top of its motion-capture clips: weight, aim, blows and pain.
//
// Clips give the gait. Everything that depends on the moment (where you are, which way the bullet went, when the
// blow lands) is solved here, after the mixer, in this order: remember where the feet are, move the hips, bend the
// spine and head, put the feet back with the leg joints, then reach with the arms. Because the feet are put back,
// the hips can drop, lunge or be knocked sideways and the legs take the load instead of sliding.
//
// Space: x to its right, y up, z the way it faces, in metres. Turns are about those axes too: +x bows forward,
// +y turns to its left, +z tips it to its left.

type V3 = [number, number, number];
/** Hand path over one blow: cocked, half way, contact, follow-through. `reach` stands for the target. */
interface Blow { right: V3[]; left: V3[]; twist: number; dip: number; lunge: number; bite?: boolean; seconds: number }

const REACH = 99;                                        // replaced by the distance to the target
const mirror = (b: Blow): Blow => ({ ...b, twist: -b.twist, right: b.left.map(p => [-p[0], p[1], p[2]] as V3), left: b.right.map(p => [-p[0], p[1], p[2]] as V3) });
const hook: Blow = {
  right: [[.62, 1.72, -.16], [.66, 1.55, .4], [.02, 1.36, REACH], [-.5, .98, .3]],
  left: [[-.26, 1.2, .5], [-.36, 1.18, .36], [-.42, 1.08, .12], [-.44, .98, -.1]],
  twist: .75, dip: .1, lunge: .2, seconds: .62,
};
const rake: Blow = {
  right: [[.34, 1.9, -.12], [.32, 1.94, .42], [.12, 1.34, REACH], [.06, .7, .34]],
  left: [[-.34, 1.32, .3], [-.36, 1.28, .32], [-.4, 1.12, .2], [-.42, .98, .02]],
  twist: .45, dip: .17, lunge: .22, seconds: .62,
};
const slam: Blow = {
  right: [[.3, 1.94, -.1], [.26, 1.96, .4], [.15, 1.3, REACH], [.2, .62, .36]],
  left: [[-.3, 1.94, -.1], [-.26, 1.96, .4], [-.15, 1.3, REACH], [-.2, .62, .36]],
  twist: .06, dip: .24, lunge: .24, seconds: .68,
};
const grab: Blow = {
  right: [[.52, 1.3, .12], [.46, 1.42, .44], [.2, 1.46, REACH], [.2, 1.4, .4]],
  left: [[-.52, 1.3, .12], [-.46, 1.42, .44], [-.2, 1.46, REACH], [-.2, 1.4, .4]],
  twist: 0, dip: .07, lunge: .3, bite: true, seconds: .7,
};
const BLOWS: Blow[] = [hook, mirror(hook), rake, mirror(rake), slam, grab];
/** Names for the lab and the review hook. */
export const BLOW_NAMES = ["hook", "hookLeft", "rake", "rakeLeft", "slam", "grab"];
/** Seconds from the start of a blow to contact: the game's melee wind-up. */
export const CONTACT = .14;

export interface BodyInput {
  /** Metres to the target and which way it is, in the body's frame. */
  distance: number; bearing: number; targetHeight: number;
  hunting: boolean; speed: number; accel: number; turn: number;
  /** Seconds until it can hit again. */
  cooldown: number;
  /** 0..1, how much the gait is a run, and its phase in radians. */
  stride: number;
  crawling: boolean; busy: boolean;
}

export function createZombieBody(THREE: any, root: any, model: any) {
  const bone = (n: string) => model.getObjectByName(`mixamorig${n}`) || null;
  const hips = bone("Hips"), spine = [bone("Spine"), bone("Spine1"), bone("Spine2")].filter(Boolean), neck = bone("Neck"), head = bone("Head");
  const limb = (a: string, b: string, c: string) => { const l = { a: bone(a), b: bone(b), c: bone(c) }; return l.a && l.b && l.c ? l : null; };
  const legs = [limb("RightUpLeg", "RightLeg", "RightFoot"), limb("LeftUpLeg", "LeftLeg", "LeftFoot")];
  const arms = [limb("RightArm", "RightForeArm", "RightHand"), limb("LeftArm", "LeftForeArm", "LeftHand")];
  const jawDown = bone("JawDowm"), jawUp = bone("JawUp");       // the rig's own spelling
  const whole = !!(hips && spine.length === 3 && neck && head && legs[0] && legs[1] && arms[0] && arms[1]);

  // Every joint this file writes, so its clip pose can be restored before the next mixer step.
  const touched = [hips, ...spine, neck, head, jawDown, jawUp, ...[...legs, ...arms].flatMap(l => l ? [l.a, l.b, l.c] : [])].filter(Boolean);
  const clipPose = touched.map(b => b.quaternion.clone());
  const hipsHome = hips ? hips.position.clone() : null;
  const save = () => { touched.forEach((b, i) => clipPose[i].copy(b.quaternion)); if (hips) hipsHome.copy(hips.position); };
  const restore = () => { touched.forEach((b, i) => b.quaternion.copy(clipPose[i])); if (hips) hips.position.copy(hipsHome); };

  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), rootQ = new THREE.Quaternion();
  const e1 = new THREE.Euler(0, 0, 0, "YXZ"), scale = new THREE.Vector3(), pos = new THREE.Vector3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), dir = new THREE.Vector3(), pole = new THREE.Vector3(), axis = new THREE.Vector3(), mid = new THREE.Vector3();
  const footAt = [new THREE.Vector3(), new THREE.Vector3()], footQ = [new THREE.Quaternion(), new THREE.Quaternion()];
  const inverse = new THREE.Matrix4();
  let size = 1;
  const worldQ = (o: any, out: any) => { o.matrixWorld.decompose(pos, out, scale); return out; };

  /** Turn a joint about the body's own axes. */
  function turn(b: any, x: number, y: number, z: number) {
    if (!b || (!x && !y && !z)) return;
    // The root faces -z, so the body's right is the root's +x but its forward is the root's -z.
    e1.set(-x, y, z); q1.setFromEuler(e1);
    q2.copy(rootQ).multiply(q1).multiply(q3.copy(rootQ).invert());        // the turn, in the world
    worldQ(b.parent, q1);
    b.quaternion.premultiply(q1).premultiply(q2).premultiply(q1.invert());
  }
  const bodyPoint = (out: any, x: number, y: number, z: number) => out.set(x, y, -z).applyMatrix4(root.matrixWorld);
  function swing(b: any, from: any, to: any, amount: number) {
    q1.setFromUnitVectors(from.normalize(), to.normalize());
    if (amount < 1) q1.slerp(q2.identity(), 1 - amount);
    worldQ(b.parent, q2);
    b.quaternion.premultiply(q2).premultiply(q1).premultiply(q2.invert());
    b.updateWorldMatrix(false, true);
  }
  /** Two-joint reach: puts `c` at `target`, the middle joint bending towards `hint`. */
  function reach(l: any, target: any, hint: any, amount: number) {
    if (amount < .004) return;
    A.setFromMatrixPosition(l.a.matrixWorld); B.setFromMatrixPosition(l.b.matrixWorld); C.setFromMatrixPosition(l.c.matrixWorld);
    const upper = A.distanceTo(B), lower = B.distanceTo(C);
    T.copy(target).lerp(C, 1 - amount);
    dir.copy(T).sub(A);
    const d = Math.min(Math.max(dir.length(), Math.abs(upper - lower) + .01), (upper + lower) * .995);
    dir.normalize(); T.copy(A).addScaledVector(dir, d);
    // Middle joint: on the circle both bones allow, on the hint's side.
    const along = (upper * upper - lower * lower + d * d) / (2 * d), off = Math.sqrt(Math.max(0, upper * upper - along * along));
    pole.copy(hint).addScaledVector(dir, -hint.dot(dir));
    if (pole.lengthSq() < 1e-6) pole.copy(B).sub(A).addScaledVector(dir, -axis.copy(B).sub(A).dot(dir));
    pole.normalize();
    mid.copy(A).addScaledVector(dir, along).addScaledVector(pole, off);
    swing(l.a, B.sub(A), axis.copy(mid).sub(A), 1);
    B.setFromMatrixPosition(l.b.matrixWorld); C.setFromMatrixPosition(l.c.matrixWorld);
    swing(l.b, C.sub(B), axis.copy(T).sub(B), 1);
  }

  // ── Springs: what a body does after it is knocked ──────────────────────────
  const N = 13, x = new Float64Array(N), v = new Float64Array(N);
  const [HX, HY, HZ, TILT, ROLL, YAW, BEND, SIDE, TWIST, NOD, SHAKE, LEG_R, LEG_L] = Array.from({ length: N }, (_, i) => i);
  const HZ_OF = [2, 2.3, 2, 2.1, 2, 2.2, 2.6, 2.4, 2.5, 3.2, 3.2, 1.9, 1.9], DAMP = [.7, .72, .7, .6, .6, .6, .5, .5, .5, .38, .4, .8, .8];
  function springs(dt: number) {
    for (let i = 0; i < N; i++) {
      const w = HZ_OF[i] * Math.PI * 2, z = DAMP[i], wd = w * Math.sqrt(1 - z * z), k = (v[i] + z * w * x[i]) / wd;
      const decay = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), d = x[i];
      x[i] = decay * (d * c + k * s); v[i] = decay * (v[i] * c - (z * w * k + wd * d) * s);
    }
  }
  /** (hx, hz): the way the bullet travels in the body's frame. (atX, atY): where it went in, metres right and up. */
  function hurt(hx: number, hz: number, power: number, atX: number, atY: number) {
    const leg = atY < .85, high = atY > 1.55, side = atX >= 0 ? 1 : -1;
    power *= 2;
    v[HX] += hx * power * .9; v[HZ] += hz * power * 1.3;
    if (leg) {
      v[HY] -= power * 1.5; v[atX >= 0 ? LEG_R : LEG_L] += 9 * power; v[TILT] += 2.6 * power; v[ROLL] -= side * 2.6 * power;
      return;
    }
    // A round off centre spins the shoulder it hits; one in the head snaps the neck and the chest follows.
    v[BEND] += hz * power * (high ? 3.6 : 7.5); v[SIDE] -= hx * power * 4;
    v[TWIST] += (hz * atX * 26 + hx * 2.2) * power;
    v[NOD] += hz * power * (high ? 15 : -4.5); v[SHAKE] -= hx * power * (high ? 11 : -3);
    v[HY] -= power * .35; v[TILT] += hz * power * 1.2;
  }

  // ── State ──────────────────────────────────────────────────────────────────
  let next = 0, blow: Blow | null = null, blowTime = 0, cock = 0, armWeight = 0, detail = 1;
  let lean = 0, bank = 0, lookY = 0, lookX = 0, jaw = 0, jawGoal = 0, clock = Math.random() * 50;
  const hand = [new THREE.Vector3(), new THREE.Vector3()], handFrom = [new THREE.Vector3(), new THREE.Vector3()], out = new THREE.Vector3(), hint = new THREE.Vector3();
  const limp = Math.random() < .5 ? 1 : -1, limpiness = .4 + Math.random() * .7, stoop = Math.random() * .1, cant = (Math.random() - .5) * .2;
  const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
  const ease = (n: number) => { const c = clamp(n, 0, 1); return c * c * (3 - 2 * c); };
  const follow = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

  function strike(which = next) {
    if (!blow) hand.forEach((h, i) => handFrom[i].copy(h));
    next = which;
    blow = BLOWS[next]; blowTime = 0;
    v[NOD] -= 2; v[HY] -= .5;
  }
  function chooseNext() { let n = Math.floor(Math.random() * BLOWS.length); if (n === next) n = (n + 1) % BLOWS.length; next = n; }
  const nameToBlow = (name: string) => BLOW_NAMES.indexOf(name);

  /** Hand `i` (0 right) at blow phase `u`: 0 cocked, 1 contact, 2 end of the follow-through. */
  function pathPoint(b: Blow, i: number, u: number, far: number, to: any) {
    const p = i ? b.left : b.right, f = clamp(u, 0, 2) * 1.5;               // 3 spans over 0..2
    const k = Math.min(2, Math.floor(f)), t = f - k;
    const at = (n: number, c: number) => { const w = p[clamp(n, 0, 3)][c]; return w === REACH ? far : w; };
    // Catmull-Rom, so the hand carries its speed through every key.
    const get = (c: number) => { const a = at(k - 1, c), b0 = at(k, c), c0 = at(k + 1, c), d = at(k + 2, c);
      return b0 + .5 * t * (c0 - a + t * (2 * a - 5 * b0 + 4 * c0 - d + t * (3 * (b0 - c0) + d - a))); };
    return to.set(get(0), get(1), get(2));
  }

  function update(dt: number, input: BodyInput, stepPhase: number) {
    if (!whole) return;
    clock += dt;
    springs(dt);
    const near = !input.crawling && !input.busy;

    // ── Timing of the blow ───────────────────────────────────────────────────
    let phase = -1;
    if (blow) {
      blowTime += dt;
      phase = blowTime < CONTACT ? (blowTime / CONTACT) ** 1.5 : 1 + ease((blowTime - CONTACT) / .2);
      if (blowTime > blow.seconds) { blow = null; chooseNext(); }
    }
    // It winds up before the game says "hit": on the run-in, and between blows.
    const wants = near && !blow && input.hunting && input.distance < 2.9 && Math.abs(input.bearing) < 1.1 ? ease((.42 - input.cooldown) / .34) * ease((2.9 - input.distance) / 1.1) : 0;
    cock = follow(cock, wants, wants > cock ? 11 : 7, dt);
    const plan = blow || BLOWS[next];
    const hitting = blow ? ease(blowTime / .05) * (1 - ease((blowTime - .36) / (blow.seconds - .36))) : 0;
    armWeight = near ? Math.max(cock * .92, hitting) : follow(armWeight, 0, 14, dt);
    const drive = blow ? Math.sin(Math.PI * clamp(blowTime / .42, 0, 1)) ** .8 : 0;     // 0 → 1 at contact → 0
    const twist = blow ? (phase < 1 ? -1 + 2 * phase : 1) * hitting : -cock;

    // ── Body targets ─────────────────────────────────────────────────────────
    lean = follow(lean, clamp(input.accel * .035 + input.speed * .02, -.22, .2), 7, dt);
    bank = follow(bank, clamp(input.turn * .13 * Math.min(1, input.speed / 2), -.38, .38), 6, dt);
    const seen = input.hunting && near ? 1 : 0;
    lookY = follow(lookY, seen * clamp(input.bearing, -1.05, 1.05), 7, dt);
    lookX = follow(lookX, seen * clamp((1.62 - input.targetHeight) / Math.max(.8, input.distance), -.35, .45), 7, dt);
    const run = input.stride, foot = Math.sin(stepPhase), twice = Math.cos(stepPhase * 2);
    const drag = Math.max(0, foot * limp) * limpiness * (input.speed > .1 ? 1 : 0) * .06;
    const roam = seen ? 0 : 1, breath = Math.sin(clock * 2.1), loll = Math.sin(clock * .53) * .6 + Math.sin(clock * .83 + 1) * .4;
    const alive = input.busy ? 0 : 1;

    // Nothing to put back or reach for at a distance: only the turns, no joint solving.
    detail = input.distance < 24 ? 1 : 0;
    root.updateWorldMatrix(true, true);
    worldQ(root, rootQ); size = scale.x;
    if (detail) for (let i = 0; i < 2; i++) { footAt[i].setFromMatrixPosition(legs[i].c.matrixWorld); worldQ(legs[i].c, footQ[i]); }

    // ── Hips ─────────────────────────────────────────────────────────────────
    const dip = plan.dip * drive + cock * .07 + drag - x[HY] + Math.abs(bank) * .1;
    const hipX = x[HX] - bank * .16 - Math.sin(twist) * plan.twist * .08;
    const hipZ = x[HZ] + plan.lunge * drive - cock * .11 + lean * .12;
    if (detail && !input.crawling) {
      inverse.copy(hips.parent.matrixWorld).invert();
      A.setFromMatrixPosition(hips.matrixWorld);
      out.set(hipX, -clamp(dip, -.06, .42), -hipZ).applyQuaternion(rootQ).multiplyScalar(size).add(A);
      hips.position.copy(out.applyMatrix4(inverse));
    }
    if (!input.crawling) turn(hips, lean * .5 + drive * .14 - cock * .05 + clamp(x[TILT], -.4, .5), twist * plan.twist * .38 + lookY * .12 + clamp(x[YAW], -.4, .4), bank * .5 + limp * drag * 1.2 + clamp(x[ROLL], -.4, .4));
    hips.updateWorldMatrix(false, true);

    // ── Spine, a third each, then neck and head: each joint adds a little ─────
    const bow = lean + stoop + run * .06 + drive * .42 - cock * .2 + breath * .012 * alive + clamp(x[BEND], -.8, .7);
    const yawing = twist * plan.twist * .8 + lookY * .4 - foot * run * .09 + clamp(x[TWIST], -.9, .9) + loll * .05 * roam * alive;
    const tip = bank * .6 - limp * drag * 1.6 + clamp(x[SIDE], -.5, .5) + loll * .03 * alive;
    for (const s of spine) { turn(s, bow / 3, yawing / 3, tip / 3); s.updateWorldMatrix(false, true); }
    const bite = blow?.bite ? drive : 0;
    turn(neck, lookX * .4 - bow * .3 + bite * .35 + clamp(x[NOD], -.9, .8) * .45, lookY * .22 - twist * plan.twist * .45 + clamp(x[SHAKE], -.7, .7) * .3 + loll * .14 * roam * alive, clamp(x[SHAKE], -.8, .8) * .4 - tip * .3);
    neck.updateWorldMatrix(false, true);
    turn(head, lookX * .6 - bow * .34 - bite * .2 + twice * run * .04 + clamp(x[NOD], -.9, .8) * .55, lookY * .26 - twist * plan.twist * .45 + loll * .22 * roam * alive, cant + clamp(x[SHAKE], -.8, .8) * .6 - tip * .4 + Math.sin(clock * .41) * .07 * alive);

    // ── Jaw: slack, open before a blow, shut on it ────────────────────────────
    jawGoal = blow ? (blow.bite ? (blowTime < .12 ? .62 : blowTime < .3 ? 0 : .3) : .5 - .4 * ease((blowTime - .2) / .3)) : Math.max(cock * .5, .08 + .06 * breath + Math.abs(x[NOD]) * .4);
    jaw = follow(jaw, jawGoal * alive, 22, dt);
    if (jawDown) { head.updateWorldMatrix(false, true); turn(jawDown, jaw * .6, 0, 0); turn(jawUp, -jaw * .22, 0, 0); }
    if (!detail || input.crawling) return;

    // ── Feet back where the clip had them, knees taking the difference ────────
    hint.set(0, 0, -1).applyQuaternion(rootQ);
    for (let i = 0; i < 2; i++) {
      const give = clamp(x[i ? LEG_L : LEG_R], 0, .5);                     // a leg shot out from under it slides back
      out.set(0, 0, give * .5).applyQuaternion(rootQ).multiplyScalar(size).add(footAt[i]);
      reach(legs[i], out, hint, 1);
      worldQ(legs[i].b, q1); legs[i].c.quaternion.copy(q1.invert()).multiply(footQ[i]);
    }

    // ── Hands ────────────────────────────────────────────────────────────────
    if (armWeight < .01) { for (let i = 0; i < 2; i++) { C.setFromMatrixPosition(arms[i].c.matrixWorld); hand[i].copy(root.worldToLocal(C)); hand[i].z *= -1; } return; }
    const far = clamp(input.distance + .14, .8, 1.12);                      // past the hips' own lunge, or the hands meet its face
    for (let i = 0; i < 2; i++) {
      pathPoint(plan, i, blow ? phase : 0, far, out);
      if (!blow) out.y += Math.sin(clock * 17 + i) * .012 * cock;             // the held arm trembles
      if (blow && blowTime < .07) out.lerpVectors(handFrom[i], out, ease(blowTime / .07));
      out.y *= .985 - dip * .2;
      hand[i].copy(out);
      bodyPoint(T, out.x, out.y, out.z); axis.copy(T);
      hint.set(i ? -.8 : .8, -.55, .5).applyQuaternion(rootQ);
      footAt[i].copy(axis);
      reach(arms[i], footAt[i], hint, armWeight);
      // Claws lead: the wrist breaks back as it draws and whips through on contact.
      const wrist = blow ? (phase < 1 ? -.7 + 1.5 * phase : .8 - (phase - 1) * .5) : -.7;
      turn(arms[i].c, wrist * armWeight * .8, 0, 0);
    }
  }

  function reset() {
    x.fill(0); v.fill(0); blow = null; blowTime = cock = armWeight = lean = bank = lookY = lookX = jaw = 0; chooseNext();
  }
  /** Death keeps only the knock: springs on the spine and head while the clip falls. */
  function dying(dt: number, amount: number) {
    if (!whole || amount <= 0) return;
    springs(dt);
    root.updateWorldMatrix(true, true); worldQ(root, rootQ);
    for (const s of spine) { turn(s, clamp(x[BEND], -.9, .8) * amount / 3, clamp(x[TWIST], -1, 1) * amount / 3, clamp(x[SIDE], -.6, .6) * amount / 3); s.updateWorldMatrix(false, true); }
    turn(neck, clamp(x[NOD], -.9, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5); neck.updateWorldMatrix(false, true);
    turn(head, clamp(x[NOD], -.9, .8) * amount * .5, 0, clamp(x[SHAKE], -.8, .8) * amount * .5);
  }
  return { update, dying, strike, hurt, reset, save, restore, nameToBlow, whole, get blowing() { return !!blow; }, _diag: () => ({ next: BLOW_NAMES[next], cock, armWeight, springs: Array.from(x, n => +n.toFixed(3)) }) };
}
