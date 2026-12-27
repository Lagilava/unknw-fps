// When Lucan Vey speaks, and when he holds his tongue. Run: npm run test:sound
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");

async function vey(over = {}) {
  const code = buildSync({ entryPoints: ["src/modules/vey.ts"], bundle: true, format: "esm", write: false }).outputFiles[0].text;
  const { createVey } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const log = [], clock = { now: 0 };
  const host = createVey({ load: async () => 2, play: name => (log.push(name), { stop() { log.push("stopped"); } }), caption() {},
    allowed: () => true, amount: () => "often", now: () => clock.now, random: () => 0, ...over });
  return { host, log, clock, settle: () => new Promise(r => setTimeout(r, 5)) };
}

test("he rests between remarks, and a death breaks in on him", async () => {
  const { host, log, clock, settle } = await vey();
  assert.ok(host.say("clear")); await settle();
  clock.now = 5;
  assert.equal(host.say("wave"), null);
  clock.now = 14;
  assert.ok(host.say("wave")); await settle();
  assert.ok(host.say("death")); await settle();
  assert.equal(log.filter(l => l === "stopped").length, 2, "each new remark ends the one before");
  assert.match(log.at(-1), /^vey_death_/);
});

test("every line of a moment is heard before one comes round again", async () => {
  const { host, clock } = await vey();
  const said = [];
  for (let i = 0; i < 14; i++) { clock.now += 100; said.push(host.say("clear")); }
  assert.equal(new Set(said.slice(0, 7)).size, 7);
  assert.equal(new Set(said.slice(7)).size, 7);
});

test("a remark that comes too late, or in the wrong place, is dropped", async () => {
  let arrive;
  const slow = await vey({ load: () => new Promise(r => { arrive = r; }) });
  slow.host.say("streak"); slow.clock.now = 4; arrive(2); await slow.settle(); await slow.settle();
  assert.deepEqual(slow.log, []);
  const scene = await vey({ allowed: () => false });
  scene.host.say("streak"); await scene.settle();
  assert.deepEqual(scene.log, []);
  assert.equal((await vey({ amount: () => "off" })).host.say("death"), null);
});

test("the second upgrade is never called another one", async () => {
  const { host, clock } = await vey();
  for (let i = 0; i < 6; i++) { clock.now += 100; assert.doesNotMatch(host.say("pack", { first: 2 }), /Another/); }
  clock.now += 100; assert.match(host.say("pack"), /Another/);
});
