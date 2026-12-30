// The zombies' arms do what arms do (reported: "the zombie hands can do 360 movements"), and what has you really has you.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { loadZombieMoves } = require("./helpers/enemy-sim.cjs");
const THREE = require("three");

const { moves } = loadZombieMoves(), plain = n => n.replace(/^mixamorig:?/, "");
const raw = fs.readFileSync(path.join(__dirname, "../../assets/zombies/parasite_zombie.glb"));
const nodes = JSON.parse(raw.toString("utf8", 20, 20 + raw.readUInt32LE(12))).nodes;
const node = name => nodes.find(n => plain(n.name || "") === name);
const rest = name => new THREE.Quaternion(...(node(name).rotation || [0, 0, 0, 1])).invert(), along = name => new THREE.Vector3(...node(name).translation).normalize();
const DEG = 180 / Math.PI, wrap = a => ((a + 180) % 360 + 360) % 360 - 180;

/** Per frame: how far the wrist is folded, and how far the hand is turned about the forearm. */
function arm(move, side) {
  const track = b => { const t = move.clip.tracks.find(t => plain(t.name.split(".")[0]) === b && t.name.endsWith("quaternion")); return i => { const k = t.times.length > 1 ? i * 4 : 0; return new THREE.Quaternion(t.values[k], t.values[k + 1], t.values[k + 2], t.values[k + 3]); }; };
  const fore = track(side + "ForeArm"), hand = track(side + "Hand"), r = rest(side + "ForeArm"), h = rest(side + "Hand"), to = along(side + "Hand"), fingers = along(side + "HandMiddle1");
  const out = [], turn = (q, axis) => 2 * Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w) * DEG;
  const straight = fingers.clone().applyQuaternion(h.clone().invert()).angleTo(to) * DEG;
  for (let i = 0; i < move.frames; i++) {
    const wrist = hand(i), fold = fingers.clone().applyQuaternion(wrist).angleTo(to) * DEG - straight;
    out.push({ fold, spin: wrap(turn(r.clone().multiply(fore(i)), to) + turn(h.clone().multiply(wrist), fingers)) });
  }
  return out;
}

test("no wrist folds flat and no forearm spins, in any move", () => {
  const bad = [];
  for (const [name, move] of Object.entries(moves)) for (const side of ["Left", "Right"]) {
    const frames = arm({ ...move, frames: move.frames || Math.round(move.seconds * 30) + (move.loop ? 0 : 1) }, side), folded = Math.max(...frames.map(f => f.fold));
    let step = 0; for (let i = 1; i < frames.length; i++) step = Math.max(step, Math.abs(wrap(frames[i].spin - frames[i - 1].spin)));
    if (folded > 72) bad.push(`${name} ${side}: wrist ${folded.toFixed(0)}`);
    if (step > 75) bad.push(`${name} ${side}: turns ${step.toFixed(0)} in a frame`);
  }
  assert.deepEqual(bad, []);
});

test("every blow knows how near it may stand, and every hold what it holds", () => {
  for (const [name, move] of Object.entries(moves)) if (move.hits?.length && !move.loop && !name.startsWith("rise") && name !== "pounceMiss") assert.ok(move.room || move.hold, `${name} was not measured against the player`);
  for (const name of ["latch", "pounce", "climb"]) {
    const { path: way, grips } = moves[name].hold;
    assert.deepEqual(new Set(grips.map(g => g.part)), new Set(["Head", "LeftHand", "RightHand"]), name);
    for (let i = 0; i < way.length; i++) assert.ok(Number.isFinite(way[i]));
  }
});
