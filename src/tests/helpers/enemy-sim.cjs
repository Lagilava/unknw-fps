// Runs the game's real enemy AI (updateEnemies and everything it calls, lifted out of
// three_fps_game.ts) on the real map's collision data, with no browser or renderer.
// Movement, navigation and crowd code is the shipped code; effects, sound, attacks and
// animation are inert stubs. Lets a test watch hundreds of simulated seconds of walking.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { buildSync } = require("esbuild");
const THREE = require("three");

const SRC = path.resolve(__dirname, "../..");
const read = file => fs.readFileSync(path.join(SRC, file), "utf8");

// Code that must be real. Anything else the AI touches resolves to an inert stub.
const REAL = `updateEnemies updateEnemyBrain updateZombieCombatState updateClonedGhostCombatState
  updateWardenCombatState updateSeraphCombatState updateCherubCombatState getSiegeSmartThinkDelay
  setSiegeSmartTarget runSiegeSmartUnstuckScan refreshSiegeSmartPlan refreshClonedGhostSmartPlan
  tryMoveEnemy bodyGap settleGaps solidToPlayer solveBodies enemyPathBlocked enemyBlockedAt getEnemyCollisionRadius propBlocksAt
  resolveClonedGhostPlayerControls hasLineOfSightWorld getDroneTactics
  crowdGap separateBody resolveCrowdContacts considerLeader updateCrowdSpacing
  choosePassingLane updateSquadFormations pickSquadOrbitDir prepareEnemyForSpawn getDroneAnimProfile
  getWaveSpeedScale scaleDamageRange clamp clamp01 dampValue angleDelta yawFromDirection
  enemyRouteTarget steerEnemyVelocity freeBlockedEnemy getEnemyNav enemyNavBlocked
  getSquadAI enemySees solidHeightAt getSolidProps takeStation recoverEnemy playShock beginShock playAct beginAct moveDodge giveCharacter dropEnemyAbilities enemyAction isAway tryHunt endHunt huntArrives updateHunt huntCuts fadeTelegraphRing
  updateWardenBarrage fireSiegeLightning fireWardenArcLance fireWardenStormNova dropRoofed tryDrop endDrop fallBack updateDrop dropHits
  updateZombieStrike landEnemyBlow heldAlready slipsAway letGo bodyOf frameOf canHold
  updateEnemySounds updateBlowVoice updateDroneSounds newEnemySound silenceEnemy playBodyCue enemyVoiceKind sfxEnemyVoice sfxHit playFoe crewSay`.split(/\s+/);
const REAL_CONSTS = `BODY_GAP dropGround JUMP_GRAVITY huntGround huntFrom huntTo EMP_SECONDS SIEGE_SMART_THINK_MIN SIEGE_SMART_THINK_MAX SIEGE_SMART_UNSTUCK_SCAN_INTERVAL
  ANGEL_MAX_DRIFT_MUL formationClock neighbourGrid spareCells ENEMY_TYPES
  CLONED_GHOST_TYPE_NAME PLAYER_FOOT_CLEARANCE enemyNav enemyNavColliders squadAI solidProps steeredVelocity ENEMY_WALK_RADIUS_MAX
  HOVER_VOLUME CHARGE_SECONDS LINE_RANK ON_THE_FRAME BADLY_HURT HEAVY_GUNS enemySounds enemySoundTimer nextIdleAt nextScreamAt HUM_RANGE STEP_RANGE`.split(/\s+/);

const stub = new Proxy(function () {}, {
  get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? function* () {} : key === "then" ? undefined : stub,
  set: () => true, apply: () => undefined, construct: () => stub,
});

/** MAP, exterior footprints and prop boxes, exactly as the game registers them. */
async function loadWorld() {
  const canvasContext = new Proxy({}, {
    get: (_, key) => key === "createRadialGradient" || key === "createLinearGradient" || key === "createPattern" ? () => ({ addColorStop() {} })
      : key === "measureText" ? () => ({ width: 10 })
      : key === "getImageData" || key === "createImageData"
      ? (a, b, w, h) => ({ data: new Uint8ClampedArray(4 * (w || a) * (h || b)) }) : stub,
    set: () => true,
  });
  const window = {}, sandbox = {
    window, console: { ...console, warn() {}, log() {} }, setTimeout, performance,
    localStorage: { getItem: () => null, setItem() {} },
    document: { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => canvasContext }) },
    location: { search: "" }, navigator: {}, URLSearchParams,
  };
  Object.assign(window, sandbox);
  vm.createContext(sandbox);
  vm.runInContext(read("environment.js"), sandbox);
  vm.runInContext(read("exterior_map.js"), sandbox);
  // The street's cars and trees are placed from GLBs; a unit box stands in for each.
  window.__rbCreateGLTFLoader = () => ({
    load: (_url, done) => done({ scene: new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())) }),
  });
  const renderer = { capabilities: { getMaxAnisotropy: () => 1, maxTextureSize: 4096 } };
  const RealLoader = THREE.TextureLoader;
  const three = { ...THREE, TextureLoader: class extends RealLoader { load() { return new THREE.Texture(); } } };
  let exteriorError = null;
  try { await window.buildExteriorPlayArea(three, new THREE.Scene(), renderer); } catch (e) { exteriorError = e; }

  const glb = fs.readFileSync(path.join(SRC, "../assets/world/interior-set.glb"));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const props = json.scenes[json.scene || 0].extras.colliders
    .map(([minX, maxX, minZ, maxZ, minY, maxY]) => ({ minX, maxX, minZ, maxZ, minY, maxY }));
  props.push({ minX: -1, maxX: 1, minZ: 4.3, maxZ: 5.6, minY: 0, maxY: 1.8 }); // mystery box
  return { env: window.RoomBreachEnvironment, window, footprints: window.__extMapFootprints, props, exteriorError };
}

function extractGame() {
  const text = read("three_fps_game.ts");
  const file = ts.createSourceFile("game.ts", text, ts.ScriptTarget.Latest, true);
  const parts = [], found = new Set();
  const visit = node => {
    if (ts.isFunctionDeclaration(node) && node.name && REAL.includes(node.name.text) && !found.has(node.name.text)) {
      found.add(node.name.text); parts.push(node.getText(file)); return;
    }
    if (ts.isVariableStatement(node)) for (const d of node.declarationList.declarations) {
      const name = d.name.getText(file);
      if (REAL_CONSTS.includes(name) && !found.has(name)) { found.add(name); parts.unshift(`var ${d.getText(file)};`); }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return ts.transpileModule(parts.join("\n"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
}

/** One of the game's own modules, bundled for Node. */
function loadModule(name) {
  const { outputFiles } = buildSync({ entryPoints: [path.join(SRC, name)], bundle: true, write: false, format: "cjs" });
  const module = { exports: {} };
  vm.runInNewContext(outputFiles[0].text, { module, exports: module.exports, Math, performance });
  return module.exports;
}

/** The zombie's Blender moves without its body: which blow, and when it lands. */
let zombieMotion;
function zombieActs() {
  const { STRAINS, dealStrain, readZombieMotion } = zombieMotion.code, strain = STRAINS[dealStrain()], moves = zombieMotion.moves;
  return { strain, setDead() {}, lift() {}, holdOf: name => moves[name]?.hold, roomOf: name => moves[name]?.room, missed(strike) { const m = moves[strike.name + "Miss"]; if (m) { strike.name += "Miss"; strike.seconds = m.seconds; } }, prowlSpeed: moves[strain.prowl]?.speed ?? .5, chooseBlow(leap, barred) {
    const from = leap ? ["pounce"] : strain.blows.filter(n => !(barred && ["latch", "climb"].includes(n))), name = from[Math.floor(Math.random() * from.length)];
    return { name, time: 0, hits: moves[name].hits, seconds: moves[name].seconds, landed: 0 };
  } };
}
function loadZombieMoves() {
  const code = loadModule("modules/zombie_motion.ts"), file = path.join(SRC, "../assets/zombies/motion.json.gz");
  return zombieMotion ??= { code, moves: code.readZombieMotion(THREE, JSON.parse(require("node:zlib").gunzipSync(require("node:fs").readFileSync(file)))) };
}

const TYPE_BODY = {
  "Siege Drone": { siegeCharacterModel: true, collisionRadius: 0.92, collisionMinY: 0.04, collisionMaxY: 3 },
  "Blink Seraph": { siegeCharacterModel: true, collisionRadius: 0.8, collisionMinY: 0.04, collisionMaxY: 3 },
  "Null Cherub": { siegeCharacterModel: true, collisionRadius: 0.8, collisionMinY: 0.04, collisionMaxY: 3 },
  "Zombie": { zombieCharacterModel: true, collisionRadius: 0.9, collisionMinY: 0.04, collisionMaxY: 1.9 },
  "Cloned Ghost": { clonedGhostModel: true, collisionRadius: 0.36, collisionMinY: 0.3, collisionMaxY: 1.65 },
};

async function createSim({ seed = 1, hunts = false, arms = false, audio = { play() {} } } = {}) {
  const world = await loadWorld();
  const { env } = world, half = env.CELL / 2;
  const boxes = world.footprints.filter(c => c.hw > 0 && c.hd > 0).map(c => ({ x: c.x, z: c.z, hw: c.hw, hd: c.hd }));
  for (let y = 0; y < env.MAP_H; y++) for (let x = 0; x < env.MAP_W; x++)
    if (env.MAP[y][x] === "#") { const p = env.mapToWorld(x, y); boxes.push({ x: p.x, z: p.z, hw: half, hd: half }); }

  let state = seed >>> 0;
  const random = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const math = Object.create(Math, { random: { value: random } });
  let clock = 0;

  const player = { x: 0, z: 0, vx: 0, vz: 0 };
  const live = [], blows = [];
  const scope = Object.assign(Object.create(null), {
    ...loadModule("modules/enemy_nav.ts"), ...loadModule("modules/combat_impact.ts"), ...loadModule("modules/zombie_hold.ts"),
    ...loadModule("modules/ai/squad_director.ts"), ...loadModule("modules/ai/squad_calls.ts"), ...loadModule("modules/ai/seraph_hunt.ts"), ...loadModule("modules/ai/warden_drop.ts"), ...loadModule("modules/ai/crew_characters.ts"), MOVES: loadModule("modules/body_moves.ts").MOVES, ...loadModule("modules/ai/navigation_recovery.ts"),
    THREE, Math: math, Number, Object, Array, Map, Set, Infinity, NaN, undefined, Float32Array, Int16Array, console,
    performance: { now: () => clock * 1000 }, slowTime: { get clock() { return clock; }, scale: 1 },
    window: world.window, scene: { userData: { propColliders: world.props } },
    ...env, PLAYER_H: 1.65, lowEndMode: false, performanceModeEnabled: false,
    DRONE_LOD_NEAR: 14, DRONE_LOD_FAR: 28, ENEMY_PHYSICS_COLLISION: true, devFreezeEnemies: false,
    gp: (_k, fallback) => fallback, getEnemyAggroRange: () => 200,
    physicsBlocksAt: (x, z, r) => boxes.some(b => {
      const dx = Math.max(0, Math.abs(x - b.x) - b.hw), dz = Math.max(0, Math.abs(z - b.z) - b.hd);
      return dx * dx + dz * dz < r * r;
    }),
    yaw: { position: { get x() { return player.x; }, get z() { return player.z; }, set x(v) { player.x = v; }, set z(v) { player.z = v; } }, rotation: { get y() { return player.turn || 0; } } },
    victimFrame: { x: 0, z: 0, turn: 0 }, holdStand: { x: 0, z: 0, turn: 0 },
    getCoopEnemyTarget: () => ({ id: "local", ...player }),
    ZOMBIE_MOVES: loadZombieMoves().moves, audio, chestOf: e => ({ x: e.mesh.position.x, y: e.mesh.position.y + 1.4, z: e.mesh.position.z }), pointAt: (x, y, z) => ({ x, y, z }),
    ...loadModule("modules/gun_config.ts"),
    getLightningTint: () => ({}), updateNullCherubMegaBlast: () => false, blackoutGodMode: () => false, moves: { safe: false, rolling: false, sliding: false, stand() {} },
    applyCoopTargetDamage: (_target, amount, _options) => { blows.push({ time: clock, amount, by: _options?.sx }); return false; },
    liveEnemies: live, enemies: live, setEnemyAlive: (e, alive) => { e.alive = alive; },
    cutscene: { active: false }, darkWaveActive: false, remotePlayers: new Map(), soundLure: { until: 0 }, game: { state: "playing", wave: 1, frame: 0 },
    ai: { initialized: false }, lightingState: {}, cameraFX: {}, player: { hp: 100, radius: .32, jumpOffset: 0, grounded: true, auraTimer: 0, auraDamageTick: 0, unlimitedHealth: true, speed: 3.5, sprintSpeed: 6.3 },
  });
  const missing = new Set();
  const lookup = new Proxy(scope, {
    has: (_, key) => typeof key === "string",
    get: (t, key) => { if (key in t) return t[key]; if (typeof key === "string") missing.add(key); return key === Symbol.unscopables ? undefined : stub; },
    set: (t, key, value) => { t[key] = value; return true; },
  });
  // `var`/function declarations inside `with` do not land on the scope, so copy them out.
  const code = extractGame();
  const names = [...REAL, ...REAL_CONSTS.filter(n => n !== "formationClock")];
  const game = new Function("scope", `with (scope) { return (function () { ${code}
    return { ${names.map(n => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(", ")} }; })(); }`)(lookup);

  return {
    world, boxes, player, live, blows, game, missing, scope,
    get time() { return clock; },
    spawn(typeName, x, z, wave = 1) {
      const type = game.ENEMY_TYPES.find(t => t.name === typeName) || game.ENEMY_TYPES.find(t => t.clonedGhost);
      const mesh = new THREE.Group();
      Object.assign(mesh.userData, TYPE_BODY[typeName]);
      if (typeName === "Zombie") mesh.userData.zombieAnim = zombieActs();
      const e = { mesh, barrageQueue: [] };
      game.prepareEnemyForSpawn(e, type, { x, z }, wave, 1);
      e.lightning = e.emp = null; e.ranged = type.ranged ? { ...type.ranged } : null;
      if (!hunts) e.teleport = null;
      if (type.lightning) e.lightning = arms ? { ...type.lightning } : { range: 0, cooldown: 4 };
      if (!arms) e.barrageCooldown = e.dropCooldown = Infinity;
      live.push(e);
      return e;
    },
    step(dt = 1 / 60) { clock += dt; scope.game.frame++; game.settleGaps(dt); game.updateEnemies(dt); },
  };
}

module.exports = { createSim, loadModule, loadWorld, loadZombieMoves };
