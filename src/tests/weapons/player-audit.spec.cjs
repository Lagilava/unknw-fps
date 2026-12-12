const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// Serves the production build inside Chromium without binding a local port.
// Useful on Windows hosts where loopback sockets are unavailable to tests.
test('Player animation and grip audit', async ({ page }) => {
  test.setTimeout(600000);
  const root = path.resolve('dist');
  const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.glb':'model/gltf-binary', '.wasm':'application/wasm',
    '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.ogg':'audio/ogg',
    '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };
  const loadedGuns = new Set();
  page.on('console', msg => { if (/zombie/i.test(msg.text())) console.log(msg.text().slice(0,350)); });
  await page.route('http://127.0.0.1:8000/**', async route => {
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
  await page.goto('http://127.0.0.1:8000/?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 180000 });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__rbTest?.getState() === 'playing' && window.__rbReload()?.rightHand,
    null, { timeout: 60000 });
  await page.evaluate(() => { window.__rbTest.setUnlimitedHealth(true); window.__rbTest.pauseForAnimationReview(true); });
  const out = path.resolve('test-artifacts/player-audit-final');
  fs.mkdirSync(out,{recursive:true});
  const report=[];
  for(const gun of ['rifle','pistol','akimbo','shotgun','smg','sniper','dmr','lmg','flak']){
    await page.evaluate(g=>window.__rbTest.grantGun(g),gun);
    await expect.poll(()=>loadedGuns.has(gun),{timeout:30000}).toBe(true);
    if(gun !== 'akimbo'){
      await expect.poll(()=>page.evaluate(()=>window.__rbTest.reviewSupportHand(0))).not.toBeNull();
      const pathSamples=await page.evaluate(()=>Array.from({length:101},(_,i)=>window.__rbTest.reviewSupportHand(i/100)));
      expect(pathSamples[0].travel).toBeLessThan(.001);
      expect(pathSamples[100].travel).toBeLessThan(.001);
      expect(Math.max(...pathSamples.slice(15,77).map(p=>p.gap))).toBeLessThan(.056);
    }
    const states=['idle','aim-up','aim-down','reload','reload-strafe','fire'];
    if(['rifle','pistol'].includes(gun)) states.push('walk','run','sprint','back','strafe-left','strafe','turn','aim','aim-turn','aim-strafe','jump','jump-forward','jump-back','aim-jump','land','reload-run','hit','melee','death');
    for(const state of states){
      const row=await page.evaluate(async s=>{
        const t=window.__rbTest,r=await t.reviewAnimation('player',s);
        return {png:r.png,finite:r.finite,bones:r.motion[0].length,action:t.getPlayerAnimation().action,...t.getWeaponHandFit()};
      },state);
      const {png,...metrics}=row;
      fs.writeFileSync(path.join(out,gun+'-'+state+'.png'),Buffer.from(png.split(',')[1],'base64'));
      report.push({gun,state,...metrics});
      fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(report,null,2));
      expect(row.finite).toBe(true);
      expect(row.bones).toBeGreaterThan(0);
      if(state.includes('reload')) expect(row.action).toBe('reload');
      if(state.includes('jump')) expect(row.action).toMatch(/jump/i);
      if(state==='land') expect(row.action).not.toMatch(/jump/i);
      if(state==='death') expect(row.action).toBe('death');
      if(gun==='rifle' && state==='walk') expect(row.action).toBe('armedJog');
      if(state==='idle'){
        const samples=await page.evaluate(()=>{
          const t=window.__rbTest, samples=[];
          t.setReloadProgressForTest(0);
          for(let i=0;i<480;i++){
            const state=t.tickReloadForTest(1/60), fit=t.getWeaponHandFit();
            samples.push([state.reloadT,fit.rightError,fit.contactError]);
            if(i>2 && !state.reloadT) break;
          }
          return samples;
        });
        fs.writeFileSync(path.join(out,gun+'-contact.json'),JSON.stringify(samples));
        expect(samples.length).toBeGreaterThan(20);
        expect(samples.every(sample=>sample.every(Number.isFinite))).toBe(true);
        expect(Math.max(...samples.map(s=>s[1]))).toBeLessThan(.01);
        expect(Math.max(...samples.map(s=>s[2]))).toBeLessThan(.001);
        console.log(gun,'peak palm error',Math.max(...samples.map(s=>s[2])));
      }
    }
    console.log(gun,'reviewed');
  }
});
