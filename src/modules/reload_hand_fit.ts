import * as THREE from 'three';

import { WEAPON_HAND_FITS } from './weapon_hand_fit';

// Both cameras must reach and release on the same frames of the authored clip.
export function supportContact(t: number, type: string) {
  if (type === 'akimbo') return 0;
  return THREE.MathUtils.smootherstep(t,0,.145)
    * (1-THREE.MathUtils.smootherstep(t,type === 'shotgun' ? .765 : .81,1));
}

export function createReloadFitter() {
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
  const carryQ = new THREE.Quaternion(), displacement = new THREE.Vector3();
  const diag = { rightError: 0, leftError: 0, contactError: 0, length: 0, scale: 0, valid: false };
  const middleBones = new WeakMap<any, any>();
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
      bank = 0, yawOffset = 0, pitchOffset = 0, support = true, solveCarry = null}) {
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
      pitchQ.setFromAxisAngle(axis.set(Math.cos(yaw),0,-Math.sin(yaw)), pitch + pitchOffset);
      worldQ.premultiply(pitchQ);
      worldQ.multiply(pitchQ.setFromAxisAngle(axis.set(1,0,0), reload * .3 + bank));
      root.getWorldQuaternion(parentQ); gun.quaternion.copy(parentQ.invert()).multiply(worldQ);
      gun.scale.setScalar(scale);
      rightGrip.fromArray(fit.right); leftGrip.fromArray(fit.left);
      const akimboReload = gunType === 'akimbo' ? gun.userData.blenderReload : null;
      if (akimboReload?.rightGrip) {
        gun.updateMatrixWorld(true);
        rightGrip.copy(gun.worldToLocal(akimboReload.rightGrip.getWorldPosition(actual)));
      }
      // The authored right hand owns the normal hold; the left cradles a reload.
      palmPoint(rightHand, palm); root.worldToLocal(palm);
      offset.copy(rightGrip).multiplyScalar(scale).applyQuaternion(gun.quaternion);
      gun.position.copy(palm).sub(offset);
      // Keep the firing hand on the grip while the support hand handles the
      // detachable part. Pulling the gun toward the support wrist made every
      // reload detach the receiver from the trigger hand.
      gun.updateMatrixWorld(true);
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
        upper.getWorldPosition(a); fore.getWorldPosition(b); leftHand.getWorldPosition(c);
        leftHand.getWorldQuaternion(handQ);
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
          const limit = .58 * THREE.MathUtils.smootherstep(excess,0,.045);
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
        if (solveCarry && reload > 0 && bones.rightUpperArm && bones.rightForeArm) {
          const blend = THREE.MathUtils.smootherstep(reload,0,.35);
          for (let pass = 0; pass < 2; pass++) {
            const span = direction.length();
            if (span <= reach + .0001) break;
            rightHand.getWorldPosition(carryWrist);
            rightHand.getWorldQuaternion(carryQ);
            carryGoal.copy(carryWrist).addScaledVector(direction,(reach/span-1)*blend);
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
        const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(upperLength-foreLength)+.001, reach);
        direction.normalize();
        const along = (upperLength*upperLength + distance*distance - foreLength*foreLength)/(2*distance);
        pole.subVectors(b,a).addScaledVector(direction,-pole.dot(direction));
        if (pole.lengthSq() < 1e-8) pole.set(0,-1,0).addScaledVector(direction,direction.y);
        if (pole.lengthSq() < 1e-8) pole.set(1,0,0).addScaledVector(direction,-direction.x);
        pole.normalize();
        elbow.copy(a).addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,upperLength*upperLength-along*along)));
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
      palmPoint(rightHand,actual); rightGrip.applyMatrix4(gun.matrixWorld);
      diag.rightError = actual.distanceTo(rightGrip);
      palmPoint(leftHand,actual); leftGrip.applyMatrix4(gun.matrixWorld);
      diag.leftError = actual.distanceTo(leftGrip);
      diag.length = fit.length; diag.scale = scale; diag.valid = true;
    },
  };
}
