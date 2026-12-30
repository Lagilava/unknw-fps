// Zombie enemy character — a skinned Mixamo model driven by an AnimationMixer with
// smooth cross-faded state transitions and a layer of procedural, non-robotic turning.
//
// createZombieCharacter(...) returns { root, update(dt, enemyRef), playOnce, setDead, dispose }, the same contract
// as storm_warden.ts, and update reads the live enemy directly.
//
// Its first clips (idle, walk, run, scream, crawl, runCrawl, dying, death) are Mixamo's. Its own runs, walks, blows, leap
// and ways of getting up are animated in Blender (zombie_motion.ts), and each zombie is dealt a strain that says which of
// them are its own. Weight, aiming and the reaction to every hit are solved on top in zombie_body.ts.

import { createBlendLayer, measureGait } from "./anim_blend";
import { createZombieBody } from "./zombie_body";
import { gripAt, HOLDS } from "./zombie_hold";
import { dealStrain, STRAINS, type ZombieMoves } from "./zombie_motion";

// Measured clip ground speeds, shared by every zombie built from the same clip set.
const gaitCache = new WeakMap<object, Record<string, Record<string, number>>>();

/** Both falls are captured a little slow for a game; this is as fast as they go before they look sped up. */
const DEATH_SPEED = 1.3;
const RISE_SECONDS = 1.55;
/** Blows in which the clip owns the whole body: in the air, on the ground, or on all fours. */
const OWN_BODY = new Set(["pounce", "pounceMiss", "climb", "climbMiss", "lowClaw", "lowClawLeft"]);
/** Lies there, heaves itself half up, sags, and gets to its feet. 0 is on the ground, 1 is standing. */
const riseCurve = (u: number) => {
  const s = (a: number, b: number) => { const c = Math.max(0, Math.min(1, (u - a) / (b - a))); return c * c * (3 - 2 * c); };
  return s(.06, .42) * .5 - s(.4, .55) * .07 + s(.52, 1) * .57;
};
/** Seconds from the shot until the body lies still. */
export const ZOMBIE_FALL_SECONDS = 2.5;

export function createZombieCharacter(THREE: any, sourceScene: any, clips: any, skeletonClone: any, options: any = {}) {
  const targetHeight = options.targetHeight || 1.8;
  const onceStates = options.onceStates || new Set(["scream", "dying", "death"]);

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

  for (const [name, clip] of Object.entries(clips)) {
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    const once = onceStates.has(name);
    action.loop = once ? THREE.LoopOnce : THREE.LoopRepeat;
    action.clampWhenFinished = once;
    action.enabled = true;
    actions[name] = action;
  }
  // The Blender moves are fitted to a body only when it first makes them: there are many, and each zombie uses a few.
  const moves: ZombieMoves = options.moves || {};
  const has = (name: string) => !!(actions[name] || moves[name]);
  function ready(name: string) {
    if (actions[name] || !moves[name]) return actions[name];
    const a = mixer.clipAction(moves[name].clip);
    a.loop = moves[name].loop ? THREE.LoopRepeat : THREE.LoopOnce; a.clampWhenFinished = !moves[name].loop; a.enabled = true;
    return actions[name] = a;
  }
  let strain = STRAINS[0], lastBlow = "";
  function setStrain(i: number) { strain = STRAINS[i] || STRAINS[0]; }
  const part = (role: "chase" | "prowl" | "idle", stock: string) => has(strain[role]) ? strain[role] : stock;
  const pick = (from: string[]) => from[Math.floor(Math.random() * from.length)];
  const body = createZombieBody(THREE, root, model);
  // What it hangs on to, in the world: its head, right wrist and left wrist, and how firmly.
  const grips = [0, 1, 2].map(() => ({ at: new THREE.Vector3(), weight: 0 })), GRIP = { Head: 0, RightHand: 1, LeftHand: 2 };
  const onBone = [0, 0, 0], gripTmp = new THREE.Vector3(), boneTurn = new THREE.Quaternion(), boneSize = new THREE.Vector3();
  function takeHold(track: any, time: number, victim: any) {
    for (const g of grips) g.weight = 0;
    for (const g of track.grips) {
      const w = gripAt(onBone, g, time, track.fps), to = grips[GRIP[g.part]], bone = victim[g.bone];
      if (w <= to.weight || !bone) continue;
      bone.matrixWorld.decompose(gripTmp, boneTurn, boneSize);
      to.weight = w; to.at.fromArray(onBone).applyQuaternion(boneTurn).add(gripTmp);
    }
    return grips;
  }
  const home = model.position.clone();
  const gaitPhase = Math.random() * Math.PI * 2;   // random clip start, so footfalls never line up in a crowd
  const speedJitter = 0.9 + Math.random() * 0.2;   // ±10% personal cadence
  let gaitClock = gaitPhase;                       // radians through the stride

  // ── State ───────────────────────────────────────────────────────────────────
  let activeName = null;
  let activeAction = null;
  let onceLockUntil = 0;   // while a once-state plays, don't override it
  let elapsed = 0;
  let dead = false;
  let prevAggroed = false;
  let blowName = "", striking = 0, slammed = false;
  let prevHitFlash = 0;
  let hitSerial = 0, lastSpeed = 0, accel = 0;
  // The fall: how fast the body was travelling when it died, and how hard the last shot hit.
  let deadFor = 0, slideX = 0, slideZ = 0, spin = 0;
  // Getting up: a fall played backwards, by hand, so it can struggle.
  let rising = null, riseTime = 0, risen = false;
  const facing = model.rotation.y;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
  const LOCO_STATES = new Set(["idle", "walk", "run", "crawl", "runCrawl", ...Object.keys(moves).filter(n => moves[n].loop)]);
  const STILL = new Set(["idle", ...STRAINS.map(s => s.idle)]);
  // Weight-normalised base layer (see anim_blend.ts): fadeIn/fadeOut restarted the
  // incoming clip at weight 0, so a quick walk↔run↔idle flip dipped the total
  // below 1 and the T-pose binding bled into the shamble.
  const base = createBlendLayer(THREE);
  function fadeTo(name, fade = 0.22) {
    const action = ready(name) || actions.idle;
    if (!action || name === activeName) return;
    const loop = LOCO_STATES.has(name) && action.loop === THREE.LoopRepeat;
    let fromLoop = false;
    for (const [a] of base.entries()) if (a !== action && a.loop === THREE.LoopRepeat && !STILL.has(a.getClip().name)) fromLoop = true;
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

  for (const [name, m] of Object.entries(moves)) if (m.loop) nativeSpeed[name] = m.speed * scale;

  // Play a one-shot state (scream/death) and lock state selection until it ends.
  // Alive one-shots cap the lock at 1.1s: the intimidation scream must be a snappy
  // beat, and a long/misauthored clip must never leave the zombie planted forever
  // (the AI brain holds the mover while this lock is up).
  function playOnce(name, fade = 0.16) {
    if (!ready(name)) return;
    fadeTo(name, fade);
    const dur = actions[name].getClip().duration;
    if (name === "scream") {
      // The clip breathes in and settles for longer than it screams: play only the scream, at its own speed.
      actions[name].time = dur * .26;
      actions[name].timeScale = dur * .44 / 1.1;
      onceLockUntil = elapsed + 1.1;
      return;
    }
    const lock = moves[name] ? dur : Math.min(dur, 1.1);
    actions[name].timeScale = dur / Math.max(0.1, lock);
    onceLockUntil = elapsed + lock;
  }

  function setDead(v = true, enemyRef: any = null) {
    if (!v) {
      dead = false;
      onceLockUntil = 0;
      elapsed = 0;
      prevAggroed = false;
      blowName = ""; striking = 0; setStrain(dealStrain());
      mixer.stopAllAction();
      base.clear();
      activeName = null;
      activeAction = null;
      prevHitFlash = 0;
      hitSerial = lastSpeed = accel = deadFor = slideX = slideZ = spin = 0;
      rising = null; risen = false; model.rotation.y = facing;
      model.position.copy(home);
      body.reset();
      if (actions.idle) fadeTo("idle", 0);
      return;
    }
    if (dead) return;
    dead = true; rising = null;
    deadFor = 0;
    // A head shot or a heavy round in the front throws it on its back. Shot from behind, or simply worn down, it
    // goes to its knees and pitches forward.
    const blow = feel(enemyRef);
    const thrown = blow ? blow.z < .1 && (enemyRef.hitHigh || blow.power > 1.2 || Math.random() < .45) : Math.random() < .5;
    let name = (thrown ? actions.death : actions.dying) ? (thrown ? "death" : "dying") : actions.death ? "death" : "dying";
    // Running, the legs can also simply go from under it.
    if (has("swept") && (enemyRef?.visualSpeed || 0) > 2 && !strain.low && (blow && blow.atY < .85 || Math.random() < .3)) name = "swept";
    if (!ready(name)) return;
    const activeWasLow = activeName === "scuttle";
    fadeTo(name, strain.low ? .3 : .2);
    // Straight into the fall: both clips begin by standing there.
    actions[name].time = strain.low && activeWasLow ? actions[name].getClip().duration * .42 : Math.min(.24, actions[name].getClip().duration * .1);   // already down on all fours: only the end of it
    actions[name].timeScale = name === "swept" ? 1 : DEATH_SPEED;
    onceLockUntil = Infinity;
    // It keeps going the way it was going, and the shot pushes.
    const run = Math.min(4.5, enemyRef?.visualSpeed || 0) * (name === "dying" ? .62 : .3), push = blow ? blow.power * .9 : 0;
    slideX = blow ? blow.x * push : 0;
    slideZ = -run - (blow ? blow.z * push : 0);
    // A round off centre turns it as it goes down.
    spin = blow ? clamp(blow.z * blow.atX * 9 + blow.x * 1.6, -2.4, 2.4) * blow.power : 0;
    if (blow) body.hurt(blow.x, blow.z, blow.power * 1.3, blow.atX, blow.atY);
  }

  /** The last shot in the body's own frame: x to its right, z the way it faces. */
  function feel(e) {
    if (!e || !(e.hitSerial > 0) || !e.mesh) return null;
    const c = Math.cos(e.mesh.rotation.y), s = Math.sin(e.mesh.rotation.y), dx = e.hitDirX || 0, dz = e.hitDirZ || 0, ox = e.hitX || 0, oz = e.hitZ || 0;
    return { x: dx * c - dz * s, z: -(dx * s + dz * c), power: clamp(e.hitPower || 1, .3, 2), atX: clamp(ox * c - oz * s, -.4, .4), atY: e.hitHigh ? 1.75 : e.hitY ?? 1.25 };
  }

  function update(dt, enemyRef) {
    body.restore();
    if (dt > 0.1) dt = 0.1;
    elapsed += dt;

    const alive       = enemyRef ? enemyRef.alive !== false : true;
    const visualSpeed = enemyRef?.visualSpeed || 0;
    const strike      = enemyRef?.strike;            // { name, time }: the game keeps the clock, so the blow lands with the damage
    const aggroed     = !!enemyRef?.aggroed;
    const crawling    = !!enemyRef?.crawling;

    // ── Death ──────────────────────────────────────────────────────────────
    if (!alive && !dead) setDead(true, enemyRef);
    if (dead) {
      deadFor += dt;
      base.update(dt); mixer.update(dt); body.save();
      if (deadFor < 1.2) {
        const k = Math.exp(-4.6 * dt), travel = (1 - k) / 4.6;
        model.position.x += slideX * travel; model.position.z += slideZ * travel;
        model.rotation.y += spin * travel;
        slideX *= k; slideZ *= k; spin *= k;
        body.dying(dt, 1 - deadFor / 1.2);
      }
      return;
    }

    // ── Shots ──────────────────────────────────────────────────────────────
    const hitFlash = enemyRef?.hitFlash || 0, serial = enemyRef?.hitSerial || 0;
    if (serial !== hitSerial) {
      const b = feel(enemyRef);
      if (b) body.hurt(b.x, b.z, b.power, b.atX, b.atY);
    } else if (hitFlash > prevHitFlash + 0.05) {
      body.hurt((Math.random() - .5) * .6, -.8, .7, (Math.random() - .5) * .4, 1.3);   // a guest only knows that it was hit
    }
    hitSerial = serial;
    prevHitFlash = hitFlash;

    // ── Up off the ground, once, when it joins a wave ──────────────────────
    if (enemyRef?.enters) {
      enemyRef.enters = false;
      const own = pick(strain.rises);
      const name = has(own) && Math.random() < .8 ? own : actions.dying && (Math.random() < .6 || !actions.death) ? "dying" : "death";
      if (moves[name]) { fadeTo(name, 0); activeAction.timeScale = 1; risen = true; body.cue("rise"); onceLockUntil = elapsed + moves[name].seconds; }
      else if (actions[name]) {
        fadeTo(name, 0); rising = actions[name]; riseTime = 0; risen = true;
        body.cue("rise"); rising.timeScale = 0; onceLockUntil = elapsed + RISE_SECONDS;
      }
    }
    if (rising) {
      riseTime += dt;
      const u = Math.min(1, riseTime / RISE_SECONDS);
      rising.time = rising.getClip().duration * (.9 - .82 * riseCurve(u));
      if (u >= 1) rising = null;
    }

    // ── Scream on first aggro (full-body one-shot; the AI brain reads the
    // exposed lock below and holds position, so the plant reads as intended) ──
    if (elapsed >= onceLockUntil) {
      if (aggroed && !prevAggroed && !strike && !(risen && Math.random() < .5)) {
        const call = has(strain.chase) && strain.chase !== "run" || moves.roar ? pick(strain.notice) : "scream";
        if (call && has(call)) { playOnce(call, .18); body.cue("scream"); }
      }
      prevAggroed = aggroed;
    }
    // Expose the full-body lock so updateZombieCombatState can stop the mover
    // while the scream (or any full-body one-shot) plays — no more scream-slide.
    if (enemyRef) enemyRef.zombieAnimLocked = elapsed < onceLockUntil;

    // ── Blows ───────────────────────────────────────────────────────────────
    const swinging = strike && !crawling && ready(strike.name) ? strike.name : "";
    if (swinging) {
      if (blowName && swinging === blowName + "Miss") { activeName = ""; fadeTo(swinging, .05); slammed = false; }    // it met nobody: the same blow, carried on to the floor
      else if (blowName !== swinging || strike.time < .02 && activeAction.time > .1) {
        activeName = ""; onceLockUntil = Math.min(onceLockUntil, elapsed);
        fadeTo(swinging, .12); slammed = false; body.cue(swinging === "pounce" ? "leap" : "swing");
      }
      actions[swinging].time = Math.min(strike.time, actions[swinging].getClip().duration); actions[swinging].timeScale = 0;
      if (!slammed && swinging.endsWith("Miss") && strike.time >= moves[swinging].hits[0]) { slammed = true; body.cue("slam"); }
    }
    blowName = swinging;
    striking = damp(striking, swinging ? 1 : 0, 14, dt);

    // ── Locomotion state (only when not locked in a one-shot) ───────────────
    if (elapsed >= onceLockUntil && !swinging) {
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
      const prowl = nativeSpeed[part("prowl", "walk")];
      if (want === "walk" && actions.run && prowl && visualSpeed > prowl * (activeName === part("chase", "run") ? 1.8 : 2.2)) want = "run";
      if (want === "idle") want = part("idle", "idle");
      else if (want === "walk") want = part("prowl", "walk");
      else if (want === "run") want = part("chase", "run");
      if (!has(want)) want = "idle";
      fadeTo(want, .22);
    }

    // Scale animation playback speed to match actual movement speed.
    if (activeAction && LOCO_STATES.has(activeName)) {
      const baseSpeed = nativeSpeed[activeName] || (activeName === "run" ? 3.5 : activeName === "walk" ? 1.2 : 1.0);
      // Match stride to travel (no foot-sliding) then apply this zombie's personal
      // cadence jitter so identical-speed shamblers still differ. Idle keeps a tiny
      // breathing jitter rather than a dead-constant loop.
      activeAction.timeScale = STILL.has(activeName) ? speedJitter
        : clamp(visualSpeed / Math.max(0.001, baseSpeed), 0, 2.6); // past this the legs blur; accept some skate instead
    }

    base.update(dt);
    mixer.update(dt);
    body.save();

    // Where in the stride it is: the hips and shoulders work to the feet, not to a clock.
    const cycle = activeAction?.getClip().duration || 1;
    if (activeAction && !STILL.has(activeName) && LOCO_STATES.has(activeName)) gaitClock = activeAction.time / cycle * Math.PI * 2;
    else gaitClock += dt * 1.4 * speedJitter;
    accel = damp(accel, dt > 0 ? (visualSpeed - lastSpeed) / dt : 0, 9, dt);
    lastSpeed = visualSpeed;
    let distance = 60, bearing = 0;
    const mesh = enemyRef?.mesh;
    if (mesh && Number.isFinite(enemyRef.goalX)) {
      const tx = enemyRef.goalX - mesh.position.x, tz = enemyRef.goalZ - mesh.position.z, c = Math.cos(mesh.rotation.y), s = Math.sin(mesh.rotation.y);
      distance = Math.hypot(tx, tz);
      bearing = Math.atan2(-(tx * c - tz * s), -(tx * s + tz * c));
    }
    const track = swinging && moves[swinging]?.hold, victim = track && enemyRef.victim;       // the joints of whoever it has hold of
    body.update(dt, {
      grips: victim ? takeHold(track, strike.time, victim) : undefined,
      distance, bearing, targetHeight: 1.5, hunting: aggroed, speed: visualSpeed, accel, turn: enemyRef?.visualTurn || 0,
      stride: clamp(visualSpeed / 4, 0, 1), crawling: crawling || activeName === "scuttle" || OWN_BODY.has(swinging), busy: elapsed < onceLockUntil, striking,
      wounds: enemyRef?.maxHp > 0 ? clamp(1 - (enemyRef.hp / enemyRef.maxHp) / .45, 0, 1) : 0,
    }, gaitClock);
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

  /** A blow for the game to time: its name and when it lands. Never the same twice running. Null without the Blender moves. */
  /** `barred`: somebody has hold of you already, or just had, or it could not get round to its place. */
  function chooseBlow(leap = false, barred = false) {
    const from = leap ? ["pounce"] : strain.blows.filter(n => n !== lastBlow && moves[n] && !(barred && HOLDS[n])), name = pick(from), m = moves[name];
    if (!m) return null;
    lastBlow = name;
    return { name, time: 0, hits: m.hits, seconds: m.seconds, landed: 0 };
  }

  /** The blow found nobody. A heavy one then goes on to the floor and has to be picked up again. */
  function missed(strike) {
    const m = moves[strike.name + "Miss"];
    if (m) { strike.name += "Miss"; strike.seconds = m.seconds; }
  }

  // initial pose
  setStrain(dealStrain());
  if (actions.idle) fadeTo("idle", 0);

  return {
    /** Stops where it is and lifts its head. The strains that run on all fours come up onto their feet for it. */
    lift() { if (dead || !has("lift")) return; playOnce("lift", .16); body.cue("lift"); },
    perform: body.perform, holdOf: (name: string) => moves[name]?.hold, roomOf: (name: string) => moves[name]?.room, jaw: model.getObjectByName("mixamorigJawUp"), chooseBlow, missed, setStrain,
    get strain() { return strain; }, get prowlSpeed() { return nativeSpeed[part("prowl", "walk")]; }, get strainIndex() { return STRAINS.indexOf(strain); },
    root, model, mixer, actions, update, playOnce, setDead, dispose,
    visualSize, scale,
    // diagnostics hook
    _diag: () => ({ activeName, strain: strain.name, dead, body: body._diag(), elapsed, onceLockUntil, nativeSpeed, stack: base.describe() }),
  };
}
