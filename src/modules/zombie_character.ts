// Zombie enemy character — a skinned Mixamo model driven by an AnimationMixer with
// smooth cross-faded state transitions and a layer of procedural, non-robotic turning.
//
// Mirrors the storm_warden.js contract: createZombieCharacter(...) returns
// { root, update(dt, enemyRef), playOnce, setDead, dispose }. The game wires the
// returned root like any character enemy and drives it through update(dt, enemyRef),
// so it slots into the existing `userData.mixer.update(dt)` call sites unchanged.
//
// Animation states (bites excluded by the asset list): idle, walk, run, attack,
// scream, crawl, runCrawl, dying, death. Transitions cross-fade (fadeIn/fadeOut) so
// the mixer interpolates between clips instead of snapping — the requested "lerp".
//
// Procedural turning: the spine/chest/neck/head bank and lead INTO the turn (driven
// by enemyRef.visualTurn) on top of whatever the clip plays, plus a speed-based hunch
// and an idle weight-shift. Because every Mixamo clip animates these bones every
// frame, the mixer rewrites them first and we compose a small offset after — no
// accumulation. This makes turns feel weighty and organic rather than a rigid pivot.

import { createBlendLayer, measureGait } from "./anim_blend";

// Measured clip ground speeds, shared by every zombie built from the same clip set.
const gaitCache = new WeakMap<object, Record<string, Record<string, number>>>();

export function createZombieCharacter(THREE: any, sourceScene: any, clips: any, skeletonClone: any, options: any = {}) {
  const targetHeight = options.targetHeight || 1.8;
  const onceStates = options.onceStates || new Set(["attack", "scream", "dying", "death"]);

  const root = new THREE.Group();
  root.name = "Zombie";

  // ── Clone the shared source into an independent skinned instance ─────────────
  const model = skeletonClone(sourceScene);
  model.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = false; }
  });
  root.add(model);

  // Scale to target height, then ground the feet at y≈0 and centre on XZ.
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(model);
  let size = box.getSize(new THREE.Vector3());
  const scale = targetHeight / Math.max(0.001, size.y || targetHeight);
  model.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.y -= box.min.y;
  model.position.z -= center.z;
  model.rotation.y = options.modelYaw ?? Math.PI; // Mixamo faces -Z; turn to +Z forward
  root.updateMatrixWorld(true);

  const visualBox = new THREE.Box3().setFromObject(model);
  const visualSize = visualBox.getSize(new THREE.Vector3());

  // ── Animation mixer + actions ───────────────────────────────────────────────
  const mixer = new THREE.AnimationMixer(model);
  const actions: Record<string, any> = {};

  // Upper-body-only variant of a clip: strips hips/leg rotation tracks AND all
  // position tracks, so it can play LAYERED on top of walk/run — the locomotion
  // clip keeps full ownership of the legs + hips while this drives spine/arms/head.
  // (three.js has no skeleton mask; disjoint track sets is the standard approach.
  // Additive blending is deliberately avoided: Mixamo clips share no rest pose and
  // additive-ing a full attack onto a run is what deforms the mesh.)
  const LOWER_BODY_RE = /^(mixamorigHips|mixamorigLeftUpLeg|mixamorigLeftLeg|mixamorigLeftFoot|mixamorigLeftToe|mixamorigRightUpLeg|mixamorigRightLeg|mixamorigRightFoot|mixamorigRightToe)\./;
  function makeUpperBodyClip(clip) {
    const tracks = clip.tracks.filter(t => !LOWER_BODY_RE.test(t.name) && !t.name.endsWith(".position"));
    if (!tracks.length) return null;
    return new THREE.AnimationClip(clip.name + "_upper", clip.duration, tracks);
  }

  for (const [name, clip] of Object.entries(clips)) {
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    const once = onceStates.has(name);
    action.loop = once ? THREE.LoopOnce : THREE.LoopRepeat;
    action.clampWhenFinished = once;
    action.enabled = true;
    actions[name] = action;
  }
  // Each attack CLIP (attack / attackBite / attackLunge / attackNeck) swings as an
  // upper-body layer over the running legs (see playUpper). Building an *_upper
  // variant for every one lets the melee pick a DIFFERENT swing each hit, so the
  // horde reads as biting/lunging/clawing instead of the same slap on repeat.
  const attackUpperNames: string[] = [];
  for (const [name, clip] of Object.entries(clips)) {
    if (!clip || !name.startsWith("attack")) continue;
    const upperClip = makeUpperBodyClip(clip);
    if (!upperClip) continue;
    const a = mixer.clipAction(upperClip);
    a.loop = THREE.LoopOnce;
    a.clampWhenFinished = false; // must release, or the last frame holds the arms
    actions[name + "Upper"] = a;
    attackUpperNames.push(name + "Upper");
  }

  // ── Procedural turn/lean bones ──────────────────────────────────────────────
  const bone = (n) => model.getObjectByName(n) || null;
  const spine  = bone("mixamorigSpine") || bone("mixamorigSpine1");
  const spine2 = bone("mixamorigSpine2") || bone("mixamorigSpine1");
  const neck   = bone("mixamorigNeck");
  const head   = bone("mixamorigHead");
  const hips     = bone("mixamorigHips");
  const lShldr   = bone("mixamorigLeftShoulder")  || bone("mixamorigLeftArm");
  const rShldr   = bone("mixamorigRightShoulder") || bone("mixamorigRightArm");
  const lFore    = bone("mixamorigLeftForeArm");
  const rFore    = bone("mixamorigRightForeArm");
  const baseModelY = model.position.y; // for the reapply-each-frame vertical bob (no accumulation)

  // ── Per-instance "undead" character — makes a horde read as individuals rather
  // than a marching line. All values are frozen at creation so each zombie keeps a
  // consistent gait; a group gets desynced footfalls, varied cadence and asymmetry.
  const gaitPhase   = Math.random() * Math.PI * 2;   // random clip start → footfalls desync
  const speedJitter = 0.9 + Math.random() * 0.2;     // ±10% personal cadence
  const limpSide    = Math.random() < 0.5 ? 1 : -1;  // which side the gait favours
  const limpAmt     = 0.5 + Math.random() * 0.8;     // how pronounced the limp is
  const lurchFreqA  = 0.7 + Math.random() * 0.5;     // irregular torso lurch, two detuned…
  const lurchFreqB  = 1.7 + Math.random() * 0.9;     // …sines so it never reads mechanical
  const lurchPhase  = Math.random() * Math.PI * 2;
  const armDrift    = Math.random() * Math.PI * 2;   // dangling-arm sway phase
  let armGain = 1;
  let gaitClock     = gaitPhase;                     // advances with stride, drives limp/bob

  // ── State ───────────────────────────────────────────────────────────────────
  let activeName = null;
  let activeAction = null;
  let onceLockUntil = 0;   // while a once-state plays, don't override it
  let elapsed = 0;
  let dead = false;
  let prevAggroed = false;
  let prevAttacking = false;
  let prevHitFlash = 0;
  let hitFlinch = 0;
  // Restore mixer poses before composing offsets, even on unkeyed bones.
  const offsetBones = [...new Set([spine, spine2, neck, head, hips, lShldr, rShldr, lFore, rFore].filter(Boolean))];
  const mixerPose = offsetBones.map(b => b.quaternion.clone());
  // smoothed procedural drivers
  let leanTurn = 0;        // bank into the turn
  let leadTurn = 0;        // head leads the turn
  let hunch = 0;           // forward lean with speed
  let swayPhase = Math.random() * Math.PI * 2;

  const damp = THREE.MathUtils.damp;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const _e = new THREE.Euler();
  const _q = new THREE.Quaternion();

  const LOCO_STATES = new Set(["idle", "walk", "run", "crawl", "runCrawl"]);
  // Weight-normalised base layer (see anim_blend.ts): fadeIn/fadeOut restarted the
  // incoming clip at weight 0, so a quick walk↔run↔idle flip dipped the total
  // below 1 and the T-pose binding bled into the shamble.
  const base = createBlendLayer(THREE);
  function fadeTo(name, fade = 0.22) {
    const action = actions[name] || actions.idle;
    if (!action || name === activeName) return;
    const loop = LOCO_STATES.has(name) && action.loop === THREE.LoopRepeat;
    let fromLoop = false;
    for (const [a] of base.entries()) if (a !== action && a.loop === THREE.LoopRepeat && a !== actions.idle) fromLoop = true;
    // Walk→run keeps the stride phase; a fresh start uses this zombie's own gait
    // phase so a crowd doesn't march in lockstep.
    const startAt = loop && !fromLoop && base.weightOf(action) <= 0
      ? (gaitPhase / (Math.PI * 2)) * action.getClip().duration : undefined;
    base.play(action, { fade, sync: loop && fromLoop, startAt, restart: onceStates.has(name) });
    activeAction = action;
    activeName = name;
  }

  // Native ground speed of each locomotion clip at THIS rig's scale, measured
  // from the planted foot's slide (anim_blend.measureGait). Replaces hard-coded
  // guesses (walk 1.2, run 3.5 m/s) that didn't know the model is scaled to
  // targetHeight — the source of the horde's foot-skate.
  const cacheKey = `${targetHeight}`;
  let nativeSpeed: Record<string, number> = gaitCache.get(clips)?.[cacheKey];
  if (!nativeSpeed) {
    nativeSpeed = {};
    const lFoot = model.getObjectByName("mixamorigLeftFoot");
    const rFoot = model.getObjectByName("mixamorigRightFoot");
    if (lFoot && rFoot) {
      const saved = [];
      model.traverse(o => { if (o.isBone) saved.push([o, o.position.clone(), o.quaternion.clone()]); });
      const scratch = new THREE.AnimationMixer(model);
      for (const name of ["walk", "run", "crawl", "runCrawl"]) {
        if (!clips[name]) continue;
        const g = measureGait(THREE, scratch, clips[name], root, lFoot, rFoot, 36);
        if (g.nativeSpeed > 0.15) nativeSpeed[name] = g.nativeSpeed;
      }
      scratch.stopAllAction();
      scratch.uncacheRoot(model);
      for (const [b, p, q] of saved) { b.position.copy(p); b.quaternion.copy(q); }
      root.updateMatrixWorld(true);
    }
    gaitCache.set(clips, { ...(gaitCache.get(clips) || {}), [cacheKey]: nativeSpeed });
  }

  // Play a one-shot state (scream/death) and lock state selection until it ends.
  // Alive one-shots cap the lock at 1.1s: the intimidation scream must be a snappy
  // beat, and a long/misauthored clip must never leave the zombie planted forever
  // (the AI brain holds the mover while this lock is up).
  function playOnce(name, fade = 0.16) {
    if (!actions[name]) return;
    fadeTo(name, fade);
    const dur = actions[name].getClip().duration;
    const lock = (name === "death" || name === "dying") ? dur - fade : Math.min(dur, 1.1);
    actions[name].timeScale = name === "death" || name === "dying" ? 1 : dur / Math.max(0.1, lock);
    onceLockUntil = elapsed + lock;
  }

  // Upper-body one-shot layered OVER the current locomotion action (attack swings).
  // Does NOT touch activeAction/onceLockUntil, so the legs keep running the walk/run
  // cycle at full weight — no more frozen-legs glide when attacking mid-chase.
  let upperAction = null;
  let upperUntil = 0, swingStart = 0, swingDuration = 1;
  const UPPER_SWING_WEIGHT = 3;
  const UPPER_SWING_DUR = 0.5; // compress the (long, slow-windup) Mixamo attack clip
                               // into a snappy swing matching the 0.55s melee cadence
  function playUpper(name, fade = 0.08) {
    const a = actions[name];
    if (!a) return false;
    const dur = a.getClip().duration;
    a.reset();
    a.timeScale = Math.max(1, dur / UPPER_SWING_DUR);
    // Overlay on the upper body, whose tracks the locomotion clip also drives at
    // weight 1. PropertyMixer normalises that sum, so at weight 1 the swing only
    // ever reached 50% — a half-hearted slap. At 3 it peaks at 75% while the legs
    // (not in this clip) keep the full run cycle. fadeIn/fadeOut scale this weight.
    a.setEffectiveWeight(UPPER_SWING_WEIGHT);
    a.fadeIn(fade);
    a.play();
    upperAction = a;
    swingStart = elapsed;
    swingDuration = Math.min(dur, UPPER_SWING_DUR);
    upperUntil = elapsed + swingDuration;
    return true;
  }

  function setDead(v = true) {
    if (!v) {
      dead = false;
      onceLockUntil = 0;
      elapsed = 0;
      prevAggroed = false;
      leanTurn = 0;
      leadTurn = 0;
      hunch = 0;
      upperAction = null;
      upperUntil = 0;
      prevAttacking = false;
      mixer.stopAllAction();
      base.clear();
      activeName = null;
      activeAction = null;
      prevHitFlash = 0;
      hitFlinch = 0;
      if (actions.idle) fadeTo("idle", 0);
      return;
    }
    if (dead) return;
    dead = true;
    if (upperAction) upperAction.stop();
    upperAction = null;
    const d = actions.death ? "death" : (actions.dying ? "dying" : null);
    if (d) { fadeTo(d, 0.12); onceLockUntil = Infinity; }
  }

  // Compose a small additive offset onto a bone the mixer just wrote (no accumulation
  // because the clip rewrites the bone every frame).
  function addBoneOffset(b, rx, ry, rz) {
    if (!b) return;
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    b.quaternion.multiply(_q);
  }

  function update(dt, enemyRef) {
    offsetBones.forEach((b, i) => b.quaternion.copy(mixerPose[i]));
    if (dt > 0.1) dt = 0.1;
    elapsed += dt;

    const alive       = enemyRef ? enemyRef.alive !== false : true;
    const visualSpeed = enemyRef?.visualSpeed || 0;
    const visualTurn  = enemyRef?.visualTurn  || 0;
    const isAttacking = !!enemyRef?.isAttacking;
    const aggroed     = !!enemyRef?.aggroed;
    const crawling    = !!enemyRef?.crawling;

    // ── Death ──────────────────────────────────────────────────────────────
    if (!alive && !dead) setDead();
    if (dead) { base.update(dt); mixer.update(dt); offsetBones.forEach((b, i) => mixerPose[i].copy(b.quaternion)); model.position.y = baseModelY; return; }

    const hitFlash = enemyRef?.hitFlash || 0;
    if (hitFlash > prevHitFlash + 0.05) hitFlinch = Math.min(0.22, hitFlinch + 0.16);
    prevHitFlash = hitFlash;
    hitFlinch = damp(hitFlinch, 0, 12, dt);

    // ── Scream on first aggro (full-body one-shot; the AI brain reads the
    // exposed lock below and holds position, so the plant reads as intended) ──
    if (aggroed && !prevAggroed && actions.scream) playOnce("scream", 0.18);
    prevAggroed = aggroed;
    // Expose the full-body lock so updateZombieCombatState can stop the mover
    // while the scream (or any full-body one-shot) plays — no more scream-slide.
    if (enemyRef) enemyRef.zombieAnimLocked = elapsed < onceLockUntil;

    // ── Attack: upper-body swing layered over the running legs ──────────────
    // Edge-triggered on each melee wind-up so EVERY hit gets a visible swing —
    // this doubles as the "running melee": the legs keep the run cycle while the
    // arms lash out. (isAttacking pulses per wind-up; see the zref adapter.)
    if (isAttacking && !prevAttacking) {
      // Randomise the swing so consecutive hits vary (bite / lunge / neck-bite /
      // claw) instead of repeating one clip — the main reason the melee read "lame".
      const pick = attackUpperNames.includes(enemyRef?.attackVariant) ? enemyRef.attackVariant : attackUpperNames.length
        ? attackUpperNames[(Math.random() * attackUpperNames.length) | 0]
        : "attackUpper";
      if (!playUpper(pick, 0.08) && actions.attack && elapsed >= onceLockUntil) {
        playOnce("attack", 0.14); // fallback if the upper clip failed to build
      }
    }
    prevAttacking = isAttacking;
    // Release the layer once the swing ends (fade the arms back to locomotion).
    if (upperAction && elapsed >= upperUntil) {
      upperAction.fadeOut(0.14);
      upperAction = null;
    }

    // ── Locomotion state (only when not locked in a one-shot) ───────────────
    if (elapsed >= onceLockUntil) {
      let want;
      // The AI brain drives an explicit walk/run/idle state so the creature can commit
      // to a sprint-charge or a heavy shamble regardless of the instantaneous speed
      // sample. Fall back to speed thresholds if no state is supplied.
      const loco = enemyRef?.locoState;
      if (crawling) want = visualSpeed > 1.0 && actions.runCrawl ? "runCrawl" : "crawl";
      else if (visualSpeed < 0.08) want = "idle";
      else if (loco === "run" && actions.run) want = "run";
      else if (loco === "walk" && actions.walk) want = "walk";
      else if (loco === "idle") want = "idle";
      else if (visualSpeed > 1.2 && actions.run) want = "run";
      else if (visualSpeed > 0.25 && actions.walk) want = "walk";
      else want = "idle";
      // The shamble loop only covers ~0.5 m/s; a zombie prowling or staggering faster
      // than it can step would skate, so it jogs (slowly) on the run loop instead.
      if (want === "walk" && actions.run && nativeSpeed.walk && nativeSpeed.run
        && visualSpeed > nativeSpeed.walk * (activeName === "run" ? 1.6 : 2.0)) want = "run";
      if (!actions[want]) want = "idle";
      fadeTo(want, 0.18);
    }

    // Scale animation playback speed to match actual movement speed.
    if (activeAction && LOCO_STATES.has(activeName)) {
      const baseSpeed = nativeSpeed[activeName] || (activeName === "run" ? 3.5 : activeName === "walk" ? 1.2 : 1.0);
      // Match stride to travel (no foot-sliding) then apply this zombie's personal
      // cadence jitter so identical-speed shamblers still differ. Idle keeps a tiny
      // breathing jitter rather than a dead-constant loop.
      activeAction.timeScale = activeName === "idle" ? speedJitter
        : clamp(visualSpeed / Math.max(0.001, baseSpeed), 0, 2.6); // past this the legs blur; accept some skate instead
    }

    base.update(dt);
    mixer.update(dt);
    offsetBones.forEach((b, i) => mixerPose[i].copy(b.quaternion));

    // ── Procedural, non-robotic turning (applied AFTER the mixer) ────────────
    // Bank + lead into the turn, hunch forward with speed, idle weight-shift.
    const speedN = clamp(visualSpeed / 6.5, 0, 1);
    leanTurn = damp(leanTurn, clamp(visualTurn * 0.12, -0.45, 0.45), 5, dt);
    leadTurn = damp(leadTurn, clamp(visualTurn * 0.16, -0.55, 0.55), 7, dt);
    hunch    = damp(hunch, speedN * 0.18, 3, dt);
    swayPhase += dt * (0.8 + speedN * 1.6);
    // Irregular torso lurch: two detuned sines instead of one clean sinusoid so the
    // shamble never reads mechanical.
    const lurch = Math.sin(swayPhase * lurchFreqA + lurchPhase) * 0.6
                + Math.sin(swayPhase * lurchFreqB + lurchPhase * 1.7) * 0.4;
    const phaseAttack = upperAction && !crawling ? (elapsed-swingStart)/swingDuration : 1;
    const load = Math.sin(Math.PI * Math.min(1, phaseAttack/.3));
    const strike = Math.sin(Math.PI * Math.max(0, (phaseAttack-.2)/.8)) ** 2;
    const drive = .14*strike - .075*load;
    const sway = lurch * (0.03 + speedN * 0.03) + limpSide * (.12*strike - .08*load);

    // gaitClock advances with actual stride so the limp/bob lock to footfalls.
    const cycle = activeAction?.getClip().duration || 1;
    if (activeAction && activeName !== "idle" && LOCO_STATES.has(activeName)) {
      const phase = activeAction.time / cycle * Math.PI * 2;
      gaitClock += Math.atan2(Math.sin(phase-gaitClock), Math.cos(phase-gaitClock));
    } else gaitClock += dt * 1.4 * speedJitter;
    const step  = Math.sin(gaitClock);            // one cycle ≈ one stride pair
    const limp  = (0.5 - 0.5 * Math.cos(gaitClock * 2)) * speedN * limpAmt; // per-step dip weight

    // spine: bank into turn (roll) + hunch forward (pitch) + lazy sway (yaw)
    addBoneOffset(spine,  hunch * 0.5, sway * 0.5, leanTurn * 0.5 + limpSide * limp * 0.05);
    addBoneOffset(spine2, hunch * 0.5 + drive - hitFlinch, sway, leanTurn * 0.6 + limpSide * limp * 0.06);
    // neck + head: lead the turn (head commits before the body) and counter the hunch,
    // plus a loose head loll driven by the stride so it bobs organically.
    addBoneOffset(neck, -drive * .55 - hunch * 0.3, leadTurn * 0.5, leanTurn * 0.25 + step * speedN * 0.03);
    addBoneOffset(head, -hunch * 0.4 + step * speedN * 0.04, leadTurn * 0.6, -leanTurn * 0.2 + limpSide * limp * 0.04);
    // hips: asymmetric limp roll — the body drops toward the favoured side each stride.
    addBoneOffset(hips, 0, 0, limpSide * limp * 0.08);
    // dangling arms: undead arms hang and swing loosely, damped hard while the attack
    // layer owns the arms so we never fight the swing.
    armGain += ((upperAction ? .15 : 1) - armGain) * -Math.expm1(-dt * (upperAction ? 32 : 16));
    const armSwing = Math.sin(gaitClock + armDrift) * (0.05 + speedN * 0.12) * armGain;
    const armHang  = (0.15 + speedN * 0.1) * armGain; // shoulders slump forward
    addBoneOffset(lShldr,  armHang * 0.4, 0,  armSwing);
    addBoneOffset(rShldr,  armHang * 0.4, 0, -armSwing);
    addBoneOffset(lFore,   armHang + Math.sin(gaitClock * 1.3 + armDrift) * 0.06 * armGain, 0, 0);
    addBoneOffset(rFore,   armHang + Math.sin(gaitClock * 1.3 + armDrift + 1.1) * 0.06 * armGain, 0, 0);
    // subtle per-step vertical bob (reapplied from the captured base → no drift).
    model.position.y = baseModelY + (step * 0.012 - limp * 0.02) * speedN;
  }

  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    // Clones share geometry/materials with the cache; only skeleton buffers belong
    // to this instance. Disposing shared assets causes reuploads for the horde.
    const skeletons = new Set<any>();
    model.traverse(o => { if (o.isSkinnedMesh) skeletons.add(o.skeleton); });
    skeletons.forEach(s => s.dispose());
  }

  // initial pose
  if (actions.idle) fadeTo("idle", 0);

  return {
    root, model, mixer, actions, update, playOnce, setDead, dispose,
    visualSize, scale,
    // diagnostics hook
    _diag: () => ({ activeName, leanTurn, leadTurn, hunch, dead, elapsed, onceLockUntil, nativeSpeed, stack: base.describe() }),
  };
}
