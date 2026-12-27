// Graphics levels: what a new player is given, that a returning one keeps what they had, and that a choice sticks.
const { test, beforeEach } = require("node:test"), assert = require("node:assert"), path = require("node:path"), esbuild = require("esbuild");
const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, "../modules/graphics_level.ts")], bundle: true, write: false, format: "cjs", platform: "node", external: ["three"] });
const mod = { exports: {} }; new Function("module", "exports", "require", out.outputFiles[0].text)(mod, mod.exports, require);
const G = mod.exports, SETTINGS = "settings";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
beforeEach(() => store.clear());
const machine = (over) => ({ chip: "", weak: "", cores: 12, memory: 16, mobile: false, ...over });

test("a new player gets what the machine can carry", () => {
  assert.equal(G.suitableLevel(machine({ chip: "NVIDIA GeForce RTX 3060" })), "high");
  assert.equal(G.suitableLevel(machine({ chip: "Intel Iris Xe Graphics", weak: "built-in" })), "medium");
  assert.equal(G.suitableLevel(machine({ chip: "Intel UHD Graphics 620", weak: "built-in", cores: 8, memory: 8 })), "low");
  assert.equal(G.suitableLevel(machine({ chip: "Intel HD Graphics 4000", weak: "built-in", cores: 4, memory: 4 })), "lowest");
  assert.equal(G.suitableLevel(machine({ weak: "software" })), "lowest");
  assert.equal(G.suitableLevel(machine({ mobile: true, chip: "ANGLE (ARM, Mali-G68, OpenGL ES 3.2)" })), "lowest");
  assert.equal(G.suitableLevel(machine({ mobile: true, chip: "ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)" })), "low");
});
test("a returning player keeps the picture they had", () => assert.equal(G.formerLevel(machine({ chip: "Intel Iris Xe Graphics", weak: "built-in" })), "high"));
test("a choice is kept, and clears the switches that belong to a level", () => {
  store.set(SETTINGS, JSON.stringify({ shadows: false, performanceMode: true, brightness: 1.2 }));
  G.chooseGraphics("medium", SETTINGS);
  assert.equal(G.readGraphics().choice, "medium");
  assert.deepEqual(JSON.parse(store.get(SETTINGS)), { brightness: 1.2 });
});
test("Auto steps down one level at a time; a chosen level never moves", () => {
  G.chooseGraphics("auto", SETTINGS);
  assert.equal(G.lowerAuto(), "low"); assert.equal(G.lowerAuto(), "lowest"); assert.equal(G.lowerAuto(), null);
  G.chooseGraphics("high", SETTINGS);
  assert.equal(G.lowerAuto(), null); assert.equal(G.readGraphics().choice, "high");
});
test("damaged storage is picked again", () => { store.set("rb-graphics-v1", "{\"choice\":\"ultra\"}"); assert.equal(G.readGraphics(), null); });
test("pictures are shrunk to fit a phone, never enlarged", () => {
  const phone = { exports: {} }, built = esbuild.buildSync({ entryPoints: [path.join(__dirname, "../modules/phone.ts")], bundle: true, write: false, format: "cjs", platform: "node", external: ["three"] });
  new Function("module", "exports", "require", built.outputFiles[0].text)(phone, phone.exports, require);
  const { keptSize } = phone.exports;
  assert.deepEqual(keptSize(3072, 1536, 1024, true), [1024, 512]);
  assert.deepEqual(keptSize(1024, 1024, 1024, true), [512, 512]);
  assert.deepEqual(keptSize(1024, 1024, 1024, false), [1024, 1024]);
  assert.deepEqual(keptSize(256, 128, 1024, true), [256, 128]);
});
