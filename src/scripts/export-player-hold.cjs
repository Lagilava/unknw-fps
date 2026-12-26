// The player as they stand in the game, holding a gun, as a GLB for Blender (animate-slow-reach.py).
//   node src/tests/static-server.cjs &   then   node src/scripts/export-player-hold.cjs [outDir=/tmp] [gun=rifle]
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const [outDir = '/tmp', gun = 'rifle'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 400000 });
  await page.evaluate(() => document.getElementById('startBtn').click());
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(700);
    if (await page.evaluate(() => { window.__rbTest.skipCutscene?.(); return window.__rbTest.getState() === 'playing' && !window.__rbTest.getCutsceneState?.()?.active; })) break;
  }
  const glb = await page.evaluate(async gun => {
    const test = window.__rbTest;
    test.setUnlimitedHealth(true); test.grantGun(gun);
    await new Promise(done => setTimeout(done, 5000)); // the gun's own model loads
    test.pauseForAnimationReview(true);
    for (let i = 0; i < 150; i++) test.tickHandlingForTest(1 / 60, false);
    const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
    let root; test.getScene().traverse(o => { if (o.name === 'Third person player') root = o; });
    const data = new Uint8Array(await new Promise((ok, no) => new GLTFExporter().parse(root, ok, no, { binary: true, onlyVisible: true, maxTextureSize: 512 })));
    let text = '';
    for (let i = 0; i < data.length; i += 30000) text += String.fromCharCode(...data.subarray(i, i + 30000));
    return btoa(text);
  }, gun);
  fs.writeFileSync(path.join(outDir, `hold-${gun}.glb`), Buffer.from(glb, 'base64'));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
