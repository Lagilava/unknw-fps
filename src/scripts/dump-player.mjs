// The player's unposed body as plain numbers, for build-player-pack.py. Run from the repo root.
import { createRequire } from 'module'; const r = createRequire(import.meta.url);
const {NodeIO}=r('@gltf-transform/core');const {ALL_EXTENSIONS}=r('@gltf-transform/extensions');import fs from 'fs';
let d={};try{const m=r('meshoptimizer');d={'meshopt.decoder':m.MeshoptDecoder,'meshopt.encoder':m.MeshoptEncoder}}catch{}
const doc=await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies(d).read('assets/Pete.glb');
const out={};for(const n of doc.getRoot().listNodes()){const m=n.getMesh();if(!m)continue;const p=m.listPrimitives()[0],a=p.getAttribute('POSITION'),v=[],e=[];for(let i=0;i<a.getCount();i++)v.push(...a.getElement(i,e));out[n.getName()]={v,f:[...p.getIndices().getArray()],t:n.getTranslation(),s:n.getScale(),r:n.getRotation()}}
fs.writeFileSync(process.argv[2],JSON.stringify(out));
