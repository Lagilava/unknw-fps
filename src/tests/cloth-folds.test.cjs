// The player's folds (assets/models/player-folds.bin.gz) belong to the clothes of assets/Pete.glb, point for point.
// Fails when the model was rebuilt and src/scripts/player_folds/build.py was not run again.
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), zlib = require("node:zlib"), path = require("node:path");
const root = path.join(__dirname, "../..");

const data = zlib.gunzipSync(fs.readFileSync(path.join(root, "assets/models/player-folds.bin.gz")));
const size = data.readUInt32LE(0), folds = JSON.parse(data.toString("utf8", 4, 4 + size));
const glb = fs.readFileSync(path.join(root, "assets/Pete.glb")), model = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
const read = (list, k) => { const [kind, at] = list, o = 4 + size + at; return kind === "i16" ? data.readInt16LE(o + k * 2) : kind === "u16" ? data.readUInt16LE(o + k * 2) : data.readInt8(o + k); };

test("the folds fit the player's clothes", () => {
  for (const name of ["Ch17_Pants", "Ch17_Shirt", "Ch17_Vest"]) {
    const node = model.nodes.find(n => n.name === name && n.mesh !== undefined), part = model.meshes[node.mesh].primitives[0];
    assert.equal(folds[name].from, model.accessors[part.attributes.POSITION].count, name);
    assert.equal(folds[name].lists.index[2], model.accessors[part.indices].count * 4, name);
  }
});

test("no fold moves the cloth further than cloth goes, and every number is there", () => {
  for (const [name, { from, lists }] of Object.entries(folds)) {
    const count = from + lists.pairs[2] / 2;
    for (const key of ["a", "b", "na", "nb"]) assert.equal(lists[key][2], count * 4, `${name} ${key}`);
    let most = 0;
    for (const key of ["a", "b"]) for (let i = 0; i < count; i++) most = Math.max(most, Math.hypot(...[0, 1, 2].map(k => read(lists[key], i * 4 + k))) / 1e5);
    assert.ok(most > .02 && most < .11, `${name} ${most}`);
    for (let i = 0; i < lists.index[2]; i++) assert.ok(read(lists.index, i) < count);
  }
});
