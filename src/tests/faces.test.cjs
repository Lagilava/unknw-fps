const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
async function load() {
  const { build } = require('esbuild');
  const entry = `export * from ${JSON.stringify(path.join(ROOT, 'src/modules/face.ts'))}; export * from ${JSON.stringify(path.join(ROOT, 'src/modules/face_clips.ts'))};`;
  const out = await build({ stdin: { contents: entry, resolveDir: ROOT }, bundle: true, write: false, format: 'cjs', platform: 'node' });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}
/** A head with every shape, and nothing else. */
function head(shapes) {
  const mesh = { morphTargetDictionary: Object.fromEntries(shapes.map((n, i) => [n, i])), morphTargetInfluences: shapes.map(() => 0) };
  return { mesh, traverse: f => f(mesh), get: n => mesh.morphTargetInfluences[mesh.morphTargetDictionary[n]] };
}
const run = (face, seconds, input, each) => { for (let t = 0; t < seconds; t += 1 / 60) { face.update(1 / 60, input); each?.(); } };

test('the player and the groundworker carry the shapes the recordings drive', async () => {
  const { FACE_SHAPES } = await load();
  for (const file of ['assets/Pete.glb', 'assets/models/crew/groundworker.glb']) {
    const b = fs.readFileSync(path.join(ROOT, file)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
    const mesh = j.meshes.find(m => m.extras?.targetNames);
    assert.ok(mesh, `${file} has no face: run src/scripts/face/build-faces.py on it again`);
    assert.deepEqual([...mesh.extras.targetNames].sort(), [...FACE_SHAPES].sort());
    assert.equal(mesh.primitives[0].targets.length, FACE_SHAPES.length);
  }
});
test('every recording is whole frames between nothing and full', async () => {
  const { FACE_CLIPS, FACE_SHAPES } = await load();
  for (const [kind, takes] of Object.entries(FACE_CLIPS)) for (const text of takes) {
    assert.equal(text.length % FACE_SHAPES.length, 0, kind);
    for (const c of text) assert.ok(c >= '#' && c <= '}', `${kind}: ${c}`);
  }
});
test('eyes blink fully shut a few times in half a minute, and no weight leaves its range', async () => {
  const { createFace, FACE_SHAPES } = await load(), h = head(FACE_SHAPES), face = createFace(h);
  let blinks = 0, shut = false;
  run(face, 30, {}, () => {
    const now = h.get('blinkL') > .9; if (now && !shut) blinks++; shut = now;
    for (const n of FACE_SHAPES) assert.ok(n.startsWith('look') ? Math.abs(h.get(n)) < 1.6 : h.get(n) >= 0 && h.get(n) <= 1, `${n} ${h.get(n)}`);
  });
  assert.ok(blinks >= 4 && blinks <= 25, `${blinks} blinks`);
});
test('a shout opens the mouth, pain cuts it off and shuts the eyes, and both pass', async () => {
  const { createFace, FACE_SHAPES } = await load(), h = head(FACE_SHAPES), face = createFace(h);
  let jaw = 0, eyes = 0;
  face.shout(1.6); run(face, .8, {}, () => { jaw = Math.max(jaw, h.get('jawOpen')); });
  assert.ok(jaw > .3, `jaw ${jaw}`);
  face.hurt(1); face.shout(1.6); assert.equal(face._diag().kind, 'pain');
  run(face, 1.6, {}, () => { eyes = Math.max(eyes, h.get('blinkL')); });
  assert.ok(eyes > .5, `eyes ${eyes}`); assert.equal(face._diag().kind, ''); assert.ok(h.get('jawOpen') < .05);
});
test('aiming half shuts the eye that is off the sights; the dead stop moving; a head with no shapes is left alone', async () => {
  const { createFace, FACE_SHAPES } = await load(), h = head(FACE_SHAPES), face = createFace(h);
  let least = 1; run(face, 1, { aim: 1 }); run(face, 1, { aim: 1 }, () => { least = Math.min(least, h.get('blinkL')); }); assert.ok(least > .3);
  run(face, 4, { dead: true }); const was = [...h.mesh.morphTargetInfluences]; run(face, 3, { dead: true });
  h.mesh.morphTargetInfluences.forEach((v, i) => assert.ok(Math.abs(v - was[i]) < .02));
  const plain = createFace({ traverse: f => f({}) }); plain.update(1 / 60); assert.equal(plain.real, false);
});
