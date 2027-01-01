// Saved games: the storage rules, and the game's own capture and restore. Run: npm run test:saves
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { buildSync } = require("esbuild");

const disk = new Map();
let full = false;
global.localStorage = {
  getItem: key => disk.get(key) ?? null,
  setItem: (key, value) => { if (full) throw new Error("QuotaExceededError"); disk.set(key, String(value)); },
};
beforeEach(() => { disk.clear(); full = false; });

const bundle = file => {
  const mod = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [file], bundle: true, format: "cjs", write: false }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const saves = bundle("src/modules/save_game.ts");
const { GUNS, GUN_SPECS } = bundle("src/modules/gun_config.ts");
const perks = bundle("src/modules/perks.ts");
const { createMapObjects } = bundle("src/modules/map_objects.ts");
const { blackoutFor } = bundle("src/modules/blackouts.ts");

const save = (over = {}) => saves.readable({ run: "a", at: 1000, cleared: 5, kills: 40, seconds: 300, gun: "rifle", ...over });

test("a save comes back as it was written, and Continue opens the newest", () => {
  const mine = save({ xp: 420, guns: { rifle: { mag: 7, ammo: 90, level: 3, owned: true } } });
  assert.equal(saves.autosave(mine), true);
  assert.deepEqual(saves.loadSaves().auto, mine);
  saves.saveTo("slot2", save({ run: "b", cleared: 2 }));
  assert.equal(saves.latestSave().cleared, 2);
});

test("a new run moves the old autosave aside; the same run replaces its own", () => {
  saves.autosave(save({ cleared: 30 }));
  saves.autosave(save({ cleared: 31 }));
  assert.equal(saves.loadSaves().previous, undefined);
  saves.autosave(save({ run: "b", cleared: 1 }));
  assert.equal(saves.loadSaves().previous.cleared, 31);
  assert.equal(saves.loadSaves().auto.cleared, 1);
});

test("going on from an older save of the same run keeps the newer one", () => {
  saves.autosave(save({ cleared: 30 }));
  saves.autosave(save({ cleared: 11 }), true);
  assert.equal(saves.loadSaves().previous.cleared, 30);
});

test("damaged saves never load and never throw", () => {
  for (const text of ["", "{", "null", "[]", '"x"', '{"slots":7}', '{"slots":{"auto":{"cleared":"x"}}}', '{"slots":{"auto":{"cleared":0}}}']) {
    disk.set(saves.SAVES_KEY, text);
    assert.deepEqual(saves.loadSaves(), {}, text);
    assert.equal(saves.latestSave(), null);
  }
  const odd = saves.readable({ cleared: 3, xp: -5, score: null, x: Infinity, guns: { rifle: { mag: "9", level: 1e9 } } });
  assert.equal(odd.xp, 0);
  assert.equal(odd.x, -1e4); // out of the world on purpose: restoreRun only uses a clear spot
  assert.deepEqual(odd.guns.rifle, { mag: 0, ammo: 0, level: 99, owned: false });
});

test("a full disk is reported and leaves the old save alone", () => {
  saves.autosave(save());
  full = true;
  assert.equal(saves.autosave(save({ cleared: 6 })), false);
  assert.equal(saves.loadSaves().auto.cleared, 5);
});

test("winning clears the autosave but not a slot", () => {
  saves.autosave(save()); saves.saveTo("slot1", save());
  saves.finishRun("someone else");
  assert.ok(saves.loadSaves().auto);
  saves.finishRun("a");
  assert.equal(saves.loadSaves().auto, undefined);
  assert.ok(saves.loadSaves().slot1);
});

// ── The game's own functions, lifted out of three_fps_game.ts ────────────────
const source = fs.readFileSync(path.join(__dirname, "../three_fps_game.ts"), "utf8");
const file = ts.createSourceFile("game.ts", source, ts.ScriptTarget.Latest, true);
const WANTED = ["newRun", "runSeconds", "captureRun", "keepRun", "restoreRun", "usePerks", "applyGunUpgradeStats", "ownsWeapon", "grantWeapon", "MAX_PACK_LEVEL", "MAX_FLAME_LEVEL"];
const FLOW = ["nextWave", "startWaveAfter", "loadRun", "seeJuno", "beginMission", "startIntroCutscene", "resetStory"];
const lifted = [], flow = [];
(function visit(node) {
  if (ts.isFunctionDeclaration(node) && WANTED.includes(node.name?.text)) lifted.push([node.name.text, node.getText(file)]);
  else if (ts.isFunctionDeclaration(node) && FLOW.includes(node.name?.text)) flow.push(node.getText(file));
  else if (ts.isVariableStatement(node) && WANTED.includes(node.declarationList.declarations[0].name.text)) lifted.push([node.declarationList.declarations[0].name.text, node.getText(file)]);
  ts.forEachChild(node, visit);
})(file);
assert.deepEqual(lifted.map(([name]) => name).sort(), [...WANTED].sort());

function newGame({ blocked = false, online = false } = {}) {
  const code = ts.transpileModule(lifted.map(([, text]) => text).join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function("GUNS", "GUN_SPECS", "saves", "perks", "blocked", "online", "createMapObjects", `
    const { perkLevel, perkValue, OVERTIME_RECHARGE } = perks, PLAYER_BASE = { maxHp: 100 }, slowTime = { tune(...a) { this.tuned = a; } }, weaponAnim = {}, getWeaponAnimSpec = () => ({});
    const { autosave } = saves, PLAYER_H = 1.65, feed = [];
    let runId = "", checkpoint = null, setAside = false, counted, junoHeard = 0, flameLevel = 0, currentGun = "pistol";
    const mapObjects = createMapObjects({ solid: () => false, on() {} }), storm = null;
    const net = { active: online }, surrender = {}, ai = {}, keptFlame = { owned: false, out: false, fuel: 0 };
    const game = { wave: 1, score: 0, startTime: performance.now(), idleMs: 0 };
    const player = { xp: 0, hp: 100, maxHp: 100, perks: {}, perkDamageMul: 1, perkDamageResist: 0, perkSpeedMul: 1, perkRegen: 0, perkHandsMul: 1, totalKills: 0, shotsFired: 0, shotsHit: 0, ownedWeapons: new Set(["pistol"]) };
    const allGuns = {}, gunUpgradeLevels = {}, firstPersonWeaponCache = new Map(), thirdPersonWeaponCache = new Map();
    for (const type of Object.values(GUNS)) { allGuns[type] = { mag: GUN_SPECS[type].magazine, ammo: GUN_SPECS[type].ammo, magSize: GUN_SPECS[type].magazine }; gunUpgradeLevels[type] = 0; }
    const yaw = { position: { x: 3, y: 0, z: 30, set(x, y, z) { Object.assign(this, { x, y, z }); } }, rotation: { y: 0 } };
    const wallAtWorldRadius = () => blocked, propBlocksAt = () => false, addKillFeed = text => feed.push(text);
    const switchGun = gun => { currentGun = gun; };
    const applyGunPackVisual = () => {}, syncIncineratorModel = () => {}, updatePerkHud = () => {}, updateWeaponSlots = () => {}, updateScoreHud = () => {};
    ${code}
    newRun();
    return { mapObjects, game, player, allGuns, gunUpgradeLevels, keptFlame, yaw, feed, keepRun, captureRun, restoreRun, applyGunUpgradeStats, usePerks, slowTime,
      set(o) { if (o.gun) currentGun = o.gun; if (o.flameLevel) flameLevel = o.flameLevel; if (o.heard) junoHeard = o.heard; },
      get state() { return { currentGun, flameLevel, junoHeard, runId, checkpoint, counted }; } };
  `)(GUNS, GUN_SPECS, saves, perks, blocked, online, createMapObjects);
}

function playedGame(options) {
  const g = newGame(options);
  Object.assign(g.player, { xp: 777, totalKills: 88, shotsFired: 500, shotsHit: 210 });
  g.player.ownedWeapons.add("rifle").add("lmg");
  g.player.perks = { overcharge: 1, vitality: 2, aegis: 1, quickhands: 3, overtime: 2 }; g.usePerks();
  g.gunUpgradeLevels.rifle = 4; g.applyGunUpgradeStats("rifle", true);
  g.allGuns.rifle.mag -= 3; g.allGuns.lmg.ammo = 11;
  Object.assign(g.keptFlame, { owned: true, out: false, fuel: .2 });
  g.mapObjects.things.find(t => t.kind === "generator").done = true;
  g.set({ gun: "rifle", flameLevel: 2, heard: 11 });
  Object.assign(g.game, { wave: 12, score: 54321, startTime: performance.now() - 900000 });
  g.yaw.position.set(-8, 1.65, 60); g.yaw.rotation.y = 1.2;
  return g;
}

test("a loaded run has everything the saved one had", () => {
  const before = playedGame(), after = newGame();
  before.keepRun(12);
  after.restoreRun(saves.latestSave());
  const { seconds: a, at: _a, ...was } = before.captureRun(12), { seconds: b, at: _b, ...is } = after.captureRun(12);
  assert.deepEqual(is, was);
  assert.ok(Math.abs(a - b) < 2);
  assert.deepEqual(after.allGuns.rifle, before.allGuns.rifle); // damage, magazine and the rest of the upgrade
  assert.equal(after.player.maxHp, 175);
  assert.equal(after.player.hp, 175);
  assert.equal(after.player.perkDamageMul, 1.3);
  assert.equal(after.player.perkDamageResist, .25);
  assert.equal(after.player.perkHandsMul, .55);
  assert.deepEqual(after.slowTime.tuned, [8.5, 23]);
  assert.equal(after.keptFlame.fuel, 1);
  assert.equal(after.state.currentGun, "rifle");
  assert.deepEqual(before.feed, ["GAME SAVED"]);
});

test("nobody is loaded into a wall, and multiplayer never saves", () => {
  playedGame().keepRun(12);
  const walled = newGame({ blocked: true });
  walled.restoreRun(saves.latestSave());
  assert.equal(walled.yaw.position.x, 3);
  disk.clear();
  playedGame({ online: true }).keepRun(12);
  assert.equal(saves.latestSave(), null);
});

test("trying again after a death does not count the same kills twice", () => {
  const first = playedGame();
  first.keepRun(12);
  saves.markCounted(first.state.runId);
  const second = newGame();
  second.restoreRun(saves.latestSave());
  assert.deepEqual([second.state.counted.kills, second.state.counted.again], [88, true]);
  second.player.totalKills += 30;
  second.keepRun(13);
  // The thirty since are still to be counted when this one is loaded.
  assert.equal(saves.latestSave().kills - saves.latestSave().counted.kills, 30);
});

// ── The way through a wave change and a load ─────────────────────────────────
// Everything these functions touch that is not listed here is an inert stand-in.
function director(over = {}) {
  const inert = new Proxy(function () {}, { get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : inert, set: () => true, apply: () => undefined });
  const log = [];
  const scope = {
    game: { state: "playing", wave: 4, totalEnemies: 3, killed: 3, startTime: 1, waveStartTime: 0, score: 0, bestScore: 1e9, transitioning: false, waveSpawning: false },
    enemies: [], player: {}, allGuns: {}, prefs: { storyToasts: true }, net: null, gameMode: "coop", bootComplete: true, darkWaveActive: false,
    junoHeard: 0, checkpoint: null, setAside: false, cutscene: { active: false }, mouse: {}, keys: new Set(),
    juno: { LAST_WEEK: 52, messageFor: wave => wave === 4 ? "juno_4" : null, visit: async (_, id) => { log.push(id); }, expect() {}, speaking: () => false },
    storm: null, bench: null, activeRelay: () => null, isCoopGuest: () => false, isCoopHost: () => false, devVal: (_a, _b, value) => value, latestSave: saves.latestSave, blackoutFor, intro: {}, liveEnemies: [],
    finishYear: async () => { log.push("the end"); }, startBlackoutCutscene: () => { scope.cutscene.active = true; return true; },
    keepRun: cleared => log.push(`save ${cleared}, heard ${scope.junoHeard}`),
    resetPlayer: () => { scope.checkpoint = null; scope.setAside = false; log.push("reset"); },
    restoreRun: kept => { scope.checkpoint = kept; scope.game.wave = kept.cleared; scope.junoHeard = kept.heard; },
    waitFrame: async () => { if (scope.game.state === "menu") scope.game.transitioning = false; },
    spawnEnemies: async wave => { log.push(`fight ${wave}`); },
    showTransitionCover: () => { scope.covered = true; }, hideTransitionCover: () => { scope.covered = false; },
    setTimeout: done => { done(); }, performance, Promise, Math, Object, console, ...over,
  };
  const names = new Proxy(scope, { has: () => true, get: (o, key) => key === Symbol.unscopables ? undefined : key in o ? o[key] : inert, set: (o, key, value) => { o[key] = value; return true; } });
  assert.equal(flow.length, FLOW.length);
  const code = ts.transpileModule(flow.join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return { scope, log, ...new Function("names", `with (names) { ${code}; return { nextWave, loadRun, beginMission, startIntroCutscene, resetStory }; }`)(names) };
}

test("clearing a wave saves before the visit and again after it", async () => {
  const d = director();
  await d.nextWave();
  assert.deepEqual(d.log, ["save 4, heard 0", "juno_4", "save 4, heard 4", "fight 5"]);
  assert.equal(d.scope.game.state, "playing");
  assert.equal(d.scope.game.transitioning, false);
});

test("the last wave ends the year instead of saving", async () => {
  const d = director();
  d.scope.game.wave = 52;
  await d.nextWave();
  assert.deepEqual(d.log, ["the end"]);
});

for (const from of ["menu", "paused", "dead"]) test(`a save loads from the ${from} state`, async () => {
  const d = director();
  Object.assign(d.scope.game, { state: from, wave: 20, transitioning: from === "paused" });
  await d.loadRun(save({ cleared: 5, heard: 4 }));
  assert.deepEqual(d.log, ["reset", "fight 6"]);
  assert.deepEqual([d.scope.game.state, d.scope.game.wave, d.scope.game.transitioning, d.scope.game.waveSpawning, d.scope.covered], ["playing", 6, false, false, false]);
});

test("a save made before a visit plays it; a blackout keeps its cover for the cutscene", async () => {
  const d = director();
  d.scope.game.state = "menu";
  await d.loadRun(save({ cleared: 4 }));
  assert.deepEqual(d.log, ["reset", "juno_4", "save 4, heard 4", "fight 5"]);
  const dark = director();
  dark.scope.game.state = "menu";
  await dark.loadRun(save({ cleared: 9 }));
  assert.deepEqual([dark.scope.game.wave, dark.scope.covered], [10, true]);
});

test("nothing loads into a multiplayer match or over a fight", async () => {
  const online = director({ net: { active: true } }), busy = director();
  online.scope.game.state = "menu";
  await online.loadRun(save()); await busy.loadRun(save());
  assert.deepEqual([online.log, busy.log], [[], []]);
});

// ── New game ─────────────────────────────────────────────────────────────────
/** At the main menu, after an earlier run that was played, loaded or watched. */
function atMenu(over = {}) {
  const d = director({ missionHasRunState: () => true, startIntroCutscene: undefined, introPlayedThisSession: true, clearArenaEffects: () => { d.log.push("clear"); }, ...over });
  Object.assign(d.scope, { startIntroCutscene: d.startIntroCutscene, hush() {} });
  Object.assign(d.scope.juno, { prologue: () => { d.log.push("prologue"); return () => false; }, hush() {} });
  Object.assign(d.scope.game, { state: "menu", wave: 30 });
  d.scope.resetPlayer = () => { d.resetStory(); d.scope.game.wave = 1; d.log.push("reset"); };
  return d;
}

test("every new game starts from the opening, also after another run", async () => {
  const d = atMenu();
  for (let i = 0; i < 2; i++) {
    d.log.length = 0;
    Object.assign(d.scope, { junoHeard: 26, backFromSave: true, yearOver: true, gameMode: "pvp" });
    Object.assign(d.scope.game, { state: "menu", wave: 30 });
    d.scope.cutscene.active = false;
    await d.beginMission();
    assert.deepEqual(d.log, ["clear", "reset", "fight 1", "prologue"]);
    assert.deepEqual([d.scope.game.state, d.scope.game.wave, d.scope.junoHeard, d.scope.backFromSave, d.scope.yearOver, d.scope.gameMode], ["playing", 1, 0, false, false, "coop"]);
  }
});

test("only the player's own setting skips the opening of a new game", async () => {
  const d = atMenu({ prefs: { storyToasts: true, skipIntro: true } });
  await d.beginMission();
  assert.ok(!d.log.includes("prologue"));
});
