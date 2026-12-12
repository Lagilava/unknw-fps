const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// Serves the production build inside Chromium without binding a local port.
// Useful on Windows hosts where loopback sockets are unavailable to tests.
test('Animation lab covers player locomotion and humanoid enemy poses', async ({ page }) => {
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
  const out = path.resolve('test-artifacts/run-lab');
  fs.mkdirSync(out,{recursive:true});
  for (const subject of ['Cloned Ghost','Zombie']) {
    expect(await page.evaluate(name => window.__rbTest.spawnAt(name), subject)).toBe(true);
    for (const state of ['walk','run','attack']) {
      const result = await page.evaluate(([name,s]) => window.__rbTest.reviewAnimation(name,s),[subject,state]);
      expect(result.finite).toBe(true);
      expect(result.motion[0].length, subject).toBeGreaterThan(0);
      expect(result.motion[1]).not.toEqual(result.motion[0]);
      fs.writeFileSync(path.join(out,subject.replace(' ','-')+'-'+state+'.png'),Buffer.from(result.png.split(',')[1],'base64'));
    }
  }
  for (const gun of ['pistol','akimbo','rifle','smg','shotgun','sniper','dmr','lmg','flak']) {
    await page.evaluate(g => window.__rbTest.grantGun(g),gun);
    await expect.poll(() => loadedGuns.has(gun), {timeout:30000}).toBe(true);
    for (const state of ['run','sprint','strafe']) {
      const result = await page.evaluate(s => window.__rbTest.reviewAnimation('player',s),state);
      fs.writeFileSync(path.join(out,`${gun}-${state}.png`),Buffer.from(result.png.split(',')[1],'base64'));
      console.log(gun,state,await page.evaluate(() => window.__rbTest.getPlayerAnimation().action));
      expect(result.finite).toBe(true);
    }
  }
});
