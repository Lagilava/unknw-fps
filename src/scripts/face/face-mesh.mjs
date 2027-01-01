// Takes the head out of a character GLB for build-faces.py, and puts the finished face back in.
//   node src/scripts/face/face-mesh.mjs out assets/Pete.glb Ch17_Body /tmp/faces/pete
//   node src/scripts/face/face-mesh.mjs in  assets/Pete.glb Ch17_Body /tmp/faces/pete
// Everything else in the file (skeleton, clothes, textures) is left as it was. Putting a face in twice replaces it.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dequantize, quantize } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import sharp from "sharp";

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const [way, file, meshName, folder] = process.argv.slice(2);
const doc = await io.read(file), root = doc.getRoot(), before = statSync(file).size;
const packed = root.listExtensionsUsed().some(e => e.extensionName === "EXT_meshopt_compression");
await doc.transform(dequantize());
const node = root.listNodes().find(n => n.getMesh()?.getName() === meshName), prim = node.getMesh().listPrimitives()[0], skin = node.getSkin();
const attribute = name => prim.getAttribute(name);
const floats = a => { const out = new Float32Array(a.getCount() * a.getElementSize()), e = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); out.set(e, i * e.length); } return out; };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };

if (way === "out") {
  mkdirSync(folder, { recursive: true });
  // Without a face from an earlier run: its teeth and mouth were added at the end.
  const own = node.getMesh().getExtras().faceFrom ?? [attribute("POSITION").getCount(), prim.getIndices().getCount()];
  const ibm = skin.getInverseBindMatrices(), joints = skin.listJoints(), bones = joints.map((j, i) => mul(j.getWorldMatrix(), ibm.getElement(i, [])));
  const put = (name, data) => writeFileSync(`${folder}/${name}.bin`, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  for (const [name, a] of [["position", "POSITION"], ["normal", "NORMAL"], ["uv", "TEXCOORD_0"], ["weights", "WEIGHTS_0"], ["joints", "JOINTS_0"]]) put(name, floats(attribute(a)).slice(0, own[0] * attribute(a).getElementSize()));
  put("index", Uint32Array.from(prim.getIndices().getArray()).slice(0, own[1])); put("bones", Float32Array.from(bones.flat()));
  const mat = prim.getMaterial();
  for (const [name, t] of [["colour", mat.getBaseColorTexture()], ["bumps", mat.getNormalTexture()], ["rough", mat.getMetallicRoughnessTexture()]]) if (t) await sharp(Buffer.from(t.getImage())).png().toFile(`${folder}/${name}.png`);
  writeFileSync(`${folder}/mesh.json`, JSON.stringify({ joints: joints.map(j => j.getName()), own }));
} else if (way === "shapes") {          // the finished face of a file that has one, for carry-face.py
  const [ownV, ownI] = node.getMesh().getExtras().faceFrom, names = node.getMesh().getExtras().targetNames, put = (name, data) => writeFileSync(`${folder}/${name}.bin`, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  for (const [name, a] of [["position", "POSITION"], ["normal", "NORMAL"], ["uv", "TEXCOORD_0"], ["weights", "WEIGHTS_0"], ["joints", "JOINTS_0"]]) put(`add_${name}`, floats(attribute(a)).slice(ownV * attribute(a).getElementSize()));
  put("add_index", Uint32Array.from(prim.getIndices().getArray()).slice(ownI));
  prim.listTargets().forEach((t, i) => { put(`shape_${names[i]}_p`, floats(t.getAttribute("POSITION"))); put(`shape_${names[i]}_n`, floats(t.getAttribute("NORMAL"))); });
  writeFileSync(`${folder}/shapes.json`, JSON.stringify({ shapes: names }));
} else {
  const info = JSON.parse(readFileSync(`${folder}/face.json`)), read = (name, T = Float32Array) => { const b = readFileSync(`${folder}/${name}.bin`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
  const buffer = root.listBuffers()[0], [ownV, ownI] = info.own;
  for (const [name, a] of [["POSITION", "position"], ["NORMAL", "normal"], ["TEXCOORD_0", "uv"], ["WEIGHTS_0", "weights"], ["JOINTS_0", "joints"]]) {
    const old = attribute(name), n = old.getElementSize(), add = read(`add_${a}`), T = old.getArray().constructor, all = new T(ownV * n + add.length), keep = old.getArray().slice(0, ownV * n);
    const k = old.getNormalized() ? { Uint8Array: 255, Uint16Array: 65535 }[T.name] : 1;
    all.set(keep); all.set(Array.from(add, v => k === 1 ? v : Math.round(v * k)), keep.length);
    prim.setAttribute(name, doc.createAccessor().setType(old.getType()).setArray(all).setNormalized(old.getNormalized()).setBuffer(buffer)); old.dispose();
  }
  const oldIndex = prim.getIndices(), add = read("add_index", Uint32Array), index = new Uint32Array(ownI + add.length);
  index.set(oldIndex.getArray().slice(0, ownI)); index.set(add, ownI);
  prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(index.every(i => i < 65535) ? Uint16Array.from(index) : index).setBuffer(buffer)); oldIndex.dispose();
  for (const t of prim.listTargets()) { for (const a of t.listAttributes()) a.dispose(); prim.removeTarget(t); t.dispose(); }
  for (const name of info.shapes) {
    const target = doc.createPrimitiveTarget(name);
    for (const [a, tag] of [["POSITION", "p"], ["NORMAL", "n"]]) target.setAttribute(a, doc.createAccessor().setType("VEC3").setArray(read(`shape_${name}_${tag}`)).setBuffer(buffer).setSparse(true));
    prim.addTarget(target);
  }
  node.getMesh().setWeights(info.shapes.map(() => 0)).setExtras({ ...node.getMesh().getExtras(), targetNames: info.shapes, faceFrom: info.own });
  node.setWeights([]);
  if (packed) {   // as pack-weapons.mjs does it, but without sorting the vertices: the added ones must stay at the end
    await doc.transform(quantize({ quantizePosition: 16, quantizationVolume: "scene" }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  }
  await io.write(file, doc);
  console.log(file, `${info.shapes.length} shapes`, (before / 1024).toFixed(0), "->", (statSync(file).size / 1024).toFixed(0), "KB");
}
