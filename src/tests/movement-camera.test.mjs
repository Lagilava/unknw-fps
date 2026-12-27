import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import { transformSync } from 'esbuild';

// Runs the game's own camera code (boom, weight, framing, recoil) on a bare rig, without a browser.
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const source = read('../three_fps_game.ts');
const cut = (from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start + from.length);
  assert.ok(start > 0 && end > start, `not found: ${from}`);
  return source.slice(start, end);
};
const strip = code => transformSync(code, { loader: 'ts' }).code;
const module = path => strip(read(path)).replace(/export (?=const|function)/g, '').replace(/^export \{[^}]*\};?$/gm, '');
const code = [
  cut('  function clamp01(value) {', '  function pickSprint') ,
  cut('  function smootherstep01', '  function angleDelta'),
  cut('  const CAMERA_FEEL', '  function applyEnemyHitFeedback'),
  cut('  /** Turns of the boom', '  // ── Blackout-wave cutscene'),
  cut('  /** Aiming looks down', '  // ── Interact prompt pill'),
].map(strip).join('\n') + module('../modules/recoil_feel.ts') + module('../modules/weapon_sights.ts');

function rig({ wall = () => false, aimView = 'shoulder' } = {}) {
  const yaw = new THREE.Group(), pitch = new THREE.Group(), camera = new THREE.PerspectiveCamera(63, 16 / 9, .1, 480);
  yaw.rotation.order = 'YXZ'; yaw.position.y = 1.65; yaw.add(pitch); pitch.add(camera);
  const state = {
    THREE, Math, Number, yaw, pitch, camera, window: {}, performance: { now: () => 0 },
    game: { state: 'playing' }, player: { grounded: true, velX: 0, velZ: 0, speed: 3.5, sprintSpeed: 7.56, jumpVel: 0 },
    thirdPerson: { enabled: true, ready: true, lastMove: { sprinting: false }, switchPulse: 0 },
    mouse: { aiming: false }, keys: new Set(), gunState: { reloadTimer: 0 }, cutscene: { active: false }, moves: { low: false, rolling: false, drop: 0 },
    currentGun: 'rifle', GUNS: { RIFLE: 'rifle', SNIPER: 'sniper', SHOTGUN: 'shotgun', SMG: 'smg' },
    GUN_SPECS: { rifle: { adsInSpeed: 12, adsOutSpeed: 12, adsFov: 60 } },
    AIM_PROFILES: { rifle: { view: [.56, .03, .74] } }, prefs: { camShoulder: 100, camDistance: 100, aimView },
    flameEquipped: () => false, aimingGun: () => 'rifle', devVal: (_group, _key, value) => value, cinematicState: { enabled: false }, wantsFinish: () => false, userFovOffset: 0,
    getWeaponAdsFov: v => v, adsLookScale: 1, aimPose: { on: false, p: new THREE.Vector3(), q: new THREE.Quaternion() }, cameraMotionScale: 1, hud: {}, cinematicPass: null, crosshair: { recoilX: 0, recoilY: 0, kick: 0 },
    shouldUseFirstPersonAdsView: () => false, unifiedFirstPersonBodyActive: () => false,
    applyViewModeVisibility() {}, updateAimSight() {}, scopedRange: () => 0, tiltRig() {},
    PLAYER_H: 1.65, THIRD_PERSON_CAMERA_HEIGHT: -.86, THIRD_PERSON_SHOULDER_X: .36, THIRD_PERSON_SHOULDER_Y: -.52,
    THIRD_PERSON_DISTANCE: 1.34, THIRD_PERSON_CAMERA_CLEARANCE: .34,
    thirdPersonForwardTmp: new THREE.Vector3(), thirdPersonRightTmp: new THREE.Vector3(), thirdPersonCameraLocalTmp: new THREE.Vector3(),
    thirdPersonCameraWorldTmp: new THREE.Vector3(), thirdPersonCameraSolvedTmp: new THREE.Vector3(),
    wallAtWorldRadius: (x, z) => wall(x, z), nearestPropDistanceAhead: () => Infinity,
    firstWallHitDistance(origin, dir, reach) {
      for (let d = 0; d <= reach; d += .02) if (wall(origin.x + dir.x * d, origin.z + dir.z * d)) return d;
      return Infinity;
    },
  };
  vm.createContext(state);
  vm.runInContext(code + '\n;this.fx = cameraFX; this.view = viewState; this.feel = CAMERA_FEEL;', state);
  state.run = (seconds, each = () => {}, fps = 60) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) { each(1 / fps, i); state.updateCameraFX(1 / fps); }
  };
  return state;
}

test('the view never turns by itself while running, turning or stopping', () => {
  for (const fps of [30, 60, 144]) {
    const s = rig();
    s.run(3, (dt, i) => {
      s.thirdPerson.lastMove.sprinting = i > fps;
      s.player.velZ = i > fps * 2 ? 0 : -7.56;
      s.yaw.rotation.y += .02;
      assert.ok(Math.abs(s.camera.rotation.x) < 1e-9 && Math.abs(s.camera.rotation.y) < 1e-9);
    }, fps);
  }
});

test('the camera is left behind on a start, runs on after a stop, and settles', () => {
  const s = rig();
  s.run(1); const rest = s.camera.position.z;
  s.player.velZ = -3.5; s.run(.1);
  assert.ok(s.camera.position.z > rest + .06, 'trails the start');
  s.run(3); const cruise = s.camera.position.z;
  s.player.velZ = 0; s.run(.1);
  assert.ok(s.camera.position.z < cruise - .06, 'runs on into the stop');
  s.run(3); assert.ok(Math.abs(s.camera.position.z - rest) < .01);
});

test('sprinting sits lower and further back', () => {
  const s = rig(); s.run(1); const { y, z } = s.camera.position.clone();
  s.thirdPerson.lastMove.sprinting = true; s.player.velZ = -7.56; s.run(3);
  assert.ok(s.camera.position.y < y - .1); assert.ok(s.camera.position.z > z + .2);
});

test('looking up brings the camera closer, looking down lets it out', () => {
  const s = rig(); s.run(1); const z = s.camera.position.z;
  s.pitch.rotation.x = 1; s.run(1); assert.ok(s.camera.position.z < z - .15);
  s.pitch.rotation.x = -1; s.run(1); assert.ok(s.camera.position.z > z + .15);
});

test('the shoulder swap crosses over smoothly', () => {
  const s = rig(); s.run(1); const x = s.camera.position.x;
  s.fx.sideTarget = -1; let last = x;
  s.run(1, () => { assert.ok(Math.abs(s.camera.position.x - last) < .12); last = s.camera.position.x; });
  assert.ok(Math.abs(s.camera.position.x + x) < .02);
});

test('a wall behind is seen coming, and never crossed', () => {
  // Backing up at a jog towards a wall at z = 4.
  const s = rig({ wall: (_x, z) => z > 4 }), world = new THREE.Vector3();
  let last = null, fastest = 0;
  s.run(1); s.player.velZ = 2.6;
  s.run(1.4, dt => {
    if (s.yaw.position.z < 3.4) s.yaw.position.z += 2.6 * dt; else s.player.velZ = 0;
    s.yaw.updateMatrixWorld(true);
    if (last !== null) fastest = Math.max(fastest, Math.abs(s.camera.position.z - last) / dt);
    last = s.camera.position.z;
    assert.ok(s.camera.getWorldPosition(world).z < 4);
  });
  assert.ok(fastest < 6, `eased, not snapped (${fastest.toFixed(1)} m/s)`);
});

test('recoil climbs, returns, and is not returned twice when pulled down by hand', () => {
  const s = rig();
  const burst = pull => {
    s.pitch.rotation.x = 0; s.run(2); const from = s.pitch.rotation.x;
    s.run(.5, (_dt, i) => { if (i % 5 === 0) { s.fx.kickY += .0055; s.fx.sinceShot = 0; } s.pitch.rotation.x -= pull; });
    const top = s.pitch.rotation.x - from; s.run(2);
    return { top, end: s.pitch.rotation.x - from };
  };
  const free = burst(0), held = burst(.0009);
  assert.ok(free.top > .015 && Math.abs(free.end) < .001);
  assert.ok(held.end > -.004, `sank ${held.end}`);
});

test('every gun has a recoil of its own', () => {
  const { RECOIL_FEEL } = vm.runInNewContext(module('../modules/recoil_feel.ts') + ';({ RECOIL_FEEL })');
  const guns = Object.values(RECOIL_FEEL);
  assert.equal(guns.length, 9);
  assert.equal(new Set(guns.map(g => `${g.climb}/${g.recover}`)).size, 9);
});

// ── Looking back ────────────────────────────────────────────────────────────
const viewDir = r => { r.yaw.updateMatrixWorld(true); return r.camera.getWorldDirection(new THREE.Vector3()); };
const viewAt = r => { r.yaw.updateMatrixWorld(true); return r.camera.getWorldPosition(new THREE.Vector3()); };

test('looking back swings the camera round the player and home again, the same at every frame rate', () => {
  const half = [];
  for (const fps of [30, 60, 144]) {
    const r = rig(); r.run(.5, undefined, fps);
    const before = viewAt(r);
    r.keys.add('KeyV');
    let last = 0, fastest = 0;
    r.run(1, () => { fastest = Math.max(fastest, r.view.lookBack - last); assert.ok(r.view.lookBack >= last); last = r.view.lookBack; }, fps);
    assert.ok(viewDir(r).z > .97, 'the view faces behind');
    assert.ok(viewAt(r).z < -1, 'from in front of the player, so they are in the picture');
    r.keys.clear(); r.run(.1, undefined, fps); half.push(r.view.lookBack);
    r.run(1.4, undefined, fps);
    assert.equal(r.view.lookBack, 0);
    assert.ok(viewAt(r).distanceTo(before) < .001 && viewDir(r).z < -.99);
  }
  assert.ok(Math.max(...half) - Math.min(...half) < .02, `${half}`);
});

test('the swing starts softly and the camera never comes near the body', () => {
  const r = rig(); r.run(.5); r.keys.add('KeyV');
  let last = 0; const steps = [];
  r.run(.6, () => { steps.push(r.view.lookBack - last); last = r.view.lookBack; const at = viewAt(r); assert.ok(Math.hypot(at.x, at.z) > 1); });
  assert.ok(steps[1] < Math.max(...steps) * .7);
});

test('the aim stays ahead while looking back, and firing or aiming brings the view home', () => {
  for (const button of ['down', 'aiming']) {
    const r = rig(); r.pitch.rotation.x = -.3; r.run(.5); r.keys.add('KeyV'); r.run(1);
    assert.ok(Math.abs(viewDir(r).y) < .3, 'the view levels out behind');
    const aim = new THREE.Vector3(0, 0, -1).applyQuaternion(r.pitch.getWorldQuaternion(new THREE.Quaternion()).multiply(r.aimPose.q));
    assert.ok(aim.z < -.9 && aim.y < -.25);
    r.mouse[button] = true; r.run(.6);
    assert.ok(viewDir(r).z < -.9);
  }
});

test('a wall ahead of the player shortens the look back instead of being looked through', () => {
  const r = rig({ wall: (x, z) => z < -1 }); r.run(.5); r.keys.add('KeyV');
  r.run(1, () => assert.ok(viewAt(r).z > -1));
  assert.ok(viewDir(r).z > .97);
});
