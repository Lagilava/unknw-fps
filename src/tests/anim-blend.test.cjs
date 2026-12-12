const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');

async function load() {
  const THREE=await import('three');
  const code=buildSync({entryPoints:['src/modules/anim_blend.ts'],bundle:true,format:'esm',write:false,external:['three']}).outputFiles[0].text;
  const mod=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const root=new THREE.Object3D(); const bone=new THREE.Bone(); bone.name='b'; root.add(bone);
  const mixer=new THREE.AnimationMixer(root);
  const clip=(name,d=1)=>new THREE.AnimationClip(name,d,[new THREE.QuaternionKeyframeTrack('b.quaternion',[0,d],[0,0,0,1,0,0,0,1])]);
  const act=name=>{const a=mixer.clipAction(clip(name)); a.loop=THREE.LoopRepeat; return a;};
  return {THREE,mod,mixer,act};
}
const total=layer=>[...layer.entries()].reduce((s,[,w])=>s+w,0);

test('weights always sum to 1, even when flipping back mid-fade',async()=>{
  const {THREE,mod,mixer,act}=await load();
  const L=mod.createBlendLayer(THREE), a=act('a'), b=act('b'), c=act('c');
  L.play(a,{fade:.2}); L.update(1/60); mixer.update(1/60);
  assert.equal(L.weightOf(a),1);
  for (const [next,frames] of [[b,4],[a,2],[c,3],[b,1],[a,30]]) {
    L.play(next,{fade:.2});
    for (let i=0;i<frames;i++){ L.update(1/60); mixer.update(1/60); assert.ok(Math.abs(total(L)-1)<1e-9,`sum ${total(L)}`); }
  }
  assert.equal(L.weightOf(a),1);
  assert.equal(L.describe().length,1, 'faded-out actions leave the stack');
  assert.ok(!b.isRunning()&&!c.isRunning());
});

test('returning to an action still in the stack keeps its phase; sync adopts the dominant loop phase',async()=>{
  const {THREE,mod,mixer,act}=await load();
  const L=mod.createBlendLayer(THREE), a=act('a'), b=act('b'), c=act('c');
  L.play(a,{fade:0}); L.update(0); for(let i=0;i<20;i++){L.update(1/60);mixer.update(1/60);}
  const t=a.time;
  L.play(b,{fade:.5}); L.update(1/60); mixer.update(1/60);
  L.play(a,{fade:.5});
  assert.ok(a.time>=t, 'no restart to frame 0');
  L.update(0);
  L.play(c,{fade:.2,sync:true});
  assert.ok(Math.abs(c.time-a.time)<1e-6, 'c enters at a\'s normalised phase (same duration)');
});

test('master scales the whole layer',async()=>{
  const {THREE,mod,act}=await load();
  const L=mod.createBlendLayer(THREE), a=act('a');
  L.play(a,{fade:0}); L.update(0,.25);
  assert.equal(a.getEffectiveWeight(),.25);
});
