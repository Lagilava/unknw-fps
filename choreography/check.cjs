const fs=require('fs'), z=require('zlib'), assert=require('assert/strict')
const read=p=>JSON.parse(z.gunzipSync(fs.readFileSync(p))).clips
const source=read('choreography/base.gz'), output=read('assets/models/player/animation-bank.json.gz')
let moving=0
for(const [name,clip] of Object.entries(output)){
 const orig=source[name]||source.reload
 assert.equal(clip.duration,orig.duration)
 let max=0
 for(const t of clip.tracks){
   if(/Hips|Foot|Toe|Leg/.test(t.name))assert.deepEqual(t,orig.tracks.find(o=>o.name===t.name))
   if(t.type!=='quaternion')continue
   assert.equal(t.values.length,t.times.length*4)
   const v=t.values
   for(let i=0;i<v.length;i+=4){
     assert.ok(Math.abs(Math.hypot(...v.slice(i,i+4))-1)<.002,name+' '+t.name)
     if(i&&/(Arm|Hand)\.quaternion$/.test(t.name)){
       const d=Math.abs(v.slice(i,i+4).reduce((a,x,j)=>a+x*v[i-4+j],0))
       max=Math.max(max,Math.acos(Math.min(1,d))*360/Math.PI)
     }
   }
 }
 if(name.startsWith('reload_')){console.log(name,max.toFixed(1)); assert.ok(max<22)}
 if(JSON.stringify(orig.tracks)!==JSON.stringify(clip.tracks))moving++
}
console.log('Player',moving,'changed of',Object.keys(output).length)
for(const f of fs.readdirSync('choreography').filter(f=>f.endsWith('.glb')&&!f.includes('parasite'))){
 const a=fs.readFileSync('choreography/'+f),b=fs.readFileSync('assets/zombies/'+f)
 assert.equal(a.length,b.length); assert(!a.equals(b),f)
}
console.log('Zombie clips verified')
