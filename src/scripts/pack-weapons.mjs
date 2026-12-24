// Quantise + meshopt-compress the baked weapon GLBs in place, after gunsmith.py exports them.
//   node src/scripts/pack-weapons.mjs assets/models/weapons/shotgun-reload.glb ...
// (optimize-glbs.mjs treats any WebP file as already done, so it skips these.)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { statSync } from "node:fs";

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
for (const file of process.argv.slice(2)) {
  const before = statSync(file).size;
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === "EXT_meshopt_compression")) { console.log(file, "already packed"); continue; }
  // Skinned people share one skeleton across meshes, so they must share one grid too.
  if (doc.getRoot().listSkins().length) await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16, quantizationVolume: "scene" }));
  else await doc.transform(quantize({ quantizePosition: 16 }), meshopt({ encoder: MeshoptEncoder, level: "medium", quantizePosition: 16 }));
  await io.write(file, doc);
  console.log(file, (before / 1024).toFixed(0), "->", (statSync(file).size / 1024).toFixed(0), "KB");
}
