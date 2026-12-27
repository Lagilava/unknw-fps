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

async function modules(...names) {
  const { build } = require('esbuild');
  const out = await build({ stdin: { contents: names.map((n, i) => `export * as m${i} from ${JSON.stringify(path.join(ROOT, 'src/modules', n))};`).join('\n'), resolveDir: ROOT }, bundle: true, write: false, format: 'cjs', platform: 'node' });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  return names.map((_, i) => mod.exports[`m${i}`]);
}
test('the story people carry the shapes the performances drive', async () => {
  const [{ TAKE_SHAPES }] = await modules('story_takes.ts');
  for (const name of ['juno_17', 'juno_library', 'you_21', 'vey_52', 'adeyemi_60']) {
    const b = fs.readFileSync(path.join(ROOT, `assets/models/story/${name}.glb`)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
    const has = new Set(j.meshes.flatMap(m => m.extras?.targetNames || []));
    for (const shape of TAKE_SHAPES) assert.ok(has.has(shape), `${name} has no ${shape}: run build-story-people.py again`);
  }
});
test('every acted line has one mood per subtitle and a take for each, and faces stay in range', async () => {
  const [{ MOODS, perform }, { default: LINES }, { TAKES, TAKE_SHAPES }] = await modules('story_acting.ts', 'juno_lines.ts', 'story_takes.ts');
  for (const [cast, moods] of Object.entries(TAKES)) for (const [mood, takes] of Object.entries(moods)) for (const [from, to, data] of takes) {
    const frames = data.length / (TAKE_SHAPES.length + 3);
    assert.ok(Number.isInteger(frames) && from < to && to <= frames, `${cast} ${mood}`);
  }
  const look = { Juno: 'juno_17', You: 'you_21', 'Lucan Vey': 'vey_52', 'Mrs. Adeyemi': 'adeyemi_60' };
  for (const [id, moods] of Object.entries(MOODS)) {
    const line = LINES[id]; assert.ok(line, id);
    assert.equal(moods.length, line.say.length, `${id}: one letter for each subtitle`);
    let widest = 0;
    for (let phrase = 0; phrase < moods.length; phrase++) for (let t = 0; t < 6; t += .1) {
      const p = perform(look[line.who], line.who, id, phrase, t, 3);
      assert.ok(p, `${id} ${phrase}`);
      for (const v of Object.values(p.shapes)) assert.ok(v >= -.02 && v <= 1.02, `${id} ${phrase} ${v}`);
      assert.ok(Math.abs(p.turn) < .5 && Math.abs(p.up) < .5 && Math.abs(p.tilt) < .5);
      if (t < 3) widest = Math.max(widest, p.shapes.jaw); else if (t > 3.6) assert.ok(p.shapes.jaw < .15, `${id} ${phrase}: the mouth closes after the words`);
    }
    assert.ok(widest > .15, `${id}: the mouth works`);
  }
  assert.equal(perform('juno_17', 'You', 'you_ferry', 0, 1, 3), null);
});
test('the player acts inside the cutscene, with recordings that exist', async () => {
  const [{ ACTED, actSpan, actingAt }, { FACE_CLIPS }] = await modules('player_acting.ts', 'face_clips.ts');
  assert.deepEqual([...ACTED].sort((a, b) => a - b), [1, 10, 20, 30, 40]);
  for (const wave of ACTED) {
    const [from, to] = actSpan(wave); let played = 0;
    assert.equal(actingAt(wave, from - .1), null); assert.equal(actingAt(wave, to + .1), null);
    for (let t = from; t <= to; t += .05) {
      const now = actingAt(wave, t); assert.ok(now.lids >= 0 && now.lids <= 1);
      for (const take of now.takes) { assert.ok(FACE_CLIPS[take.kind]?.length, take.kind); assert.ok(take.share >= 0 && take.share <= 1); played = Math.max(played, take.share); }
    }
    assert.ok(played > .4, `wave ${wave}`);
  }
});
