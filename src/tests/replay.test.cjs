// The wave replay: what is recorded comes back where it was, effects fire once at their time, and the live game is
// left exactly as it was found. Run: npm run test:replay
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");

const load = entry => {
  const code = buildSync({ entryPoints: [entry], bundle: true, format: "cjs", write: false, logLevel: "silent" }).outputFiles[0].text;
  const mod = { exports: {} };
  new Function("module", "exports", "require", code)(mod, mod.exports, require);
  return mod.exports;
};
const THREE = load("node_modules/three/build/three.module.js");
const { createReplay, VIEW, REPLAY_RATE } = load("src/modules/replay.ts");

function world() {
  const scene = new THREE.Scene();
  const body = new THREE.Group(), hips = new THREE.Bone(), hand = new THREE.Bone(), finger = new THREE.Bone();
  body.add(hips); hips.add(hand); hand.add(finger); scene.add(body);
  const gun = new THREE.Group(); gun.add(new THREE.Group()); hand.add(gun);
  const zombie = new THREE.Group(), zHead = new THREE.Bone(); zombie.add(zHead); scene.add(zombie);
  const spare = new THREE.Group(); scene.add(spare); // a pooled enemy that never fights
  const state = { playing: true, t: 0, events: [], view: [], drawn: 0, covered: false };
  const hooks = {
    scene, budget: 50e6, keep: 4,
    now: () => (state.playing ? { wave: 3, dark: false, run: 1, tail: false } : null),
    player: () => body, attachments: () => [gun], enemies: () => (zombie.visible ? [zombie] : []), allEnemies: () => [zombie, spare],
    view: out => { out.fill(0); out[VIEW.x] = body.position.x; out[VIEW.qw] = 1; out[VIEW.fov] = 60; out[VIEW.hp] = 100 - state.t * 10; },
    eye: () => body.position,
    putView: v => state.view.push(v[VIEW.x]),
    saveView: () => () => {}, cover: on => { state.covered = on; }, tickFx: () => {}, clearFx: () => {}, listen: () => {},
    render: () => { state.drawn++; }, weather: () => {},
  };
  return { scene, body, hips, hand, finger, gun, zombie, spare, state, replay: createReplay(THREE, hooks) };
}

/** Moves everything as a function of time, so any moment's true pose is known. */
function pose(w, t) {
  w.body.position.set(t * 2, 0, 0);
  w.hips.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
  w.hand.position.set(0, 1 + .2 * Math.sin(t * 3), 0);
  w.zombie.position.set(10 - t, 0, 5);
  w.zombie.visible = t < 2;
}

test("a recording plays back where things were, and the game is left as it was", () => {
  const w = world();
  w.replay.on("shot", (...args) => w.state.events.push(args));
  const fps = 60;
  for (let i = 0; i <= 3 * fps; i++) {
    w.state.t = i / fps;
    pose(w, w.state.t);
    if (i === 30) w.replay.note("shot", new THREE.Vector3(1, 2, 3));
    w.replay.tick(1 / fps);
  }
  const rec = w.replay.list()[0];
  assert.ok(rec, "recorded");
  assert.ok(Math.abs(rec.frames - 3 * REPLAY_RATE) <= 2, `about ${REPLAY_RATE} frames a second, got ${rec.frames}`);
  // A finger that never moved is kept once.
  const actor = rec.actors.find(a => a.root === w.body);
  const fingerIndex = actor.nodes.indexOf(w.finger);
  assert.equal(actor.q[fingerIndex].n, 1);
  assert.ok(!actor.nodes.includes(w.gun), "the gun is its own actor, not part of the body");

  // Leave the live game somewhere else entirely, then watch.
  const live = { body: w.body.position.clone(), zombie: w.zombie.visible };
  w.body.position.set(-50, 0, 0); w.spare.visible = true;
  w.state.playing = false;
  w.replay.start(rec);
  assert.equal(w.state.covered, true);
  assert.equal(w.spare.visible, false, "enemies not in the recording are hidden");
  w.replay.play(true);
  w.replay.seek(1.5);
  w.replay.frame(0);
  assert.ok(Math.abs(w.body.position.x - 3) < .01, `body at 3, got ${w.body.position.x}`);
  const expect = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.5);
  assert.ok(w.hips.quaternion.angleTo(expect) < .01, "bones turned as they were");
  assert.ok(Math.abs(w.hand.position.y - (1 + .2 * Math.sin(4.5))) < .01);
  assert.ok(Math.abs(w.zombie.position.x - 8.5) < .02);
  assert.equal(w.zombie.visible, true);
  // The gun hangs from the hand, and is kept in the world: it must come back in the hand.
  w.gun.updateWorldMatrix(true, false);
  const gunAt = new THREE.Vector3().setFromMatrixPosition(w.gun.matrixWorld);
  assert.ok(Math.abs(gunAt.x - 3) < .01 && Math.abs(gunAt.y - (1 + .2 * Math.sin(4.5))) < .01, `gun in the hand, got ${gunAt.toArray()}`);
  assert.equal(w.state.events.length, 0, "an effect before the seek point is not started");

  w.replay.seek(0);
  w.replay.play(false);
  for (let i = 0; i < 90; i++) w.replay.frame(1 / 60);
  assert.equal(w.state.events.length, 1, "the effect fires once, at its time");
  assert.deepEqual(w.state.events[0][0].toArray(), [1, 2, 3]);
  w.replay.seek(2.5); w.replay.frame(0);
  assert.equal(w.zombie.visible, false, "a body that had left is gone");

  w.replay.stop();
  assert.equal(w.state.covered, false);
  assert.equal(w.body.position.x, -50, "the live game is put back");
  assert.equal(w.spare.visible, true);
  assert.equal(w.zombie.visible, live.zombie);
});

test("a pause goes on with the same recording; a new wave starts another, a new run forgets the old", () => {
  const w = world();
  let wave = 3, run = 1, playing = true;
  const replay = createReplay(THREE, wHooks(w, () => (playing ? { wave, dark: false, run, tail: false } : null)));
  for (let i = 0; i < 30; i++) { pose(w, i / 60); replay.tick(1 / 60); }
  playing = false;
  for (let i = 0; i < 30; i++) replay.tick(1 / 60);
  playing = true;
  for (let i = 0; i < 30; i++) { pose(w, .5 + i / 60); replay.tick(1 / 60); }
  assert.equal(replay.list().length, 1);
  assert.ok(Math.abs(replay.list()[0].duration - 1) < .05, `a second of play, got ${replay.list()[0].duration}`);
  wave = 4;
  for (let i = 0; i < 10; i++) replay.tick(1 / 60);
  assert.equal(replay.list().length, 2);
  assert.equal(replay.list()[0].ended, true);
  run = 2;
  for (let i = 0; i < 10; i++) replay.tick(1 / 60);
  assert.equal(replay.list().length, 1);
  assert.equal(replay.list()[0].run, 2);
});

function wHooks(w, now) {
  return {
    scene: w.scene, budget: 50e6, keep: 4, now,
    player: () => w.body, attachments: () => [w.gun], enemies: () => [w.zombie], allEnemies: () => [w.zombie],
    view: out => { out.fill(0); out[VIEW.qw] = 1; }, eye: () => w.body.position,
    putView() {}, saveView: () => () => {}, cover() {}, tickFx() {}, clearFx() {}, listen() {}, render() {}, weather() {},
  };
}

test("wrapped effects are recorded once, not the effects they start inside", () => {
  const w = world();
  const calls = [];
  const fx = { burst(p) { calls.push(["burst", p.x]); this.spark(p); return 7; }, spark(p) { calls.push(["spark", p.x]); } };
  w.replay.wrap(fx, "burst", "burst");
  w.replay.wrap(fx, "spark", "spark");
  const p = new THREE.Vector3(4, 0, 0);
  pose(w, 0); w.replay.tick(1 / 60);
  assert.equal(fx.burst(p), 7);
  p.x = 99; // changed afterwards: the replay keeps what it was
  pose(w, .5); for (let i = 0; i < 30; i++) w.replay.tick(1 / 60);
  const rec = w.replay.list()[0];
  assert.deepEqual(rec.events.map(e => e.kind), ["burst"]);
  calls.length = 0;
  w.state.playing = false;
  w.replay.start(rec);
  w.replay.seek(0);
  for (let i = 0; i < 10; i++) w.replay.frame(1 / 60);
  assert.deepEqual(calls, [["burst", 4], ["spark", 4]]);
  fx.burst(p);
  assert.equal(w.replay.list()[0].events.length, 1, "nothing is recorded while a replay plays");
  w.replay.stop();
});
