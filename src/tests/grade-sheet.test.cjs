// The colour grading room's values: shifts, scopes, the wheel, and what is copied out. Run: npm run test:grading
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const bundle = code => {
  const mod = { exports: {} };
  new Function("module", "exports", buildSync({ stdin: { contents: code, resolveDir: process.cwd() }, bundle: true, format: "cjs", write: false }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const g = bundle('export * from "./src/modules/grade_sheet.ts"; export * from "./src/modules/color_grade.ts"; export * from "./src/modules/film_colours.ts"; export { weatherFor } from "./src/modules/arena_weather.ts";');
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
  g.setValue(sheet, "cinematic", 1, true, shippedFor("cinematic", 1), "curve", .35); // the game has .25
  assert.equal(at(1), .35); assert.ok(Math.abs(at(3) - .33) < 1e-9);
  assert.equal(at(10), shippedFor("cinematic", 10).curve); assert.equal(at(1, "default"), .5);
  g.setValue(sheet, "cinematic", 3, false, shippedFor("cinematic", 3), "curve", .6);
  assert.equal(at(3), .6); assert.equal(at(1), .35);
  g.setValue(sheet, "cinematic", 3, false, shippedFor("cinematic", 3), "curve", .33);
  assert.ok(!sheet.cinematic["3"], "back where it was leaves nothing behind");
});
test("copied text comes back the same, also from a chat message; nonsense does not", () => {
  const sheet = g.emptySheet();
  g.setValue(sheet, "default", 1, true, shippedFor("default", 1), "exposure", 1);
  g.setValue(sheet, "cinematic", 20, false, shippedFor("cinematic", 20), "shadowB", .02);
  const words = g.sheetText(sheet, shippedFor);
  assert.match(words, /"wave 9"/); assert.match(words, /"exposure": 1/);
  assert.equal(g.parseSheet(words.replace(g.GRADES_SINCE, "2026-01-01")), null, "shifts from older grades would be added twice");
  assert.deepEqual(g.parseSheet("here you go:\n" + words + "\nthanks"), sheet);
  assert.equal(g.parseSheet("hello"), null); assert.equal(g.parseSheet('{"a":1}'), null);
  assert.deepEqual(g.readSheet({ default: { all: { exposure: "x", nope: 3 }, 77: { exposure: 1 } } }), g.emptySheet());
});
test("the wheel gives back what it was given and keeps how light the tint is", () => {
  const rgb = [.022, .008, -.016], [x, y] = g.toWheel(rgb), back = g.fromWheel(x, y, rgb);
  rgb.forEach((v, i) => assert.ok(Math.abs(v - back[i]) < 1e-9));
  const red = g.fromWheel(0, 1, [0, 0, 0]); assert.ok(red[0] > 0 && red[1] < 0 && red[2] < 0);
});
test("the game draws the grades Lagilava set on 2026-12-30", () => {
  const dark = { exposure: .73, curve: 1.04, gamma: 1.28, blackPoint: -.1, whitePoint: .84 }, film = { exposure: .65, gamma: 1.28, blackPoint: -.013, whitePoint: .9 };
  const filmDark = { exposure: .6, curve: .46, gamma: 1.28, blackPoint: .013, whitePoint: .89 };
  const curve = { 0: .21, 1: .25, 2: .15, 3: .23, 4: .15, 5: .25, 6: .15, 7: .15, 8: .25, 9: .46 }, black = { 8: -.005, 9: .012 };
  const holds = (look, wave, want) => { const own = shippedFor(look, wave); for (const k in want) assert.ok(Math.abs(own[k] - want[k]) < 1e-6, `${look} ${wave} ${k}: ${own[k]}, not ${want[k]}`); };
  for (const wave of g.ROOM_WAVES) {
    holds("default", wave, g.isDark(wave) ? dark : { exposure: .92, curve: .5, gamma: 1, blackPoint: .1, whitePoint: 1 });
    holds("cinematic", wave, g.isDark(wave) ? filmDark : { ...film, curve: curve[wave], blackPoint: black[wave] ?? film.blackPoint });
  }
});
test("the recorded films are turned into the game's grade", () => {
  const eye = { x: 1.03, y: 1, z: .96 };
  assert.equal(g.matchFilm(g.RECORDED_LOOK, g.RECORDED_LOOK, eye), null, "nothing to do for the look they were filmed in");
  for (const [name, from, to] of [
    ["day", g.RECORDED_LOOK, g.STANDARD_LOOK], ["day, cinematic", g.RECORDED_LOOK, g.filmLook(g.weatherFor(1).film)],
    ["dark", g.RECORDED_DARK, g.blackoutLook(g.STANDARD_LOOK)], ["dark, cinematic", g.RECORDED_DARK, g.blackoutLook(g.CINEMATIC_LOOK)],
  ]) {
    const match = g.matchFilm(from, to, eye); let sum = 0, worst = 0, n = 0;
    for (let v = .004; v < 3; v *= 1.3) for (const rgb of [[1, 1, 1], [1, .8, .6], [.6, .8, 1], [.8, 1, .8], [1, .5, .3]]) {
      const hdr = rgb.map(c => c * v), a = g.throughFilm(match, g.gradeColour(hdr, from, eye)), b = g.gradeColour(hdr, to, eye);
      a.forEach((c, i) => { const off = Math.abs(c - b[i]); sum += off; n++; worst = Math.max(worst, off); });
    }
    console.log(`  ${name}: off by ${(sum / n * 255).toFixed(1)} of 255 on average, ${(worst * 255).toFixed(0)} at worst`);
    assert.ok(sum / n < .02, name);
  }
});
