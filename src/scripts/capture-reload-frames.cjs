// Renders PNG frames of a reload from an external 3/4 review camera, via the animation lab.
//   node src/scripts/capture-reload-frames.cjs <gun> <outDir> [frames=0.1,0.25,...] [cameraPitch=0] [motion=idle]
// Run `npx vite build` first. Frames are fractions (0..1) of the reload.
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('@playwright/test');
const gun = process.argv[2] || 'akimbo', outDir = path.resolve(process.argv[3] || 'test-artifacts/reload-frames');
const fractions = (process.argv[4] || '0.05,0.15,0.3,0.45,0.6,0.75,0.88,0.97').split(',').map(Number);
const pitch = Number(process.argv[5] || 0), motion = process.argv[6] || 'idle';
const root = path.resolve('dist');
const mime = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.glb':'model/gltf-binary',
  '.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ogg':'audio/ogg','.mp3':'audio/mpeg','.svg':'image/svg+xml' };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const chrome = process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({ ...(fs.existsSync(chrome) ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.route('http://127.0.0.1:8000/**', async route => {
    const url = new URL(route.request().url()), pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { await route.fulfill({ status: 404, body: 'x' }); return; }
    await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await page.goto('http://127.0.0.1:8000/?animationLab=1');
  await page.waitForFunction(() => document.body.dataset.animationLabReady === '1', null, { timeout: 240000 });
  await page.evaluate(() => window.__animationLab.setPlaying(false));
  await page.evaluate(([g, m, p]) => window.__animationLab.set({ weapon: g, motion: m, cameraPitch: p, yaw: 0 }, false), [gun, motion, pitch]);
  await page.waitForFunction(g => { const d = window.__animationLab.step(1, false); return d.weapon === g && d.modelReady; }, gun, { timeout: 60000 });
  const count = await page.evaluate(() => { const L = window.__animationLab; L.step(30, false); L.reload(); let n = 0;
    for (let i = 0; i < 600; i++) { if (!L.step(1, false).reloading) break; n++; } return n; });
  await page.evaluate(() => { const L = window.__animationLab; L.step(40, false); L.reload(); });
  let done = 0;
  for (let i = 0; i < count && done < fractions.length; i++) {
    await page.evaluate(() => window.__animationLab.step(1, false));
    if (i + 1 >= Math.round(fractions[done] * count)) {
      const url = await page.evaluate((v) => { window.__rbTest.renderWeaponFitForTest(v); return document.querySelector('canvas').toDataURL('image/png'); }, process.env.REVIEW_VIEW || '');
      fs.writeFileSync(path.join(outDir, `${gun}-${String(Math.round(fractions[done] * 100)).padStart(3, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
      done++;
    }
  }
  console.log('captured', done, 'of', fractions.length, 'to', outDir);
  await browser.close();
})();
