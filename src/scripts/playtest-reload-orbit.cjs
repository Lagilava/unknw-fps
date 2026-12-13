// Plays a real reload per gun in the built game (dist/) with the debug orbit camera circling the player,
// so the arms can be seen from the front, side and above. Enemies are hidden; the ammo readout must change.
//   node src/scripts/playtest-reload-orbit.cjs [guns=smg,rifle] [outDir]
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('@playwright/test');
const guns=(process.argv[2]||'smg,rifle').split(','),out=path.resolve(process.argv[3]||'test-artifacts/playtest-orbit');fs.mkdirSync(out,{recursive:true});
const root=path.resolve('dist');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.svg':'image/svg+xml'};
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-timer-throttling']});
const page=await(await browser.newContext({viewport:{width:960,height:720}})).newPage();
await page.route('http://127.0.0.1:8000/**',async r=>{const u=new URL(r.request().url());const p=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);const f=path.resolve(root,'.'+p);
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){await r.fulfill({status:404,body:'x'});return;}
 await r.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
await page.goto('http://127.0.0.1:8000/?test=1');
await page.waitForFunction(()=>document.body.dataset.rbReady==='1',null,{timeout:240000});
await page.evaluate(()=>document.getElementById('startBtn').click());
await page.waitForFunction(()=>window.__rbTest?.getState()==='playing'&&window.__rbReload()?.rightHand,null,{timeout:90000});
const dismiss=()=>page.evaluate(()=>{for(const b of document.querySelectorAll('button')){if(/keep shadows/i.test(b.textContent)&&b.offsetParent){b.click();return true;}}return false;});
const hide=()=>page.evaluate(()=>window.__rbTest.hideEnemiesForDroneReview());
const ammo=()=>page.evaluate(()=>{const t=[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&/^\d+$/.test(e.textContent.trim())&&e.offsetParent).map(e=>e.textContent.trim());return t.slice(0,6).join('|');});
await page.evaluate(()=>window.__rbTest.setUnlimitedHealth(true));
const views=[['front',0,.15,2.6],['right',90,.2,2.6],['left',-90,.2,2.6],['top',0,1.35,2.8]];
const report=[];
for(const gun of guns){
 await page.evaluate(g=>window.__rbTest.grantGun(g),gun);await page.waitForTimeout(1200);await dismiss();await hide();
 for(const [vn,az,el,dist] of views){
  await page.evaluate(([a,e,d])=>window.__rbTest.orbitCam({on:true,azimuth:a*Math.PI/180,elevation:e,dist:d}),[az,el,dist]);
  await page.waitForTimeout(600);await hide();
  const before=await ammo();
  await page.evaluate(()=>window.__rbTest.startReloadForTest());
  const phases=[];
  await page.evaluate(()=>{window.__rbTest.pauseForAnimationReview(true);});
  const P=[.08,.2,.32,.44,.56,.68,.8,.92];
  for(let i=0;i<P.length;i++){
   const r=await page.evaluate(p=>{window.__rbTest.setReloadProgressForTest(p);let x;for(let k=0;k<3;k++)x=window.__rbTest.tickReloadForTest(1/120);return {reloading:x.reloading,t:+(x.reloadT??0).toFixed(2)};},P[i]);
   await page.waitForTimeout(250);await page.screenshot({path:path.join(out,`${gun}-${vn}-${i}.png`)});phases.push(r.reloading?r.t:'-');
  }
  await page.evaluate(()=>{window.__rbTest.setReloadProgressForTest(1);window.__rbTest.pauseForAnimationReview(false);});
  console.log(gun,vn,'reloadT per shot',phases.join(' '));
  await page.waitForTimeout(2500);const after=await ammo();
  report.push({gun,view:vn,before,after});console.log(gun,vn,'ammo',before,'->',after);
 }
}
await page.evaluate(()=>window.__rbTest.orbitCam({on:false}));
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,1));await browser.close();console.log('done',out);})();
