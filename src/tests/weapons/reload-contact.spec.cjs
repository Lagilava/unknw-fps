const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// Serves the production build inside Chromium without binding a local port.
// Useful on Windows hosts where loopback sockets are unavailable to tests.
test('Blender reloads keep one visible magazine and reachable hand contact', async ({ page }) => {
  test.setTimeout(600000);
  const root = path.resolve('dist');
  const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.glb':'model/gltf-binary', '.wasm':'application/wasm',
    '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.ogg':'audio/ogg',
    '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };
  const loadedGuns = new Set();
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
  for (const gun of ['rifle','pistol','smg','akimbo','shotgun','sniper','dmr','lmg','flak']) {
    await page.evaluate(g => window.__rbTest.grantGun(g), gun);
    await expect.poll(() => loadedGuns.has(gun), { timeout: 30000 }).toBe(true);
    const fit = await page.evaluate(() => {
      window.__rbTest.setReloadProgressForTest(1);
      for (let i = 0; i < 60; i++) window.__rbTest.tickReloadForTest(1 / 60);
      return window.__rbTest.getWeaponHandFit();
    });
    expect(fit.valid).toBe(true);
    expect(fit.scale).toBeGreaterThan(.1);
    expect(fit.scale).toBeLessThan(2);
    expect(fit.length).toBeGreaterThan(.2);
    expect(fit.length).toBeLessThan(1.2);
    expect(fit.rightError).toBeLessThan(.01);
    expect(fit.leftError).toBeLessThan(.05);
    console.log(gun, 'fitted length:', fit.length, 'scale:', fit.scale.toFixed(3));
    const contact = await page.evaluate(() => {
      window.__rbTest.setReloadProgressForTest(0);
      let state;
      do { state = window.__rbTest.tickReloadForTest(1 / 60); }
      while (state.reloadT < .5);
      return state;
    });
    console.log(gun, 'hand to authored part:', contact.supportMagDistance);
    expect(contact.authoredMagVisible).toBe(true);
    expect(contact.magVisible).toBe(false);
    expect(contact.clipVisible).toBe(false);
    // Akimbo reloads two guns without a free support hand; the shotgun shell
    // travels to its loading gate rather than staying in the support palm.
    if (gun !== 'akimbo') expect(contact.supportMagDistance).toBeLessThan(gun === 'shotgun' ? .16 : .11);
    if (gun === 'akimbo') {
      const grips = await page.evaluate(() => {
        const samples = [];
        window.__rbTest.setReloadProgressForTest(0);
        while (samples.length < 3) {
          const state = window.__rbTest.tickReloadForTest(1 / 60);
          if (state.reloadT >= [.25, .5, .75][samples.length]) {
            samples.push({ time: state.reloadT, ...window.__rbTest.getWeaponHandFit() });
          }
        }
        return samples;
      });
      console.log('akimbo grip contact:', grips);
      for (const grip of grips) {
        expect(grip.rightError).toBeLessThan(.02);
        expect(grip.leftError).toBeLessThan(.06);
      }
      for (const phase of [.25, .5, .75]) {
        const fp = await page.evaluate(t => window.__rbTest.getAkimboViewmodelContactAt(t), phase);
        expect(fp.leftParented).toBe(true);
        expect(fp.rightParented).toBe(true);
        expect(fp.left).toBeLessThan(.001);
        expect(fp.right).toBeLessThan(.001);
      }
    }
  }
});
