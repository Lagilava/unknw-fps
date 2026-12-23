const fs=require('fs'),cp=require('child_process')
const root='D:/101/Room breach fps11/'
const files=['src/three_fps_game.ts',...['weapon_hand_fit','storm_warden','zombie_character','animation_lab','celestial_motion','vest_motion'].map(x=>'src/modules/'+x+'.ts'),'src/scripts/blender-arsenal.py','src/tests/warden-death.test.cjs','src/tests/weapons/motion-offline.spec.cjs','src/tests/weapons/pose-review.spec.cjs','src/tests/weapons/sidearm-video.spec.cjs','src/tests/weapons/vest-clearance.spec.cjs','src/tests/ai/angel-offline.spec.cjs','assets/models/player/animation-bank.json.gz',...['akimbo','pistol'].flatMap(k=>['glb','blend'].map(ext=>'assets/models/weapons/'+k+'-reload.'+ext)),...fs.readdirSync('choreography').filter(f=>f.endsWith('.glb')&&!f.includes('parasite')).map(f=>'assets/zombies/'+f),...fs.readdirSync('choreography').filter(f=>/\.(blend|py|gz|cjs|glb|md)$/.test(f)&&!f.includes('parasite_zombie')&&f!=='motion.gz').map(f=>'choreography/'+f)]
let patch=''
for(const file of files){
 const a=fs.existsSync(root+file)?root+file:'/dev/null'
 const diff=cp.spawnSync('git',['diff','--no-index','--binary','--no-color','--',a,file],{encoding:'utf8',maxBuffer:64*1024*1024})
 if(diff.status===0)continue
 if(diff.status!==1)throw Error(diff.stderr)
 const lines=diff.stdout.split('\n')
 lines[0]='diff --git a/'+file+' b/'+file
 for(let i=1;i<Math.min(6,lines.length);i++){
   if(lines[i].startsWith('--- ')){lines[i]=a==='/dev/null'?'--- /dev/null':'--- a/'+file;lines[i+1]='+++ b/'+file;break}
 }
 patch+=lines.join('\n')
}
fs.writeFileSync('UNKNW-Blender.patch',patch)
