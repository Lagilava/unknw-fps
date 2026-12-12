// Records the game's own player + weapon poses, frame by frame, from the
// in-game animation lab (window.__rbTest.reviewAnimation) so Blender can replay
// exactly what ships. Serves dist/ inside Chromium (no local port).
//   node src/scripts/export-animation-lab-for-blender.cjs [guns=rifle,pistol] [states=reload,idle] [outDir=test-artifacts/lab-export]
// Run `npx vite build` first so dist/ has the current game + weapon GLBs.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const guns = (process.argv[2] || 'rifle').split(',');
const states = (process.argv[3] || 'reload,idle').split(',');
const outDir = path.resolve(process.argv[4] || 'test-artifacts/lab-export');
const reliefs = process.argv[5] ? process.argv[5].split(',').map(Number) : [null]; // optional pitch-relief sweep
const root = path.resolve('dist');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.glb':'model/gltf-binary', '.wasm':'application/wasm', '.webp':'image/webp', '.png':'image/png',
  '.jpg':'image/jpeg', '.ogg':'audio/ogg', '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const chrome = process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({ ...(fs.existsSync(chrome) ? { executablePath: chrome } : {}),
    args: ['--disable-background-timer-throttling'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.route('http://127.0.0.1:8000/**', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      await route.fulfill({ status: 404, body: 'Not found' }); return;
    }
    await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await page.goto('http://127.0.0.1:8000/?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 240000 });
  await page.evaluate(() => document.getElementById('startBtn').click()); // DOM click: the menu reveal animation can leave the button 'unstable'
  await page.waitForFunction(() => window.__rbTest?.getState() === 'playing' && window.__rbReload()?.rightHand, null, { timeout: 90000 });
  await page.evaluate(() => { window.__rbTest.setUnlimitedHealth(true); window.__rbTest.pauseForAnimationReview(true); });

  for (const gun of guns) {
    await page.evaluate(g => window.__rbTest.grantGun(g), gun);
    await page.waitForTimeout(4000); // let the gun GLB finish loading and attach
    for (const relief of reliefs) for (const state of states) {
      if (relief !== null) await page.evaluate(([g, v]) => window.__rbTest.setReloadPitchRelief(g, v), [gun, relief]);
      const rec = await page.evaluate(async state => {
        const frames = []; let names = null, gunNames = null;
        window.__rbAnimRecorder = (t, tp) => {
          tp.root.updateMatrixWorld(true);
          if (!names) { names = []; tp.model.traverse(o => { if (o.isBone) names.push(o.name); }); }
          const bones = []; const map = {}; tp.model.traverse(o => { if (o.isBone) map[o.name] = o; });
          for (const n of names) bones.push(Array.from(map[n].matrixWorld.elements, v => +v.toPrecision(7)));
          const gun = tp.weapon?.gun; const gn = {};
          if (gun) gun.traverse(o => { if (/^(ReloadMagazine|ChargingHandle|Akimbo)/.test(o.name)) gn[o.name] = Array.from(o.matrix.elements, v => +v.toPrecision(7)); });
          const clip = tp.reloadClip;
          frames.push({ t, fit: window.__rbTest.getWeaponHandFit?.(), model: Array.from(tp.model.matrixWorld.elements, v => +v.toPrecision(7)), bones,
            gun: gun ? Array.from(gun.matrixWorld.elements, v => +v.toPrecision(7)) : null, gunVisible: !!gun?.visible, gunNodes: gn,
            clip: clip ? { visible: !!clip.visible && clip.parent !== null, m: Array.from(clip.matrixWorld.elements, v => +v.toPrecision(7)) } : null });
        };
        const result = await window.__rbTest.reviewAnimation('player', state);
        window.__rbAnimRecorder = null;
        return { names, frames, finite: result.finite, gun: window.__rbTest.getCurrentGun?.() };
      }, state);
      const file = path.join(outDir, `${gun}-${state}${relief === null ? '' : `@${relief}`}.json`);
      fs.writeFileSync(file, JSON.stringify({ gun, state, fps: 60, boneNames: rec.names, frames: rec.frames }));
      console.log(`${gun}/${state}: ${rec.frames.length} frames -> ${file}`);
    }
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
