// For each gun/state, the smallest distance between the gun mesh vertices and the player's head sphere (negative = inside).
//   node src/scripts/measure-gun-head.cjs [guns] [states]
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('@playwright/test');
const guns=(process.argv[2]||'pistol,smg,akimbo,rifle,shotgun,sniper,dmr,lmg,flak').split(','),states=(process.argv[3]||'aim,aim-up,aim-down,idle,reload,reload-up,reload-down').split(',');
const root=path.resolve('dist');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-timer-throttling']});const page=await(await b.newContext({viewport:{width:1280,height:720}})).newPage();
await page.route('http://127.0.0.1:8000/**',async r=>{const u=new URL(r.request().url());const p=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);const f=path.resolve(root,'.'+p);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){await r.fulfill({status:404,body:'x'});return;}await r.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
await page.goto('http://127.0.0.1:8000/?test=1');await page.waitForFunction(()=>document.body.dataset.rbReady==='1',null,{timeout:240000});
await page.evaluate(()=>document.getElementById('startBtn').click());await page.waitForFunction(()=>window.__rbTest?.getState()==='playing'&&window.__rbReload()?.rightHand,null,{timeout:90000});
await page.evaluate(()=>{window.__rbTest.setUnlimitedHealth(true);window.__rbTest.pauseForAnimationReview(true);});
const res={};
for(const gun of guns){await page.evaluate(g=>window.__rbTest.grantGun(g),gun);await page.waitForTimeout(4000);
 for(const st of states){
  const r=await page.evaluate(async state=>{let min=1e9,minF=-1,n=0;
   window.__rbAnimRecorder=(t,tp)=>{tp.root.updateMatrixWorld(true);let head=null;tp.model.traverse(o=>{if(o.isBone&&/Head$/.test(o.name))head=o;});if(!head||!tp.weapon?.gun)return;
    const hp=head.getWorldPosition(new head.position.constructor());hp.y+=.07;const R=.12;
    const v=new head.position.constructor();let m=1e9;tp.weapon.gun.traverse(o=>{if(!o.isMesh||!o.visible||!o.geometry?.attributes?.position)return;const pos=o.geometry.attributes.position;const step=Math.max(1,Math.floor(pos.count/400));for(let i=0;i<pos.count;i+=step){v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);const d=v.distanceTo(hp)-R;if(d<m)m=d;}});
    if(m<min){min=m;minF=n;}n++;};
   await window.__rbTest.reviewAnimation('player',state);window.__rbAnimRecorder=null;return {min:+min.toFixed(3),frame:minF,frames:n};},st);
  res[gun+' '+st]=r;console.log(gun.padEnd(8),st.padEnd(12),'gun-to-head',r.min,'m (frame',r.frame,'/',r.frames,')');}}
await b.close();fs.writeFileSync('test-artifacts/gun-head.json',JSON.stringify(res,null,1));})();
