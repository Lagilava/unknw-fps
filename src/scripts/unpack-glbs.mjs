// Writes plain copies of the game's compressed GLBs that Blender can open.
//   node src/scripts/unpack-glbs.mjs /tmp/shots assets/models/character.glb ...
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import { basename, join } from "node:path";
import { mkdirSync } from "node:fs";

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const [folder, ...files] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
for (const file of files) {
  const doc = await io.read(file);
  await doc.transform(dequantize());
  for (const used of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantiz/i.test(used.extensionName)) used.dispose();
  await io.write(join(folder, basename(file)), doc);
}
