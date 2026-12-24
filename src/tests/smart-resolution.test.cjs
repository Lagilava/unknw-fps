// The resolution picker against pretend graphics chips: does it reach 60 fps, settle, and leave fast machines alone?
const { test } = require("node:test"), assert = require("node:assert"), path = require("node:path"), esbuild = require("esbuild");
const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, "../modules/upscale.ts")], bundle: true, write: false, format: "cjs", platform: "node" });
const mod = { exports: {} }; new Function("module", "exports", "require", out.outputFiles[0].text)(mod, mod.exports, require);

/** `gpu` = ms at full size (a quarter of it fixed), `cpu` = ms of game code. */
function play({ gpu, cpu = 6, seconds = 240, timer = true, cap = 1.1, start = 1 }) {
  const smart = mod.exports.createSmartResolution(), seen = [];
  let scale = start;
  for (let t = 0; t < seconds; t++) {
    const load = typeof gpu === "function" ? gpu(t) : gpu, ms = load * (.25 + .75 * scale * scale);
    const fps = Math.min(60, 1000 / Math.max(ms * 1.15, cpu));
    scale = smart.next(scale, cap, { seconds: 1, fps, targetFps: 60, gpuMs: timer ? ms : null, cpuMs: cpu });
    seen.push(scale);
  }
  const changes = seen.filter((v, i) => i && v !== seen[i - 1]).length;
  return { scale, seen, changes, lowest: Math.min(...seen) };
}

test("a strong chip always gets the full picture", () => { assert.ok(play({ gpu: 5 }).lowest >= 1); assert.equal(play({ gpu: 13 }).lowest, 1); });
test("a weak chip is brought back to speed and stays put", () => {
  const r = play({ gpu: 20 });
  assert.ok(r.scale < 1 && r.scale > .67, `settled at ${r.scale}`); assert.ok(r.changes <= 4, `${r.changes} changes`);
});
test("never below the floor", () => assert.equal(play({ gpu: 90 }).lowest, .67));
test("a slow processor does not cost picture", () => { assert.equal(play({ gpu: 8, cpu: 30 }).lowest >= 1, true); assert.equal(play({ gpu: 8, cpu: 30, timer: false }).lowest, 1); });
test("full size comes back after a heavy moment", () => assert.ok(play({ gpu: (t) => (t < 40 ? 30 : 7) }).scale >= 1));
test("works without a chip timer, and does not hunt", () => { const r = play({ gpu: 22, timer: false }); assert.ok(r.lowest < 1); assert.ok(r.changes <= 14, `${r.changes} changes`); });
test("the player's own limit is kept", () => { assert.ok(Math.max(...play({ gpu: 4, cap: .8, start: .8 }).seen) <= .8); assert.equal(play({ gpu: 90, cap: .5, start: .5 }).scale, .5); });
