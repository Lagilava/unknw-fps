// The Pack-a-Punch press and the mystery box keep one clock between the hands, the machine, the sound and the show. Run: npm run test:bench
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { buildSync } = require("esbuild");

const load = file => {
  const mod = { exports: {} };
  new Function("module", "exports", buildSync({ entryPoints: [file], bundle: true, format: "cjs", write: false }).outputFiles[0].text)(mod, mod.exports);
  return mod.exports;
};
const { PRESS, BOX, pressMotion, lidByHand, boxShow, isRare } = load("src/modules/workbench.ts");
const { WORK_CLIPS, WORK_FPS, WORK_ARMS } = load("src/modules/hand_work_clip.ts");
const { WORK_STAND } = load("src/modules/hand_work.ts");
const GUNS = ["pistol", "rifle", "shotgun", "smg", "sniper", "lmg", "dmr", "akimbo", "flak"];

test("the press comes down on the two hammer blows of its sound", () => {
  const line = fs.readFileSync("src/scripts/audio/build-sfx.py", "utf8").split("\n").find(l => l.includes('out("pack_upgrade"'));
  const blows = [...line.matchAll(/\(hammer, -?\d+, ([.\d]+)\)/g)].map(m => +m[1] + PRESS.sound);
  assert.equal(blows.length, 2);
  blows.forEach((at, i) => assert.ok(Math.abs(at - PRESS.blows[i]) < .02, `blow ${i} sounds at ${at}`));
  for (const level of [1, 7]) for (const at of PRESS.blows) {
    assert.ok(pressMotion(at - .06, level).head > .1, "wound up just before");
    assert.ok(Math.abs(pressMotion(at, level).head + .09) < .002, "down on the frame of the blow");
  }
  assert.ok(pressMotion(1, 7).head > pressMotion(1, 1).head, "it winds higher for a better gun");
});
test("the shutter is shut for both blows and open for the hands", () => {
  for (const at of PRESS.blows) assert.equal(pressMotion(at).shutter, 1);
  for (const at of [0, PRESS.bite, PRESS.grab, 3]) assert.equal(pressMotion(at).shutter, 0);
  const rest = pressMotion(PRESS.seconds);
  assert.ok(Math.abs(rest.head) < 1e-6 && rest.heat < .1);
});
test("the hands were animated to the same times and places", () => {
  const script = fs.readFileSync("src/scripts/animate-hand-work.py", "utf8");
  assert.equal(+script.match(/^STAND=([.\d]+)/m)[1], WORK_STAND.pack);
  assert.equal(+script.match(/^BOX=([.\d]+)/m)[1], WORK_STAND.box);
  assert.ok((WORK_CLIPS.pack.length - 1) / WORK_FPS > PRESS.grab + .5);
  assert.ok((WORK_CLIPS.box.length - 1) / WORK_FPS > BOX.take + .3);
  for (const rows of Object.values(WORK_CLIPS)) for (const row of rows) { assert.equal(row.length, 19 + WORK_ARMS.length * 4); assert.ok(row.every(Number.isFinite)); }
});
test("the lid only goes up, and is up before the first gun", () => {
  for (let t = BOX.heave; t < BOX.flung; t += .01) assert.ok(lidByHand(t + .01) >= lidByHand(t) - 1e-9);
  assert.equal(lidByHand(0), 0);
  assert.ok(BOX.first >= BOX.flung);
});
test("the box slows down, nearly gives a rare one, and never shows the prize early", () => {
  let seed = 1; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const prize of [...GUNS, null]) for (let n = 0; n < 20; n++) {
    const show = boxShow(GUNS, prize, random), gaps = show.slice(1).map((s, i) => s.at - show[i].at);
    assert.ok(show.length > 6);
    show.forEach((s, i) => { assert.ok(GUNS.includes(s.gun) && s.gun !== prize); if (i) assert.notEqual(s.gun, show[i - 1].gun); });
    for (let i = 1; i < gaps.length - 1; i++) assert.ok(gaps[i] > gaps[i - 1]);
    const last = show.at(-1);
    assert.equal(last.at, BOX.near); assert.ok(isRare(last.gun));
    assert.ok(BOX.pick - last.at > .5, "long enough to hope");
  }
});
