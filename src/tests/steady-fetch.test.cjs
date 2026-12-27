// The start of the game must survive a bad connection: a download that breaks off or goes quiet is asked for again.
const test = require("node:test"), assert = require("node:assert"), path = require("node:path"), fs = require("node:fs");
const { build } = require("esbuild");
const load = async () => {
  const { outputFiles } = await build({ entryPoints: [path.join(__dirname, "../modules/steady_fetch.ts")], bundle: true, write: false, format: "cjs" });
  const module = { exports: {} }; new Function("module", "exports", outputFiles[0].text)(module, module.exports); return module.exports;
};
const PAGE = "https://game.test/play/", FILE = "../assets/a.glb", quick = async () => {};
const broken = () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(3)); c.error(new TypeError("cut off")); } }));

test("a download that breaks off half way is asked for again and arrives whole", async () => {
  const { steadyFetch } = await load(); let asked = 0;
  const get = steadyFetch(async () => ++asked < 3 ? broken() : new Response("whole", { headers: { "content-type": "model/x" } }), () => PAGE, quick);
  const answer = await get(FILE);
  assert.equal(await answer.text(), "whole"); assert.equal(answer.headers.get("content-type"), "model/x"); assert.equal(asked, 3);
});
test("it gives up in the end, so the stand-ins can take over", async () => {
  const { steadyFetch, TRIES } = await load(); let asked = 0;
  await assert.rejects(steadyFetch(async () => { asked++; throw new TypeError("no line"); }, () => PAGE, quick)(FILE)); assert.equal(asked, TRIES);
});
test("a missing file is not asked for twice, and other sites are left alone", async () => {
  const { steadyFetch } = await load(); let asked = 0; const init = {};
  const get = steadyFetch(async (_, given) => { asked++; return new Response("", { status: given === init ? 201 : 404 }); }, () => PAGE, quick);
  assert.equal((await get(FILE)).status, 404); assert.equal(asked, 1);
  assert.equal((await get("https://other.test/assets/x", init)).status, 201);
});
test("whoever asked can still call it off", async () => {
  const { steadyFetch } = await load(); let asked = 0; const stop = new AbortController();
  const get = steadyFetch((_, { signal }) => { asked++; return new Promise((_, no) => signal.addEventListener("abort", () => no(new DOMException("off", "AbortError")))); }, () => PAGE, quick);
  const got = get(FILE, { signal: stop.signal }); setTimeout(() => stop.abort(), 10);
  await assert.rejects(got); assert.equal(asked, 1);
});
test("a request that goes quiet is started again", async t => {
  const { steadyFetch, QUIET } = await load(); t.mock.timers.enable({ apis: ["setInterval"] }); let asked = 0;
  const get = steadyFetch((_, { signal }) => ++asked > 1 ? Promise.resolve(new Response("here")) : new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("quiet")))), () => PAGE, quick);
  const got = get(FILE); await new Promise(setImmediate); t.mock.timers.tick(QUIET.everything * 1000 + 1000);
  assert.equal(await (await got).text(), "here"); assert.equal(asked, 2);
});
test("a slow line is left to finish", async () => {
  const { hangs } = await load();
  assert.equal(hangs(19, 2, true), false); assert.equal(hangs(39, 2, false), false); assert.equal(hangs(70, 2, false, 2), false);
  assert.equal(hangs(10, 10, false), true); assert.equal(hangs(40, 2, false), true); assert.equal(hangs(3, 10, true), false);
});
