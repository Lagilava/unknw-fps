// The sound manifest, the files on disk and the names the game asks for must agree: a missing or
// misspelled sound is silent, not an error. Run: npm run test:sound
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { buildSync } = require("esbuild");

async function manifest() {
  const code = buildSync({ entryPoints: ["src/modules/sound_bank.ts"], bundle: true, format: "esm", write: false }).outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("every sound in the bank has its file, and every file is in the bank", async () => {
  const { SOUND_BANK, ROOM_URLS } = await manifest();
  const listed = [...[...SOUND_BANK.values()].flatMap(s => s.urls), ...Object.values(ROOM_URLS)].map(u => u.replace("../", ""));
  const onDisk = ["bank", "vo"].flatMap(dir => fs.readdirSync(`assets/audio/${dir}`).filter(f => f.endsWith(".ogg")).map(f => `assets/audio/${dir}/${f}`));
  assert.deepEqual([...listed].sort(), onDisk.sort());
});

test("every sound the game plays by name exists", async () => {
  const { SOUND_BANK, GUN_VOICES } = await manifest();
  const game = fs.readFileSync("src/three_fps_game.ts", "utf8");
  const wanted = new Set([...game.matchAll(/audio\.play\(\s*"(\w+)"/g)].map(m => m[1]));
  for (const [, kind] of game.matchAll(/playSpell\("(\w+)"/g)) wanted.add(`pw_${kind}`);
  for (const [gun, voice] of Object.entries(GUN_VOICES)) {
    wanted.add(`gun_${gun}`).add(`far_${voice.weight}`).add(`tail_${voice.weight}_in`).add(`tail_${voice.weight}_out`);
    if (voice.action) wanted.add(voice.action[0]);
    for (const [name] of voice.reload) wanted.add(name);
  }
  assert.ok(wanted.size > 60, `only found ${wanted.size} names`);
  assert.deepEqual([...wanted].filter(name => !SOUND_BANK.has(name)), []);
});
