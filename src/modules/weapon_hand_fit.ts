import * as THREE from 'three';

// Metres and model-local contact points (+X is the barrel). Geometry and hand
// contacts are separate: scaling a long gun never changes the operator's size.
export const WEAPON_HAND_FITS = {
  rifle:  { length: .86, right: [-.12,-.20,.02], left: [.37,-.03,0] },
  shotgun:{ length: .84, right: [-.08,-.22,.02], left: [.37,-.075,0] },
  sniper: { length: .96,right: [-.12,-.17,.02], left: [.45,-.01,0] },
  pistol: { length: .216, right: [-.174,-.144,.047], left: [-.093,-.186,-.077] },
  smg:    { length: .56, right: [-.10,-.20,.02], left: [.32,-.01,0] },
  lmg:    { length: .90,right: [-.24,-.20,.02], left: [.36,-.03,0] },
  dmr:    { length: .94, right: [-.12,-.18,.02], left: [.45,-.01,0] },
  akimbo: { length: .239, right: [-.08,-.20,.02], left: [-.02,-.16,-.02] },
  flak:   { length: .62, right: [.16,-.19,.02], left: [.48,-.08,0] },
};

// Fraction of aim pitch the gun gives up at full reload (0 = old behaviour),
// per gun. Mutable so the animation lab can sweep it (__rbTest.setReloadPitchRelief).
// Chosen from a 5-value sweep (-.5..1) over all nine guns at level/up/down: full
// relief gave the lowest head+torso overlap for the long guns; the sidearms and
// flak were already better with the old behaviour (0) and got worse with relief.
export const RELOAD_PITCH_RELIEF: Record<string, number> = { default: 1, pistol: .9, akimbo: .9, flak: 0 };

// Both cameras must reach and release on the same frames of the authored clip.
export function supportContact(t: number, type: string) {
  if (type === 'akimbo') return 0;
  return THREE.MathUtils.smootherstep(t,0,.145)
    * (1-THREE.MathUtils.smootherstep(t,type === 'shotgun' ? .765 : .81,1));
}

// Gemini machine pistol reload choreography (radians; roll about the barrel, pitch up positive), over the reload 0..1.
// Left pistol is reloaded first (model animation ~.13-.72), right second (~.6-.97), charging handle ~.85.
const pulse = (t: number, a: number, b: number, e = .06) =>
  THREE.MathUtils.smootherstep(t, a, a + e) * (1 - THREE.MathUtils.smootherstep(t, b - e, b));
export function geminiReloadPose(t: number) {
  return {
    roll: GEMINI_ROLL * (pulse(t, .015, .56, .18) - pulse(t, .43, .99, .16)),
    pitch: .14 * pulse(t, 0, .52, .16) + .13 * pulse(t, .48, 1, .15) - .05 * pulse(t, .80, .94),
  };
}
const GEMINI_ROLL = .28;

// Distance from p to segment a-b.
function segmentDistance(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, tmp: THREE.Vector3) {
  tmp.subVectors(b, a);
  const t = THREE.MathUtils.clamp(tmp.dot(poleSideScratch.subVectors(p, a)) / Math.max(1e-9, tmp.lengthSq()), 0, 1);
  return tmp.multiplyScalar(t).add(a).distanceTo(p);
}
const poleSideScratch = new THREE.Vector3();
function closestOnSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3) {
  out.subVectors(b, a);
  const t = THREE.MathUtils.clamp(out.dot(poleSideScratch.subVectors(p, a)) / Math.max(1e-9, out.lengthSq()), 0, 1);
  return out.multiplyScalar(t).add(a);
}
// Torso as a capsule (hips -> top of chest). Vest and shirt put the surface
// about this far from the spine line.
const TORSO_RADIUS = .17, ARM_CLEARANCE = .02, HAND_CLEARANCE = .12;
// The most a sidearm's wrist may fold back from the forearm (a real one stops near 80 degrees).
const WRIST_MAX = 76 * Math.PI / 180;
// Metres of support-arm reach kept back so a sidearm is never held on a locked elbow.
const ELBOW_SLACK = .025;
// The head (helmet) as a sphere above the head bone. Guns are pushed forward, i.e. the arms extend, until clear of it.
const HEAD_RADIUS = .12, HEAD_RISE = .07, HEAD_MARGIN = .03, HEAD_MAX_PUSH = .3, COLLAR_SHARE = .25, COLLAR_MAX = .12;

export function createWeaponHandFitter() {
  const worldQ = new THREE.Quaternion(), parentQ = new THREE.Quaternion(), pitchQ = new THREE.Quaternion();
  const axis = new THREE.Vector3(), palm = new THREE.Vector3(), offset = new THREE.Vector3();
  const rightGrip = new THREE.Vector3(), leftGrip = new THREE.Vector3(), wrist = new THREE.Vector3();
  const target = new THREE.Vector3(), palmOffset = new THREE.Vector3(), actual = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const direction = new THREE.Vector3(), pole = new THREE.Vector3(), elbow = new THREE.Vector3();
  const from = new THREE.Vector3(), to = new THREE.Vector3(), leftPosition = new THREE.Vector3();
  const rotation = new THREE.Quaternion(), handQ = new THREE.Quaternion(), currentQ = new THREE.Quaternion();
  const bounds = new THREE.Box3(), localBox = new THREE.Box3(), inverse = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  const carryWrist = new THREE.Vector3(), carryGoal = new THREE.Vector3();
  const rightStart = new THREE.Quaternion(), leftStart = new THREE.Quaternion();
  const carryQ = new THREE.Quaternion(), displacement = new THREE.Vector3();
  const torsoA = new THREE.Vector3(), torsoB = new THREE.Vector3(), poleTry = new THREE.Vector3(), poleSide = new THREE.Vector3();
  const elbowTry = new THREE.Vector3(), foreMid = new THREE.Vector3(), shoulderPos = new THREE.Vector3(), shoulderRot = new THREE.Quaternion();
  const diag: any = { rightError: 0, leftError: 0, contactError: 0, length: 0, scale: 0, valid: false, elbowBefore: 0, elbowAfter: 0, elbowSearched: false, elbowGuard: false };
  const middleBones = new WeakMap<any, any>();
  const headBones = new WeakMap<any, any>();
  const headCenter = new THREE.Vector3(), samplePoint = new THREE.Vector3(), nearest = new THREE.Vector3(), pushDir = new THREE.Vector3();

  // Child transforms change during dual-pistol reloads and after async asset
  // replacement. Rebuild once per pose, reusing the buffer for all IK passes.
  // Written in place, never pushed: growing a list anew for every gunman was a tenth of a big fight's thrown-away memory.
  let samples = new Float64Array(6000), sampled = 0;
  const pointsOf = new WeakMap<any, Float32Array>(); // the same corners of each shape, picked out once
  let headActive=false;
  function headSamples(gun) {
    sampled = 0;
    gun.updateMatrixWorld(true); inverse.copy(gun.matrixWorld).invert();
    gun.traverse(o => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      for (let parent = o; parent && parent !== gun; parent = parent.parent) {
        if (!parent.visible || parent === gun.userData.fpHands?.left || parent === gun.userData.fpHands?.right) return;
      }
      let points = pointsOf.get(o.geometry);
      if (!points) {
        const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 400)), list: number[] = [];
        for (let i = 0; i < pos.count; i += step) { samplePoint.fromBufferAttribute(pos, i); list.push(samplePoint.x, samplePoint.y, samplePoint.z); }
        pointsOf.set(o.geometry, points = new Float32Array(list));
      }
      if (sampled + points.length > samples.length) { const more = new Float64Array((sampled + points.length) * 2); more.set(samples); samples = more; }
      const e = matrix.multiplyMatrices(inverse, o.matrixWorld).elements; // turned and moved, never in perspective
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i], y = points[i + 1], z = points[i + 2];
        samples[sampled++] = e[0] * x + e[4] * y + e[8] * z + e[12];
        samples[sampled++] = e[1] * x + e[5] * y + e[9] * z + e[13];
        samples[sampled++] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
    });
  }
  // Deepest penetration of the gun into the head sphere (0 when clear) and the gun point that is deepest.
  function headPenetration(gun, head) {
    const pts = samples; let deepest = 0;
    for (let i = 0; i < sampled; i += 3) {
      samplePoint.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(gun.matrixWorld);
      const depth = HEAD_RADIUS + HEAD_MARGIN - samplePoint.distanceTo(head);
      if (depth > deepest) { deepest = depth; nearest.copy(samplePoint); }
    }
    return deepest;
  }
  // Construct a palm frame from the actual knuckles. Bone axes differ on the
  // mirrored hands, so a fixed wrist Euler angle would rotate one inward.
  const fingerCache = new WeakMap(), knuckle = new THREE.Vector3(), up = new THREE.Vector3();
  const across = new THREE.Vector3(), normal = new THREE.Vector3(), handFrame = new THREE.Matrix4();
  const originalFrame = new THREE.Quaternion(), desiredFrame = new THREE.Quaternion();
  const gripRot = new THREE.Quaternion(), deltaGrip = new THREE.Quaternion();
  const tip = new THREE.Vector3(), basePoint = new THREE.Vector3(), ray = new THREE.Vector3();
  function holdGrip(hand, marker, side, applyRotation, trigger) {
    let fingers = fingerCache.get(hand);
    if (!fingers) {
      fingers = {};
      hand.traverse(bone=>{
        const match=bone.name.match(/(Index|Middle|Ring|Pinky|Thumb)[1-4]$/);
        if(match) fingers[match[0]]=bone;
      });
      fingerCache.set(hand,fingers);
    }
    if(!fingers.Index1 || !fingers.Pinky1 || !fingers.Middle1) return;
    marker.getWorldQuaternion(gripRot);
    fingers.Index1.getWorldPosition(up).sub(fingers.Pinky1.getWorldPosition(knuckle)).normalize();
    fingers.Middle1.getWorldPosition(across).sub(hand.getWorldPosition(knuckle)).projectOnPlane(up).normalize();
    normal.crossVectors(across,up);
    originalFrame.setFromRotationMatrix(handFrame.makeBasis(across,up,normal));
    up.set(.19,1,0).normalize();
    across.set(1,-.19,.40*side).normalize();
    normal.crossVectors(across,up);
    desiredFrame.setFromRotationMatrix(handFrame.makeBasis(across,up,normal)).premultiply(gripRot);
    applyRotation(hand,deltaGrip.copy(desiredFrame).multiply(originalFrame.invert()));
    hand.updateMatrixWorld(true);
    // Rotate phalanges, preserving bone lengths. Index rides along the frame
    // while the three lower fingers follow the front strap and curl inward.
    function point(key,next,x,y,z) {
      const joint=fingers[key], child=fingers[next];
      if(!joint||!child)return;
      child.getWorldPosition(tip).sub(joint.getWorldPosition(basePoint)).normalize();
      ray.set(x,y,z*side).normalize().applyQuaternion(gripRot);
      applyRotation(joint,deltaGrip.setFromUnitVectors(tip,ray));
      joint.updateMatrixWorld(true);
    }
    point('Index1','Index2',1,.19-.26*trigger,-.10-.2*trigger);
    point('Index2','Index3',1,.16-.32*trigger,-.09-1.4*trigger);
    point('Index3','Index4',1-1.8*trigger,.01-.14*trigger,-.16-.58*trigger);
    for(const digit of ['Middle','Ring','Pinky']){
      point(digit+'1',digit+'2',.63,-.10,-.91);
      point(digit+'2',digit+'3',-.29,.02,-1);
      point(digit+'3',digit+'4',-.96,.14,-.35);
    }
    point('Thumb1','Thumb2',.44,.37,-1);
    point('Thumb2','Thumb3',.94,.28,-.32);
    point('Thumb3','Thumb4',1,.1,.08);
  }
  // How far the hand folds back from the line of the forearm, radians.
  function wristFlex(fore, hand) {
    const middle = palmPoint(hand,actual) && middleBones.get(hand);
    if (!middle) return 0;
    hand.getWorldPosition(c);
    return from.subVectors(c,fore.getWorldPosition(b)).angleTo(to.subVectors(middle.getWorldPosition(a),c));
  }
  // holdGrip turns a sidearm hand to the grip whatever the clip's arm was doing, which can fold the
  // wrist past what a wrist can do. Swing the elbow around the shoulder-hand line by the smallest
  // turn that brings it back to WRIST_MAX. Neither the hand nor the gun moves.
  function relieveWrist(upper, fore, hand, weight, applyRotation) {
    if (weight <= 0 || wristFlex(fore,hand) <= WRIST_MAX) return;
    const middle = middleBones.get(hand);
    upper.getWorldPosition(a); fore.getWorldPosition(b); hand.getWorldPosition(c);
    direction.subVectors(c,a).normalize();
    from.subVectors(c,b).normalize();
    to.subVectors(middle.getWorldPosition(offset),c).normalize();
    const along = from.dot(direction) * to.dot(direction);
    from.projectOnPlane(direction); to.projectOnPlane(direction);
    const across = from.length() * to.length();
    if (across < 1e-3) return;
    const turn = Math.atan2(axis.crossVectors(from,to).dot(direction),from.dot(to));
    const keep = Math.acos(THREE.MathUtils.clamp((Math.cos(WRIST_MAX)-along)/across,-1,1));
    if (Math.abs(turn) <= keep) return;
    // An elbow opposite the straight line can swing either way round. Aim for the middle there, so
    // both ways end in the same place and the arm cannot flip between two frames.
    const stop = keep * (1 - THREE.MathUtils.smootherstep(Math.abs(turn),Math.max(1.7,keep),Math.PI));
    hand.getWorldQuaternion(carryQ);
    applyRotation(upper,rotation.setFromAxisAngle(direction,Math.sign(turn)*(Math.abs(turn)-stop)*weight));
    upper.updateMatrixWorld(true);
    hand.getWorldQuaternion(currentQ);
    applyRotation(hand,rotation.copy(carryQ).multiply(currentQ.invert()));
    hand.updateMatrixWorld(true);
  }
  function palmPoint(hand, out) {
    hand.getWorldPosition(out);
    if (!middleBones.has(hand)) middleBones.set(hand,
      hand.children.find(b => /Middle1$/.test(b.name)) || null);
    const middle = middleBones.get(hand);
    if (middle) { middle.getWorldPosition(offset); out.lerp(offset, .45); }
    return out;
  }
  function modelLength(gun) {
    if (gun.userData.handFitLength) return gun.userData.handFitLength;
    gun.updateMatrixWorld(true); inverse.copy(gun.matrixWorld).invert(); bounds.makeEmpty();
    gun.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      for (let parent = o; parent && parent !== gun; parent = parent.parent) {
        if (!parent.visible || parent === gun.userData.fpHands?.left || parent === gun.userData.fpHands?.right) return;
      }
      o.geometry.computeBoundingBox();
      matrix.multiplyMatrices(inverse, o.matrixWorld);
      localBox.copy(o.geometry.boundingBox).applyMatrix4(matrix); bounds.union(localBox);
    });
    return gun.userData.handFitLength = Math.max(.1, bounds.max.x - bounds.min.x);
  }
  return {
    diag,
    update({rig, root, bones, rightHand, leftHand, gunType, yaw, pitch, reload, reloadPhase = 0, dead, applyRotation,
      trigger = 0, bank = 0, yawOffset = 0, pitchOffset = 0, support = true, solveCarry = null}) {
      diag.valid = false;
      diag.contactError = 0;
      const gun = rig?.gun, fit = WEAPON_HAND_FITS[gunType];
      if (!gun || !fit || !rightHand || !leftHand) return;
      if (dead) {
        if (!rig.deathHandFit) {
          root.updateMatrixWorld(true); rightHand.attach(gun);
          rig.deathHandFit = { p: gun.position.clone(), q: gun.quaternion.clone(), s: gun.scale.clone() };
        }
        if (gun.parent !== rightHand) rightHand.add(gun);
        gun.position.copy(rig.deathHandFit.p); gun.quaternion.copy(rig.deathHandFit.q); gun.scale.copy(rig.deathHandFit.s);
        return;
      }
      rig.deathHandFit = null;
      // Keep the body close to its authored reload rather than inheriting
      // the full camera tilt during the handoff. Never constrain the camera.
      rightHand.getWorldQuaternion(rightStart);
      leftHand.getWorldQuaternion(leftStart);
      diag.elevation=pitch;
      const transition = THREE.MathUtils.smootherstep(reload,0,.48);
      pitch *= 1 - transition * (gunType === 'akimbo' ? .85 : .65);
      const scale = fit.length / modelLength(gun);
      if (gun.parent !== root) root.add(gun);
      root.updateMatrixWorld(true);
      // The torso already supplies 18% of aim pitch. Share the remaining
      // elevation across the shoulder and elbow instead of bending the wrist.
      if (bones?.rightUpperArm && bones?.rightForeArm && Math.abs(pitch) > .0001) {
        axis.set(Math.cos(yaw),0,-Math.sin(yaw));
        rotation.setFromAxisAngle(axis,pitch * .25 * (1-reload));
        applyRotation(bones.rightUpperArm,rotation); bones.rightUpperArm.updateMatrixWorld(true);
        rotation.setFromAxisAngle(axis,pitch * .15 * (1-reload));
        applyRotation(bones.rightForeArm,rotation); bones.rightForeArm.updateMatrixWorld(true);
        rotation.setFromAxisAngle(axis,pitch * .42 * (1-reload));
        applyRotation(rightHand,rotation); rightHand.updateMatrixWorld(true);
        rotation.setFromAxisAngle(axis,pitch * .82 * (1-reload));
        applyRotation(leftHand,rotation); leftHand.updateMatrixWorld(true);
      }
      worldQ.setFromAxisAngle(axis.set(0,1,0), yaw + yawOffset + Math.PI / 2);
      // The arms stop following aim pitch during a reload (see the (1-reload)
      // terms above) but the gun pivots about the right palm, so at +-60 deg the
      // stock swung into the face (looking up) or chest (looking down). Let the
      // gun's own pitch ease off with them; the grip stays on the palm because
      // this only turns the gun about that point.
      pitchQ.setFromAxisAngle(axis.set(Math.cos(yaw),0,-Math.sin(yaw)),
        pitch * (1 - (RELOAD_PITCH_RELIEF[gunType] ?? RELOAD_PITCH_RELIEF.default) * reload) + pitchOffset);
      worldQ.premultiply(pitchQ);
      // Gemini: the two pistols swap magazines one after the other, so the pair is turned to present each
      // one to the support hand in turn, then snapped level with a flick. Other guns keep the plain 0.3 rad roll.
      const dual = gunType === 'akimbo';
      const sidearm = gunType === 'pistol';
      const seat = pulse(reloadPhase, .61, .77, .08);
      const style = dual ? geminiReloadPose(reloadPhase) : sidearm ? {
        pitch: .22 * pulse(reloadPhase, 0, .95, .24) - .07 * seat,
        roll: .38 * pulse(reloadPhase, .01, .94, .22) - .09 * seat
      } : null;
      if (style) worldQ.premultiply(pitchQ.setFromAxisAngle(axis.set(Math.cos(yaw),0,-Math.sin(yaw)), style.pitch * reload));
      worldQ.multiply(pitchQ.setFromAxisAngle(axis.set(1,0,0), style ? style.roll * reload + bank : reload * .3 + bank));
      root.getWorldQuaternion(parentQ); gun.quaternion.copy(parentQ.invert()).multiply(worldQ);
      gun.scale.setScalar(scale);
      rightGrip.fromArray(fit.right); leftGrip.fromArray(fit.left);
      const akimboReload = gunType === 'akimbo' ? gun.userData.blenderReload : null;
      if (akimboReload?.rightGrip) {
        gun.updateMatrixWorld(true);
        rightGrip.copy(gun.worldToLocal(akimboReload.rightGrip.getWorldPosition(actual)));
      }
      // The authored right hand owns the normal hold; the left cradles a reload.
      // Guide the firing wrist through a shoulder-relative workspace. The
      // animated grip and magazine remain the actual contact targets.
      if ((dual || sidearm) && solveCarry && bones?.rightUpperArm && bones.rightForeArm && bones.leftUpperArm) {
        const weight = THREE.MathUtils.smootherstep(reloadPhase, 0, .22)
          * (1 - THREE.MathUtils.smootherstep(reloadPhase, .76, 1));
        const exchange = dual ? pulse(reloadPhase,.46,.97,.16) : 0;
        const reach = (dual ? .328 - .025*exchange : .399) + .025 * seat;
        const side = dual ? .016 + .07 * style.roll : .056;
        bones.rightUpperArm.getWorldPosition(carryGoal);
        bones.leftUpperArm.getWorldPosition(actual);
        if (!dual) carryGoal.lerp(actual, .5);
        carryGoal.x += Math.cos(yaw)*side - Math.sin(yaw)*reach;
        carryGoal.z -= Math.sin(yaw)*side + Math.cos(yaw)*reach;
        carryGoal.y -= (dual ? .115 + .064*exchange : .147) - .024 * seat;
        rightHand.getWorldPosition(carryWrist);
        rightHand.getWorldQuaternion(carryQ);
        // Ease from a bent ready stance to the presentation pose. Follow
        // camera elevation in ready, with room to bend through the exchange.
        const readyWeight = (dual ? .80 : .54) * (1-weight);
        bones.rightUpperArm.getWorldPosition(actual);
        axis.set(1,0,0).applyQuaternion(worldQ);
        actual.addScaledVector(axis,dual ? .415 : .386);
        actual.y -= .088;
        actual.addScaledVector(to.set(Math.cos(yaw),0,-Math.sin(yaw)),dual ? -.008 : -.081);
        carryWrist.lerp(actual,readyWeight);
        carryWrist.lerp(carryGoal, weight * (dual ? .95 : .36));
        // A strafe can put one shoulder well behind the chest. Reference both
        // shoulders so the paired grips travel in front of the vest together.
        if (dual && bones.spine) {
          bones.rightUpperArm.getWorldPosition(a);
          bones.leftUpperArm.getWorldPosition(b);
          bones.spine.getWorldPosition(c);
          to.set(-Math.sin(yaw),0,-Math.cos(yaw));
          const chest = Math.max(c.dot(to), (a.dot(to)+b.dot(to))*.5);
          const depth = carryWrist.dot(to)-chest;
          const limit = .253 + .033*weight;
          if(depth < limit)carryWrist.addScaledVector(to,limit-depth);
        }
        solveCarry(bones.rightUpperArm,bones.rightForeArm,rightHand,carryWrist,1);
        // Swivel around the solved shoulder-wrist line so the elbow stays
        // below the receiver without displacing the trigger hand.
        bones.rightUpperArm.getWorldPosition(a);
        bones.rightForeArm.getWorldPosition(b);
        rightHand.getWorldPosition(c);
        direction.subVectors(c,a).normalize();
        from.subVectors(b,a).projectOnPlane(direction);
        to.set(.48*Math.cos(yaw),-1,-.48*Math.sin(yaw)).projectOnPlane(direction);
        if (from.lengthSq() > 1e-6 && to.lengthSq() > 1e-6) {
          const turn = Math.atan2(axis.crossVectors(from,to).dot(direction),from.dot(to));
          rotation.setFromAxisAngle(direction, THREE.MathUtils.clamp(turn,-1.15,1.15)*(weight*(dual ? .9 : .65) + readyWeight*.55));
          applyRotation(bones.rightUpperArm,rotation);
          bones.rightUpperArm.updateMatrixWorld(true);
        }
        rightHand.getWorldQuaternion(currentQ);
        applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
        rightHand.updateMatrixWorld(true);
      }
      if (dual || sidearm) {
        gun.updateMatrixWorld(true);
        holdGrip(rightHand,akimboReload?.rightGrip || gun,1,applyRotation,trigger);
        if (dual) holdGrip(leftHand,akimboReload?.leftGrip || gun,-1,applyRotation,trigger);
      }
      palmPoint(rightHand, palm); root.worldToLocal(palm);
      offset.copy(rightGrip).multiplyScalar(scale).applyQuaternion(gun.quaternion);
      gun.position.copy(palm).sub(offset);
      // Keep the firing hand on the grip while the support hand handles the
      // detachable part. Pulling the gun toward the support wrist made every
      // reload detach the receiver from the trigger hand.
      gun.updateMatrixWorld(true);
      headActive=false;
      diag.headBefore=diag.headAfter=diag.headFinal=diag.headPush=0;
      // Head clearance: a shouldered gun (stock/optic/receiver) must not enter the head. Extend the gun arm
      // forward along the barrel (and a little away from the head) until it clears, then re-seat the gun on the palm.
      if (solveCarry && bones?.spine && bones?.rightUpperArm && bones?.rightForeArm) {
        if (!headBones.has(bones.spine)) {
          let found = null; bones.spine.traverse(o => { if (!found && o.isBone && /Head$/.test(o.name)) found = o; });
          headBones.set(bones.spine, found);
        }
        const headBone = headBones.get(bones.spine);
        if (headBone) {
          headBone.getWorldPosition(headCenter); headCenter.y += HEAD_RISE;
          headSamples(gun); headActive=true;
          for (let pass = 0; pass < 4; pass++) {
            const depth = headPenetration(gun, headCenter);
            if (pass === 0) diag.headBefore = depth;
            if (depth <= 0.002) break;
            const barrel = axis.set(1,0,0).applyQuaternion(worldQ);
            pushDir.subVectors(nearest, headCenter).normalize().multiplyScalar(.35).addScaledVector(barrel,.65).normalize();
            const amount = Math.min(.22, depth * 1.1 + .004, HEAD_MAX_PUSH - diag.headPush);
            if (amount <= 0.002) break;
            rightHand.getWorldPosition(carryWrist); rightHand.getWorldQuaternion(carryQ);
            carryGoal.copy(carryWrist).addScaledVector(pushDir, amount);
            // Let the collar take part of the reach. Pushing the whole distance through the upper arm
            // alone twists the skinned shoulder (measured 1-2 cm of added mesh stretch).
            const pivot = bones.rightUpperArm.parent;
            if (pivot && pivot !== bones.spine) {
              pivot.getWorldPosition(shoulderPos);
              from.subVectors(carryWrist, shoulderPos); to.subVectors(carryGoal, shoulderPos);
              if (from.lengthSq() > 1e-8 && to.lengthSq() > 1e-8) {
                from.normalize(); to.normalize();
                shoulderRot.setFromUnitVectors(from, to);
                const ang = 2 * Math.acos(THREE.MathUtils.clamp(shoulderRot.w, 0, 1));
                if (ang > 1e-4) {
                  shoulderRot.identity().slerp(currentQ.setFromUnitVectors(from, to), Math.min(ang * COLLAR_SHARE, COLLAR_MAX) / ang);
                  applyRotation(pivot, shoulderRot); pivot.updateMatrixWorld(true);
                }
              }
            }
            solveCarry(bones.rightUpperArm,bones.rightForeArm,rightHand,carryGoal,1);
            rightHand.getWorldQuaternion(currentQ);
            applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
            rightHand.updateMatrixWorld(true);
            rightHand.getWorldPosition(displacement).sub(carryWrist);
            if (displacement.lengthSq() < 1e-10) break; // arm already at full reach
            diag.headPush += displacement.length();
            gun.getWorldPosition(actual).add(displacement);
            gun.position.copy(root.worldToLocal(actual));
            gun.updateMatrixWorld(true);
          }
          diag.headAfter = headPenetration(gun, headCenter);
        }
      }
      if (support && bones?.leftUpperArm && bones?.leftForeArm) {
        if (akimboReload?.leftGrip) {
          leftGrip.copy(gun.worldToLocal(akimboReload.leftGrip.getWorldPosition(actual)));
        }
        target.copy(leftGrip).applyMatrix4(gun.matrixWorld);
        const magazine = gun.userData.blenderReload?.magazine;
        const contact = supportContact(reloadPhase,gunType);
        if (contact > 0 && magazine && gunType !== 'akimbo') {
          if (magazine.visible) magazine.getWorldPosition(leftPosition);
          else leftPosition.copy(magazine.userData.restPosition || magazine.position)
            .applyMatrix4(magazine.parent.matrixWorld);
          axis.set(0, 0, -1).transformDirection(gun.matrixWorld);
          leftPosition.addScaledVector(axis, (gunType === 'shotgun' ? .025 : .055) * scale);
          target.lerp(leftPosition, contact);
        }
        // Solve to the palm rather than confusing the wrist joint with the grip.
        palmPoint(leftHand,palm); leftHand.getWorldPosition(wrist); palmOffset.subVectors(palm,wrist);
        target.sub(palmOffset);
        // Preserve the authored wrist orientation and elbow's bend side. Solving
        // the shoulder and elbow in their updated world planes avoids twisted
        // joints when a compact pistol brings the hands close together.
        const upper = bones.leftUpperArm, fore = bones.leftForeArm;
        // The collar follows a reach: turn the shoulder part-way toward the target
        // (capped) so the upper arm doesn't start from a locked shoulder.
        // Capture orientation at the same pose as palmOffset. Letting collar
        // rotation leak into the final hand pose displaces the palm at contact.
        leftHand.getWorldQuaternion(handQ);
        const collar = upper.parent;
        const reachDemand = target.distanceTo(upper.getWorldPosition(a)) -
          a.distanceTo(fore.getWorldPosition(b)) - b.distanceTo(leftHand.getWorldPosition(c));
        const follow = Math.max(contact, THREE.MathUtils.smootherstep(reachDemand,-.02,.075));
        if (collar && collar !== bones.spine && follow > 0) {
          collar.getWorldPosition(shoulderPos); upper.getWorldPosition(a);
          from.subVectors(a, shoulderPos);
          to.subVectors(target, shoulderPos);
          if (from.lengthSq() > 1e-8 && to.lengthSq() > 1e-8) {
            from.normalize(); to.normalize();
            shoulderRot.setFromUnitVectors(from, to);
            const ang = 2 * Math.acos(THREE.MathUtils.clamp(shoulderRot.w, 0, 1));
            const want = Math.min(ang * .38, .41) * follow;
            if (ang > 1e-4) {
              shoulderRot.identity().slerp(currentQ.setFromUnitVectors(from, to), want / ang);
              applyRotation(collar, shoulderRot); collar.updateMatrixWorld(true);
            }
          }
        }
        upper.getWorldPosition(a); fore.getWorldPosition(b); leftHand.getWorldPosition(c);
        const upperLength = a.distanceTo(b), foreLength = b.distanceTo(c);
        direction.subVectors(target,a);
        // A support grip can slide along a long gun's handguard as the muzzle
        // elevates. Keep the palm on the mesh instead of stretching the arm or
        // leaving a gap when the nominal foregrip exceeds the rig's reach.
        const reach = upperLength + foreLength - .006;
        if (contact < 1 && direction.lengthSq() > reach * reach && fit.left[0] - fit.right[0] > .15) {
          axis.set(1,0,0).applyQuaternion(worldQ);
          const alongBarrel = direction.dot(axis);
          const discriminant = alongBarrel * alongBarrel - (direction.lengthSq() - reach * reach);
          if (alongBarrel > 0 && discriminant >= 0) {
            const slide = (1-contact) * Math.min((fit.left[0]-fit.right[0]) * scale * .45,
              Math.max(0,alongBarrel-Math.sqrt(discriminant)));
            leftGrip.x -= slide / scale;
            target.addScaledVector(axis,-slide);
            direction.subVectors(target,a);
          }
        }
        // As reach runs out, let the wrist turn toward the target before
        // extending the elbow fully. Keep a small bend through the reversal.
        const excess = direction.length() - reach;
        if (excess > 0 && palmOffset.lengthSq() > 1e-8) {
          from.copy(palmOffset).normalize();
          to.copy(direction).add(palmOffset).normalize();
          rotation.setFromUnitVectors(from,to);
          const limit = (reload>0?.58:.235) * THREE.MathUtils.smootherstep(excess,0,.045);
          const angle = 2 * Math.acos(THREE.MathUtils.clamp(rotation.w,0,1));
          if (angle > limit) rotation.slerp(currentQ.identity(),1-limit/angle);
          handQ.premultiply(rotation);
          target.add(palmOffset);
          palmOffset.applyQuaternion(rotation);
          direction.subVectors(target.sub(palmOffset),a);
        }
        // Project the prop back into the support arm's reach during reloads.
        // Move it only as far as the other arm actually travelled. Both
        // palms retain their orientation and neither chain stretches.
        // The support palm has to reach the magazine, which can sit against the
        // torso. Carry the gun (and the right arm with it) out from the body
        // until the palm is outside it, instead of folding the left arm into the vest.
        // (Dual pistols have no support-hand contact weight, but the left pistol still
        // has to stay outside the body, so they count as always in contact.)
        const clearWeight = gunType === 'akimbo' ? .65 : contact;
        if (solveCarry && reload > 0 && clearWeight > 0 && bones.hips && bones.spine && bones.rightUpperArm && bones.rightForeArm) {
          bones.hips.getWorldPosition(torsoA); bones.spine.getWorldPosition(torsoB); torsoB.y += .14;
          actual.copy(target).add(palmOffset);
          closestOnSegment(actual, torsoA, torsoB, from);
          const gap = actual.distanceTo(from), need = TORSO_RADIUS + HAND_CLEARANCE;
          if (gap < need) {
            const amount = Math.min(.2, need - gap) * THREE.MathUtils.smootherstep(reload,0,.35) * clearWeight;
            // Keep the carry on the front of the rig even at the midpoint
            // of a strafe, where the nearest radial exit can point sideways.
            to.set(-Math.sin(yaw),0,-Math.cos(yaw));
            if (to.lengthSq() < 1e-8) to.copy(axis.set(0,0,-1).transformDirection(gun.matrixWorld)).setY(0);
            rightHand.getWorldPosition(carryWrist); rightHand.getWorldQuaternion(carryQ);
            to.normalize();
            carryGoal.copy(carryWrist).addScaledVector(to, amount);
            solveCarry(bones.rightUpperArm,bones.rightForeArm,rightHand,carryGoal,1);
            rightHand.getWorldQuaternion(currentQ);
            applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
            rightHand.updateMatrixWorld(true);
            rightHand.getWorldPosition(displacement).sub(carryWrist);
            target.add(displacement);
            direction.subVectors(target,a);
            gun.getWorldPosition(actual).add(displacement);
            gun.position.copy(root.worldToLocal(actual));
            gun.updateMatrixWorld(true);
          }
        }
        // Sidearms have no fore-end for the support hand to slide along. When a sprint swings that
        // shoulder back, bring the gun into its reach at all times, or the hand floats off the grip.
        const compact = dual || sidearm;
        if (solveCarry && (reload > 0 || compact) && bones.rightUpperArm && bones.rightForeArm) {
          // Short insertions still need the whole correction before the shell reaches the gate.
          const blend = compact ? 1 : THREE.MathUtils.smootherstep(reload,0,gunType === 'shotgun' || gunType === 'dmr' ? .115 : .35);
          // Out of a reload, stop short of a straight arm: a locked elbow cannot swing to ease the wrist.
          const comfort = compact ? reach - ELBOW_SLACK * (1-reload) : reach;
          for (let pass = 0; pass < 3; pass++) {
            const span = direction.length();
            if (span <= comfort + .0001) break;
            rightHand.getWorldPosition(carryWrist);
            rightHand.getWorldQuaternion(carryQ);
            carryGoal.copy(carryWrist).addScaledVector(direction,(comfort/span-1)*blend);
            solveCarry(bones.rightUpperArm,bones.rightForeArm,rightHand,carryGoal,1);
            rightHand.getWorldQuaternion(currentQ);
            applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
            rightHand.updateMatrixWorld(true);
            rightHand.getWorldPosition(displacement).sub(carryWrist);
            target.add(displacement);
            direction.subVectors(target,a);
            gun.getWorldPosition(actual).add(displacement);
            gun.position.copy(root.worldToLocal(actual));
            gun.updateMatrixWorld(true);
          }
        }
        // Recheck the actual pose after torso and support reach corrections.
        // Move the support goal by the same measured wrist displacement. At
        // full extension, slide around the head instead of pitching farther up.
        if (headActive && solveCarry) {
          for(let i=0;i<3;i++){
            const depth=headPenetration(gun,headCenter);
            if(depth<.002)break;
            pushDir.set(-Math.sin(yaw),0,-Math.cos(yaw));
            from.subVectors(nearest,headCenter).normalize();
            // The shortest exit is often below the helmet on a steep
            // downward aim. Pushing forward alone can deepen that overlap.
            if(from.lengthSq()>.5)pushDir.copy(from);
            rightHand.getWorldQuaternion(carryQ);
            const shoulder=bones.rightUpperArm;
            const pivot=shoulder.parent;
            if(pivot && pivot!==bones.spine && depth>.008){
              rightHand.getWorldPosition(carryWrist);
              pivot.getWorldPosition(shoulderPos);
              from.subVectors(shoulder.getWorldPosition(to),shoulderPos);
              to.copy(from).addScaledVector(pushDir,Math.min(.035,depth*.6));
              if(from.lengthSq()>1e-8 && to.lengthSq()>1e-8){
                shoulderRot.setFromUnitVectors(from.normalize(),to.normalize());
                applyRotation(pivot,shoulderRot);
                pivot.updateMatrixWorld(true);
                rightHand.getWorldPosition(displacement).sub(carryWrist);
                target.add(displacement);
                direction.subVectors(target,a);
                gun.getWorldPosition(actual).add(displacement);
                gun.position.copy(root.worldToLocal(actual));
                gun.updateMatrixWorld(true);
              }
            }
            rightHand.getWorldPosition(carryWrist);
            carryGoal.copy(carryWrist).addScaledVector(pushDir,Math.min(.13,depth*1.2+.002));
            solveCarry(bones.rightUpperArm,bones.rightForeArm,rightHand,carryGoal,1);
            rightHand.getWorldQuaternion(currentQ);
            applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
            rightHand.updateMatrixWorld(true);
            rightHand.getWorldPosition(displacement).sub(carryWrist);
            if(displacement.lengthSq()<1e-10)break;
            target.add(displacement);
            direction.subVectors(target,a);
            gun.getWorldPosition(actual).add(displacement);
            gun.position.copy(root.worldToLocal(actual));
            gun.updateMatrixWorld(true);
          }
        }
        // The final carry may have changed reach. Allow the grip to slide
        // only on the fore-end, never while attached to a magazine.
        if (contact===0 && fit.left[0]-fit.right[0]>.15 && direction.lengthSq()>reach*reach) {
          axis.set(1,0,0).applyQuaternion(worldQ);
          const along=direction.dot(axis);
          const slide=Math.min(Math.max(0,(leftGrip.x-fit.right[0]-.12)*scale),
            Math.max(0,along-Math.sqrt(Math.max(0,along*along+reach*reach-direction.lengthSq()))));
          leftGrip.x-=slide/scale;
          target.addScaledVector(axis,-slide);
          direction.subVectors(target,a);
        }
        const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(upperLength-foreLength)+.001, reach);
        direction.normalize();
        const along = (upperLength*upperLength + distance*distance - foreLength*foreLength)/(2*distance);
        // Transport the captured bend plane to the solved ray. Projecting
        // directly onto the new ray flips at near-straight arm poses.
        from.subVectors(c,a).normalize();
        pole.subVectors(b,a).addScaledVector(from,-pole.dot(from));
        pole.applyQuaternion(rotation.setFromUnitVectors(from,direction));
        if (pole.lengthSq() < 1e-8) pole.set(0,-1,0).addScaledVector(direction,direction.y);
        if (pole.lengthSq() < 1e-8) pole.set(1,0,0).addScaledVector(direction,-direction.x);
        pole.normalize();
        const elbowOut = Math.sqrt(Math.max(0,upperLength*upperLength-along*along));
        elbow.copy(a).addScaledVector(direction,along).addScaledVector(pole,elbowOut);
        // Keep the elbow and forearm out of the torso: if the natural bend folds
        // into the chest, swing the elbow around the shoulder-hand line (smallest
        // turn that clears) instead of letting the arm pass through the vest.
        if (bones.hips && bones.spine) {
          bones.hips.getWorldPosition(torsoA); bones.spine.getWorldPosition(torsoB); torsoB.y += .14;
          const need = TORSO_RADIUS + ARM_CLEARANCE;
          const clearance = (e) => Math.min(segmentDistance(e, torsoA, torsoB, offset),
            segmentDistance(foreMid.addVectors(e, target).multiplyScalar(.5), torsoA, torsoB, offset) + .02);
          diag.elbowGuard = true; diag.elbowBefore = clearance(elbow); diag.elbowSearched = false;
          if (clearance(elbow) < need && reload>0) {
            diag.elbowSearched = true;
            poleSide.crossVectors(direction, pole);
            let best = -1, bestScore = clearance(elbow);
            search: for (let step = 1; step <= 16; step++) for (const sign of [1,-1]) {
              const ang = sign * step * (Math.PI / 18);
              poleTry.copy(pole).multiplyScalar(Math.cos(ang)).addScaledVector(poleSide, Math.sin(ang));
              elbowTry.copy(a).addScaledVector(direction,along).addScaledVector(poleTry,elbowOut);
              const score = clearance(elbowTry);
              if (score > bestScore + 1e-4) { bestScore = score; best = ang; if (score >= need) break search; }
            }
            if (best !== -1) {
              best *= THREE.MathUtils.smootherstep(reload,0,.28);
              pole.multiplyScalar(Math.cos(best)).addScaledVector(poleSide, Math.sin(best));
            }
            elbow.copy(a).addScaledVector(direction,along).addScaledVector(pole,elbowOut);
          }
          diag.elbowAfter = clearance(elbow);
        }
        from.subVectors(b,a).normalize(); to.subVectors(elbow,a).normalize();
        rotation.setFromUnitVectors(from,to); applyRotation(upper,rotation); upper.updateMatrixWorld(true);
        fore.getWorldPosition(b); leftHand.getWorldPosition(c);
        from.subVectors(c,b).normalize(); to.copy(a).addScaledVector(direction,distance).sub(b).normalize();
        rotation.setFromUnitVectors(from,to); applyRotation(fore,rotation); fore.updateMatrixWorld(true);
        leftHand.getWorldQuaternion(currentQ);
        rotation.copy(handQ).multiply(currentQ.invert()); applyRotation(leftHand,rotation); leftHand.updateMatrixWorld(true);
        palmPoint(leftHand,actual);
        diag.contactError = actual.distanceTo(target.add(palmOffset));
      }
      if (dual && bones?.rightUpperArm && bones.rightForeArm) {
        // Enforce the elbow plane after the reach and clearance passes.
        bones.rightUpperArm.getWorldPosition(a);
        bones.rightForeArm.getWorldPosition(b);
        rightHand.getWorldPosition(c);
        direction.subVectors(c,a).normalize();
        from.subVectors(b,a).projectOnPlane(direction);
        to.set(.37*Math.cos(yaw),-1,-.37*Math.sin(yaw)).projectOnPlane(direction);
        if (from.lengthSq()>.00005 && to.lengthSq()>.001) {
          const twist = Math.atan2(axis.crossVectors(from,to).dot(direction),from.dot(to));
          rightHand.getWorldQuaternion(carryQ);
          applyRotation(bones.rightUpperArm,rotation.setFromAxisAngle(direction,THREE.MathUtils.clamp(twist,-1.5,1.5)*.92));
          bones.rightUpperArm.updateMatrixWorld(true);
          rightHand.getWorldQuaternion(currentQ);
          applyRotation(rightHand,rotation.copy(carryQ).multiply(currentQ.invert()));
          rightHand.updateMatrixWorld(true);
        }
      }
      if ((dual || sidearm) && bones?.rightUpperArm && bones.rightForeArm && bones.leftUpperArm && bones.leftForeArm) {
        // A reload poses its own elbows; swinging them too flips the support arm mid-exchange.
        const ease = 1 - THREE.MathUtils.smoothstep(reload,0,.95);
        relieveWrist(bones.rightUpperArm,bones.rightForeArm,rightHand,ease,applyRotation);
        if (support) relieveWrist(bones.leftUpperArm,bones.leftForeArm,leftHand,ease,applyRotation);
        diag.wristFlex = Math.max(wristFlex(bones.rightForeArm,rightHand),wristFlex(bones.leftForeArm,leftHand));
      } else diag.wristFlex = 0;
      palmPoint(rightHand,actual); rightGrip.applyMatrix4(gun.matrixWorld);
      diag.rightError = actual.distanceTo(rightGrip);
      palmPoint(leftHand,actual); leftGrip.applyMatrix4(gun.matrixWorld);
      diag.leftError = actual.distanceTo(leftGrip);
      diag.rightWristDelta=rightStart.angleTo(rightHand.getWorldQuaternion(currentQ));
      diag.leftWristDelta=leftStart.angleTo(leftHand.getWorldQuaternion(currentQ));
      if(headActive)diag.headFinal=headPenetration(gun,headCenter);
      if ((window as any).__inspectHands && (dual||sidearm)) {
        diag.arm=[bones.rightUpperArm,bones.rightForeArm,rightHand].map(b=>b.getWorldPosition(actual).toArray());
        diag.joints={};
        for(const hand of [rightHand,leftHand])hand.traverse(b=>{
          if (b.isBone && /Hand$|Index|Middle|Pinky|Thumb/.test(b.name))diag.joints[b.name]=gun.worldToLocal(b.getWorldPosition(actual)).toArray().map(x=>+x.toFixed(3))
        });
      }
      diag.length = fit.length; diag.scale = scale; diag.valid = true;
    },
  };
}
