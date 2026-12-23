const fs=require('fs'),path=require('path');
const { test, expect } = require('@playwright/test');

test('Pete reload clearance with authored assets, movement and full camera pitch', async ({ page }) => {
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
  await page.evaluate(() => window.__animationLab.setPlaying(false));
  for (const weapon of ['pistol','akimbo','sniper','smg','rifle','shotgun','lmg','dmr','flak']) {
    await page.evaluate(weapon => window.__animationLab.set({weapon,motion:'idle',cameraPitch:0,yaw:0},false),weapon);
    // A placeholder can clear the head even when the animated model clips it.
    await page.waitForFunction(weapon => {
      const d=window.__animationLab.step(1,false);
      return d.weapon===weapon && d.modelReady;
    },weapon,{timeout:30000});
    const results=await page.evaluate(weapon => {
      const lab=window.__animationLab;
      return [['idle',1.1],['left',0],['right',1.1],['jog',-1.1]].map(([motion,cameraPitch])=>{
        lab.set({motion,cameraPitch,yaw:0},false);
        lab.step(30,false);
        lab.reload();
        let frames=0,depth=0,contact=0,peakFrame=0;
        for(let i=0;i<280;i++) {
          if(motion!=='idle')lab.set({yaw:i/50},false);
          const d=lab.step(1,false);
          if(!d.reloading)break;
          if(d.clipName!=='reloadUpper_'+weapon)throw Error(weapon+' using '+d.clipName);
          if(!d.finite || !d.fit.valid || !d.modelReady)throw Error('Invalid reload pose');
          frames++;
          depth=Math.max(depth,d.fit.headFinal);
          if (d.fit.contactError>contact) peakFrame=frames;
          contact=Math.max(contact,d.fit.contactError);
        }
        return {motion,cameraPitch,frames,depth,contact,peakFrame};
      });
    },weapon);
    for(const result of results){
      console.log(weapon,result); const label=weapon+' '+JSON.stringify(result);
      expect(result.frames,label).toBeGreaterThan(10);
      expect(result.frames,label).toBeLessThan(280);
      // headFinal includes the 30 mm buffer around the helmet.
      expect(result.depth,label).toBeLessThan(.03);
      if (weapon === 'pistol' || weapon === 'akimbo') expect(result.contact,label).toBeLessThan(.01);
    }
  }
});
