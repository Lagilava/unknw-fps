// Puts the pictures from bake-player.py into assets/Pete.glb. Shape, skeleton and face shapes are left alone.
//   node src/scripts/dress-player.mjs /tmp/player
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const FILE = "assets/Pete.glb", from = process.argv[2] ?? "/tmp/player";
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(FILE), root = doc.getRoot();
const material = name => root.listMaterials().find(m => m.getName() === name);
const paint = (texture, file) => texture.setImage(readFileSync(join(from, file))).setMimeType("image/webp");
const body = material("Ch17_body"), hair = material("Ch17_hair");
paint(body.getBaseColorTexture(), "body.webp"); paint(body.getNormalTexture(), "normal.webp"); paint(hair.getBaseColorTexture(), "hair.webp");
// Roughness is in the alpha of the colour picture (see workwear in environment.js), so this one goes.
const gloss = body.getMetallicRoughnessTexture();
body.setMetallicRoughnessTexture(null).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(.8);
gloss?.dispose();
// The converter had made the hair, brows and lashes invisible (opacity 0).
hair.setBaseColorFactor([1, 1, 1, 1]).setAlphaMode("MASK").setAlphaCutoff(.36).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(.58);
// The scan's beard would hide the acted face, and nothing in the story speaks of one: only brows, lashes and the hair of the head stay.
trimBeard(root.listMeshes().find(m => /Hair/.test(m.getName())).listPrimitives()[0]);
function trimBeard(prim) {
  const at = prim.getAttribute("POSITION"), index = prim.getIndices(), old = Array.from(index.getArray()), n = at.getCount();
  const owner = Array.from({ length: n }, (_, i) => i), find = i => { while (owner[i] !== i) i = owner[i] = owner[owner[i]]; return i; };
  const seen = new Map(), p = [0, 0, 0]; // cards split along their edges share places
  for (let i = 0; i < n; i++) { const k = at.getElement(i, p).map(v => v.toFixed(4)).join(); if (seen.has(k)) owner[find(i)] = find(seen.get(k)); else seen.set(k, i); }
  for (let i = 0; i < old.length; i += 3) for (const j of [1, 2]) owner[find(old[i + j])] = find(old[i]);
  const cards = new Map();
  for (let i = 0; i < n; i++) { const k = find(i), c = cards.get(k) ?? [0, 0, 0, 0]; at.getElement(i, p); for (const j of [0, 1, 2]) c[j] += p[j]; c[3]++; cards.set(k, c); }
  const beard = new Set([...cards].filter(([, c]) => c[1] / c[3] < 1.632 && c[2] / c[3] > .034).map(([k]) => k));
  const kept = []; for (let i = 0; i < old.length; i += 3) if (!beard.has(find(old[i]))) kept.push(old[i], old[i + 1], old[i + 2]);
  index.setArray(new Uint16Array(kept)); console.log("hair triangles", old.length / 3, "->", kept.length / 3);
}
const before = statSync(FILE).size;
await io.write(FILE, doc);
console.log(FILE, (before / 1024).toFixed(0), "->", (statSync(FILE).size / 1024).toFixed(0), "KB");
