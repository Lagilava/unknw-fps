const fs=require('fs');
(async()=>{
const T=await import('three'),{mergeGeometries}=await import('three/addons/utils/BufferGeometryUtils.js');
const code=require('esbuild').transformSync(fs.readFileSync('src/modules/storm_warden.ts','utf8'),{loader:'ts',format:'esm'}).code;
const {createStormWarden}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},{get:(t,k)=>t[k]||(()=>{})});
global.document={createElement:()=>({getContext:()=>ctx})};
const d=createStormWarden(T,mergeGeometries); d.root.updateMatrixWorld(true);
const origin=d.rig.chest.getWorldPosition(new T.Vector3()),result=[];
d.root.traverse(o=>{
if(!o.isMesh||o.material.opacity===0)return;
const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry;
const groups=Array.isArray(o.material)?g.groups:[{start:0,count:g.attributes.position.count,materialIndex:0}];
for(const {start,count,materialIndex} of groups){
let m=Array.isArray(o.material)?o.material[materialIndex]:o.material;
let slot=[0x465366,0x8a9aac,0x303640,0xb98a3c].indexOf(m.color.getHex());
let a=[];
for(let j=start;j<start+count;j++){
const v=new T.Vector3().fromBufferAttribute(g.attributes.position,j).applyMatrix4(o.matrixWorld).sub(origin);
a.push([v.x,-v.z,v.y].map(x=>+x.toFixed(5)));
}
result.push([slot<0?4:slot,a]);
}
});
fs.writeFileSync('celestial-reference.json',JSON.stringify(result));
})();
