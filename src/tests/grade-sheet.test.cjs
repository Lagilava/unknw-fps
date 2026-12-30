// The colour grading room's values: shifts, scopes, the wheel, and what is copied out. Run: npm run test:grading
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const bundle = code => {
  const mod = { exports: {} };
  new Function("module", "exports", buildSync({ stdin: { contents: code, resolveDir: process.cwd() }, bundle: true, format: "cjs", write: false }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const g = bundle('export * from "./src/modules/grade_sheet.ts"; export * from "./src/modules/color_grade.ts"; export { weatherFor } from "./src/modules/arena_weather.ts";');
const shippedFor = (look, wave) => {
  const plain = look === "cinematic" ? g.filmLook(g.weatherFor(wave).film) : g.STANDARD_LOOK;
  return g.flatten(g.isDark(wave) ? g.blackoutLook(plain) : plain, .09);
};

test("nothing set draws exactly the game's look, and every slider can hold it", () => {
  for (const look of ["default", "cinematic"]) for (const wave of g.ROOM_WAVES) {
    const own = shippedFor(look, wave);
    assert.deepEqual(g.graded(g.emptySheet(), look, wave, own), own);
    for (const f of g.fieldsFor(look)) assert.ok(own[f.key] >= f.min && own[f.key] <= f.max, `${look} ${wave} ${f.key} ${own[f.key]}`);
  }
  assert.deepEqual(g.unflatten(shippedFor("default", 1), g.STANDARD_LOOK), g.STANDARD_LOOK);
});
test("every wave moves together and keeps its own character; blackouts are apart", () => {
  const sheet = g.emptySheet(), at = (w, look = "cinematic") => g.graded(sheet, look, w, shippedFor(look, w)).curve;
  g.setValue(sheet, "cinematic", 1, true, shippedFor("cinematic", 1), "curve", .84); // the game has .74
  assert.equal(at(1), .84); assert.ok(Math.abs(at(3) - .82) < 1e-9);
  assert.equal(at(10), shippedFor("cinematic", 10).curve); assert.equal(at(1, "default"), .5);
  g.setValue(sheet, "cinematic", 3, false, shippedFor("cinematic", 3), "curve", .6);
  assert.equal(at(3), .6); assert.equal(at(1), .84);
  g.setValue(sheet, "cinematic", 3, false, shippedFor("cinematic", 3), "curve", .82);
  assert.ok(!sheet.cinematic["3"], "back where it was leaves nothing behind");
});
test("copied text comes back the same, also from a chat message; nonsense does not", () => {
  const sheet = g.emptySheet();
  g.setValue(sheet, "default", 1, true, shippedFor("default", 1), "exposure", 1);
  g.setValue(sheet, "cinematic", 20, false, shippedFor("cinematic", 20), "shadowB", .02);
  const words = g.sheetText(sheet, shippedFor);
  assert.match(words, /"wave 9"/); assert.match(words, /"exposure": 1/);
  assert.deepEqual(g.parseSheet("here you go:\n" + words + "\nthanks"), sheet);
  assert.equal(g.parseSheet("hello"), null); assert.equal(g.parseSheet('{"a":1}'), null);
  assert.deepEqual(g.readSheet({ default: { all: { exposure: "x", nope: 3 }, 77: { exposure: 1 } } }), g.emptySheet());
});
test("the wheel gives back what it was given and keeps how light the tint is", () => {
  const rgb = [.022, .008, -.016], [x, y] = g.toWheel(rgb), back = g.fromWheel(x, y, rgb);
  rgb.forEach((v, i) => assert.ok(Math.abs(v - back[i]) < 1e-9));
  const red = g.fromWheel(0, 1, [0, 0, 0]); assert.ok(red[0] > 0 && red[1] < 0 && red[2] < 0);
});
