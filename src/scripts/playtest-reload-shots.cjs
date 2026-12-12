// Plays a real reload in the built game (dist/) and saves screenshots at several phases.
//   node src/scripts/playtest-reload-shots.cjs [gun=smg] [outDir]
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('@playwright/test');
const gun=process.argv[2]||'smg',out=path.resolve(process.argv[3]||'test-artifacts/playtest');fs.mkdirSync(out,{recursive:true});
const root=path.resolve('dist');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.svg':'image/svg+xml'};
(async()=>{const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:chrome,args:['--disable-background-timer-throttling']});
const page=await(await browser.newContext({viewport:{width:1280,height:720}})).newPage();
await page.route('http://127.0.0.1:8000/**',async r=>{const u=new URL(r.request().url());const p=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);const f=path.resolve(root,'.'+p);
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){await r.fulfill({status:404,body:'x'});return;}
 await r.fulfill({status:200,contentType:mime[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});});
await page.goto('http://127.0.0.1:8000/?test=1');
await page.waitForFunction(()=>document.body.dataset.rbReady==='1',null,{timeout:240000});
await page.evaluate(()=>document.getElementById('startBtn').click());
await page.waitForFunction(()=>window.__rbTest?.getState()==='playing'&&window.__rbReload()?.rightHand,null,{timeout:90000});
await page.evaluate(g=>{window.__rbTest.setUnlimitedHealth(true);window.__rbTest.grantGun(g);},gun);
const dismiss=()=>page.evaluate(()=>{for(const b of document.querySelectorAll('button')){if(/keep shadows/i.test(b.textContent)&&b.offsetParent){b.click();return true;}}return false;});
await page.waitForTimeout(1500);await dismiss();await page.waitForTimeout(500);
await page.keyboard.press('KeyR');
for(let i=0;i<14;i++){await page.waitForTimeout(250);await dismiss();await page.screenshot({path:path.join(out,`${gun}-${String(i).padStart(2,'0')}.png`)});}
await browser.close();console.log('shots in',out);})();
