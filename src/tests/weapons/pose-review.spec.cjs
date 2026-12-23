const fs=require('fs'),path=require('path');
const { test, expect } = require('@playwright/test');

test('Inspect the sidearm reload handoff from four angles', async ({ page }) => {
  test.setTimeout(420000);
  const root = path.resolve('dist');
  const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.glb':'model/gltf-binary', '.wasm':'application/wasm',
    '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.ogg':'audio/ogg',
    '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };
  const loadedGuns = new Set();
  await page.route('http://127.0.0.1:3000/**', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      await route.fulfill({ status: 404, body: 'Not found' }); return;
    }
    if (pathname.endsWith('.glb')) {
      const match = pathname.match(/\/([a-z]+)-reload-[^/]+\.glb$/);
      if (match) loadedGuns.add(match[1]);
    }
    await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  page.on('pageerror',e=>console.log(e.message));
  await page.goto('http://127.0.0.1:3000/?animationLab=1');
  await page.waitForFunction(() => document.body.dataset.animationLabReady === '1', null, {timeout:180000});
  await page.evaluate(() => {window.__inspectHands=true;window.__animationLab.setPlaying(false)});
  for (const weapon of ['pistol','akimbo']) {
    await page.evaluate(weapon => window.__animationLab.set({weapon,motion:'idle',cameraPitch:0,yaw:0},false),weapon);
    // A placeholder can clear the head even when the animated model clips it.
    await page.waitForFunction(weapon => {
      const d=window.__animationLab.step(1,false);
      return d.weapon===weapon && d.modelReady;
    },weapon,{timeout:30000});
    await page.evaluate(()=>{const l=window.__animationLab;l.setLayout('quad');l.step(50,false);l.reload()})
    const n=weapon==='pistol'?50:68
    let at=0
    for(const frac of [.15,.32,.5,.69,.84,.96]){
      const frame=Math.round(n*frac)
      const pose=await page.evaluate(delta=>{const l=window.__animationLab;l.setLayout('single');l.step(delta);l.view('threeQuarter');l.step(0);return l.getDiagnostics().fit},frame-at)
      at=frame
      fs.writeFileSync('choreography/'+weapon+frac+'.json',JSON.stringify(pose))
      await page.screenshot({path:'choreography/'+weapon+frac+'.jpg',clip:{x:15,y:100,width:920,height:530},quality:89})
      if(frac===.5){
        await page.evaluate(()=>{const l=window.__animationLab;l.setLayout('quad');l.view('front');l.step(0)})
        await page.screenshot({path:weapon+'.jpg',quality:88})
      }
    }
    await page.evaluate(()=>window.__animationLab.step(110,false))

  }
})
