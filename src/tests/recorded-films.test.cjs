// Recorded cutscenes: which copy a machine is given, and how the video keeps to the game's clock.
const { test } = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path"), esbuild = require("esbuild");
const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, "../modules/recorded_films.ts")], bundle: true, write: false, format: "cjs", platform: "node" });
const mod = { exports: {} }; new Function("module", "exports", out.outputFiles[0].text)(mod, mod.exports);
const { filmSize, follow, FILM_SECONDS } = mod.exports;

const pc = (over) => ({ level: "high", mobile: false, screen: 1440, plays4k: true, saveData: false, ...over });
test("4K only where it is seen and plays easily", () => {
  assert.equal(filmSize(pc()), 2160);
  assert.equal(filmSize(pc({ plays4k: false })), 1080);
  assert.equal(filmSize(pc({ screen: 1080 })), 1080);
  assert.equal(filmSize(pc({ level: "medium" })), 1080);
});
test("the small copy for phones, the lowest level and saving data", () => {
  for (const over of [{ mobile: true }, { level: "lowest" }, { saveData: true }]) assert.equal(filmSize(pc(over)), 720);
});
test("the video is nudged, and only jumps when far off", () => {
  assert.deepEqual(follow(5, 5.02), { rate: 1, seek: false });
  assert.ok(follow(5, 5.3).rate > 1 && !follow(5, 5.3).seek); assert.ok(follow(5.3, 5).rate < 1);
  assert.equal(follow(5, 6).seek, true);
});
test("a clock 60 times a second is caught up with", () => {
  let film = 0, game = .4;
  for (let i = 0; i < 600; i++) { game += 1 / 60; film += follow(film, game).rate / 60; }
  assert.ok(Math.abs(game - film) < .05, `${game - film} s behind`);
});
test("a run and the F9 list play the same film for a wave, and wait for it", () => {
  const game = fs.readFileSync(path.join(__dirname, "../three_fps_game.ts"), "utf8");
  for (const name of ["watchCutscene", "startWaveAfter"]) assert.match(game.slice(game.indexOf(`async function ${name}(`)).slice(0, 3000), /films\.ready\(.*blackoutFor\((game\.)?wave\)\.film\?\.cue/, name);
  assert.match(game, /films\.start\(cue, /);
  for (const name of Object.keys(FILM_SECONDS)) for (const size of [720, 1080, 2160]) assert.ok(fs.existsSync(path.join(__dirname, `../../assets/films/${name}-${size}.mp4`)), `${name}-${size}`);
});
test("the films are as long as their cutscenes", () => {
  const films = fs.readFileSync(path.join(__dirname, "../modules/blackouts.ts"), "utf8");
  for (const [, wave, seconds] of films.matchAll(/cue: "cue_blackout_(\d+)".*?\bout: ([\d.]+)/g)) assert.equal(FILM_SECONDS[`cue_blackout_${wave}`], Number(seconds));
  const game = fs.readFileSync(path.join(__dirname, "../three_fps_game.ts"), "utf8");
  const cut = Object.fromEntries([...game.match(/const BLACKOUT_CUT = \{(.*?)\}/)[1].matchAll(/(\w+): ([\d.]+)/g)].map(([, k, v]) => [k, Number(v)]));
  assert.ok(Math.abs(cut.black + cut.wide + cut.close + cut.sky + cut.floor - FILM_SECONDS.cue_blackout) < .01);
});
