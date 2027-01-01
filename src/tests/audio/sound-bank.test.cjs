// The sound manifest, the files on disk and the names the game asks for must agree: a missing or
// misspelled sound is silent, not an error. Run: npm run test:sound
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { buildSync } = require("esbuild");

async function manifest(file = "sound_bank") {
  const code = buildSync({ entryPoints: [`src/modules/${file}.ts`], bundle: true, format: "esm", write: false }).outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

/** Every blow each strain can strike, as the sounds call it: left and right share a voice, and the pounce is the leap. */
function zombieMoves() {
  const source = fs.readFileSync("src/modules/zombie_motion.ts", "utf8"), MOVES = {};
  for (const [, name, blows] of source.matchAll(/name: "(\w+)"[\s\S]*?blows: \[([^\]]*)\]/g))
    MOVES[name] = [...blows.matchAll(/"(\w+)"/g)].map(m => m[1] === "pounce" ? "leap" : m[1].replace(/Left$/, ""));
  assert.equal(Object.keys(MOVES).length, 5, "the five strains could not be read");
  return { MOVES };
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
  for (const [, name] of game.matchAll(/\bcry\("(\w+)"/g)) wanted.add(name);
  const films = fs.readFileSync("src/modules/blackouts.ts", "utf8");
  for (const [, name] of films.matchAll(/\[(?:[\d.]+|reaches\([\d.]+\)), "([a-z]+_\w+)"/g)) wanted.add(name);
  const { MOVES } = zombieMoves();
  for (const place of ["in", "out"]) {
    for (const kind of ["warden", "seraph", "cherub"]) for (const part of ["loop", "move", "charge", "fire", "attack", "enter", "notice", "guard", "reel", "idle", "idleHurt", "hurt", "death", "break"]) wanted.add(`${kind}_${part}_${place}`);
    for (const [strain, blows] of Object.entries(MOVES)) for (const part of ["idle", "chase", "scream", "hurt", "hurtHeavy", "death", "rise", "sniff", "burn", "miss", ...blows]) wanted.add(`${strain}_${part}_${place}`);
    for (const body of ["zombie", "clone", "warden", "seraph", "cherub"]) for (const how of ["", "Heavy", "Torn", "Head"]) wanted.add(`struck_${body}${how}_${place}`);
  }
  const { CREW } = await manifest("site_crew");
  for (const worker of CREW) for (const part of ["spot", "reload", "down", "push", "lost", "idle", "hurt", "death", "flank", "cover", "where", "empty", "off"]) wanted.add(`crew_${worker}_${part}`);
  for (const [, name] of game.matchAll(/\bworld\("(\w+)"/g)) wanted.add(name);
  const ambience = fs.readFileSync("src/modules/ambience.ts", "utf8");
  for (const [, name] of ambience.matchAll(/"((?:amb|site|city|dark|door|thunder)_\w+)"/g)) wanted.add(name);
  for (const [, kind] of game.matchAll(/playSpell\("(\w+)"/g)) wanted.add(`pw_${kind}`);
  for (const [gun, voice] of Object.entries(GUN_VOICES)) {
    wanted.add(`gun_${gun}`).add(`far_${voice.weight}`).add(`tail_${voice.weight}_in`).add(`tail_${voice.weight}_out`);
    if (voice.action) wanted.add(voice.action[0]);
    for (const [name] of voice.reload) wanted.add(name);
  }
  const { SURFACE_IMPACTS } = await manifest("surface_impacts");
  for (const surface of Object.keys(SURFACE_IMPACTS)) wanted.add(`hit_${surface}`);
  assert.ok(wanted.size > 60, `only found ${wanted.size} names`);
  assert.deepEqual([...wanted].filter(name => !SOUND_BANK.has(name)), []);
});

test("every wave has its music, and no music is left over", async () => {
  const { stemsFor } = await manifest("music_director");
  const wanted = new Set(["cue_intro", "cue_blackout", "cue_blackout_20", "cue_blackout_30", "cue_blackout_40", "cue_blackout_50", "sting_wave", "sting_clear", "sting_fail", "sting_grid"]);
  for (let wave = 0; wave <= 25; wave++) for (const scene of ["menu", "combat", "dark"]) for (const stem of stemsFor(scene, wave)) wanted.add(stem.file);
  const onDisk = fs.readdirSync("assets/audio/music").filter(f => f.endsWith(".ogg")).map(f => f.slice(0, -4));
  assert.deepEqual([...wanted].sort(), onDisk.sort());
});
