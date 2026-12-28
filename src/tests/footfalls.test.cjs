// Step sounds follow the feet: checked on the player's own skeleton and clips.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const REPO = path.join(__dirname, '../..');
const LOOPS = ['walk', 'walkBack', 'strafe', 'strafeAlt', 'sprint', 'sprintLeft', 'sprintRight', 'rifleRun', 'runBack', 'pistolRun', 'pistolStrafe'];
const FEET = [['LeftFoot', 'LeftToeBase'], ['RightFoot', 'RightToeBase']];

const load = file => {
  const { buildSync } = require('esbuild');
  const code = buildSync({ entryPoints: [path.join(REPO, 'src/modules', file)], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, require);
  return mod.exports;
};
const { createFootfalls, footPoints, measureFootfalls } = load('footfalls.ts');

/** The player's bones, without the body. */
async function skeleton() {
  const THREE = await import('three');
  const file = fs.readFileSync(path.join(REPO, 'assets/Pete.glb')), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  const nodes = json.nodes.map(n => {
    const o = new THREE.Bone(); o.name = (n.name || '').replace(/^mixamorig\d*:?/, '');
    if (n.matrix) o.applyMatrix4(new THREE.Matrix4().fromArray(n.matrix));
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => (n.children || []).forEach(c => nodes[i].add(nodes[c])));
  const root = new THREE.Group(); json.scenes[0].nodes.forEach(i => root.add(nodes[i]));
  root.updateMatrixWorld(true);
  const bone = name => nodes.find(n => n.name === name), feet = FEET.map(f => footPoints(THREE, root, ...f.map(bone))), p = new THREE.Vector3();
  const sole = side => Math.min(...feet[side].map(f => f.bone.localToWorld(p.copy(f.at)).y));
  return { THREE, root, bone, feet, sole };
}
async function clips() {
  const s = await skeleton(), { THREE, root, bone, feet } = s, left = bone('LeftFoot'), right = bone('RightFoot');
  const { groundClip, measureFootRest } = load('anim_grounding.ts'), { measureGait } = load('anim_blend.ts');
  const bank = JSON.parse(gunzipSync(fs.readFileSync(path.join(REPO, 'assets/models/player/animation-bank.json.gz')))).clips;
  const rig = { model: root, frame: root, hips: bone('Hips'), leftFoot: left, rightFoot: right, footRestY: measureFootRest(THREE, root, left, right) };
  const scratch = new THREE.AnimationMixer(root), out = {};
  for (const name of LOOPS) {
    const raw = bank[name], tracks = raw.tracks.map(t => ({ ...t, name: t.name.replace(/^mixamorig\d*:?/, '') }));
    const turns = tracks.filter(t => /\.quaternion$/.test(t.name) && bone(t.name.split('.')[0])).map(t => new THREE.QuaternionKeyframeTrack(t.name, t.times, t.values));
    const clip = groundClip(THREE, new THREE.AnimationClip(name, raw.duration, turns), { tracks }, rig);
    const gait = measureGait(THREE, scratch, clip, root, left, right);
    out[name] = { clip, gait, falls: measureFootfalls(THREE, scratch, clip, root, feet, gait.nativeDir) };
  }
  return { ...s, scratch, clips: out };
}
let ready;
const real = () => ready ??= clips();

test('every running clip has two landings about half a stride apart, with the foot on the ground', async () => {
  const { root, sole, scratch, clips } = await real();
  for (const [name, { clip, falls }] of Object.entries(clips)) {
    const action = scratch.clipAction(clip); action.play();
    const height = (phase, side) => {
      action.time = phase * clip.duration; scratch.update(0); root.updateMatrixWorld(true);
      return sole(side);
    };
    for (const [left, right] of [[falls.left, falls.right], [falls.leftBack, falls.rightBack]]) {
      const apart = ((right - left) % 1 + 1) % 1;
      assert.ok(apart > .25 && apart < .75, `${name}: landings ${left.toFixed(2)} and ${right.toFixed(2)}`);
      [left, right].forEach((phase, side) => {
        const low = Math.min(...Array.from({ length: 48 }, (_, i) => height(i / 48, side)));
        assert.ok(height(phase, side) - low < .045, `${name}: a foot sounds in the air`);
      });
    }
    action.stop(); scratch.uncacheAction(clip);
  }
});

test('the steps keep the legs\' time at any speed and any frame rate', async () => {
  const { clips } = await real();
  for (const [name, { clip, falls }] of Object.entries(clips)) for (const rate of [.6, 1, 1.3]) for (const fps of [24, 60, 144]) for (const back of [false, true]) {
    const steps = createFootfalls(), heard = [];
    for (let i = 0; i < fps * 10; i++) {
      const phase = i / fps * rate / clip.duration * (back ? -1 : 1), foot = steps.update((phase % 1 + 1) % 1, falls, back);
      if (foot) heard.push(foot[0]);
    }
    const due = 20 * rate / clip.duration;
    assert.ok(Math.abs(heard.length - due) <= 2, `${name} x${rate} at ${fps}: ${heard.length} steps for ${due.toFixed(1)}`);
    assert.ok(!/ll|rr/.test(heard.join('')), `${name}: the same foot twice`);
  }
});

test('changing clip in mid-stride never doubles a step', async () => {
  const { clips } = await real(), names = Object.keys(clips);
  for (const a of names) for (const b of names) for (let cut = .05; cut < 1; cut += .1) {
    const steps = createFootfalls(), at = [];
    let phase = 0;
    for (let i = 0; i < 180; i++) {
      const { clip, falls } = clips[i < 60 + cut * 30 ? a : b];
      phase = (phase + 1 / 60 / clip.duration) % 1;
      if (steps.update(phase, falls)) at.push(i / 60);
    }
    const gap = Math.min(...at.slice(1).map((t, i) => t - at[i]));
    assert.ok(Math.max(...at.slice(1).map((t, i) => t - at[i])) < 1.6, `${a} to ${b}: a step lost`);
    assert.ok(gap > .09, `${a} to ${b}: ${gap.toFixed(3)} s between two steps`);
  }
});

test('standing still and starting again is a new stride', () => {
  const steps = createFootfalls(), falls = { left: 0, right: .5, leftBack: 0, rightBack: .5 };
  steps.update(.4, falls); assert.equal(steps.update(.52, falls), 'right');
  steps.reset(); assert.equal(steps.update(.9, falls), null); assert.equal(steps.update(.02, falls), 'left');
});

test('the crouched walk\'s landings are the ones in its clip', async () => {
  const { THREE, root, bone, feet } = await skeleton();
  const { MOVE_BONES, MOVE_CLIPS } = load('body_moves_clip.ts'), { CROUCH_STEPS } = load('body_moves.ts');
  const rows = MOVE_CLIPS.walk.slice(0, -1), at = new THREE.Vector3(), reach = [[], []];
  for (const row of rows) {
    MOVE_BONES.forEach((n, i) => bone(n).quaternion.fromArray(row, i * 4));
    root.updateMatrixWorld(true);
    feet.forEach((foot, side) => reach[side].push(foot.reduce((sum, f) => sum + f.bone.localToWorld(at.copy(f.at)).z / foot.length, 0)));
  }
  const { left, right, leftBack, rightBack } = CROUCH_STEPS, ahead = (phase, side) => reach[side][Math.round(phase * rows.length) % rows.length];
  [left, right].forEach((phase, side) => assert.ok(Math.max(...reach[side]) - ahead(phase, side) < .07, 'at the front of its stride'));
  [leftBack, rightBack].forEach((phase, side) => assert.ok(ahead(phase, side) - Math.min(...reach[side]) < .07, 'at the back of it, walked in reverse'));
});
