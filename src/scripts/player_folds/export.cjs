// The player's clothes, skeleton and how the joints really bend in play, for build-player-folds.py.
//   node src/tests/static-server.cjs &   then   node src/scripts/export-player-cloth.cjs [out=/tmp/player-cloth.json]
// It must see the clothes as Pete.glb has them, so it hides player-folds.bin.gz from the page.
const fs = require('node:fs');
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/player-cloth.json';
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 12 }));
  await page.route(/player-folds/, route => route.abort());
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 400000 });
  await page.evaluate(() => window.__rbTest.restart());
  await page.waitForTimeout(3000);
  const result = await page.evaluate(() => {
    const T = window.__rbTest; T.skipCutscene?.(); T.setUnlimitedHealth(true); T.pauseForAnimationReview(true);
    const step = (keys, n = 1) => { for (let i = 0; i < n; i++) T.tickMovesForTest(keys, 1 / 60); };
    step([], 20);
    let me; T.getScene().traverse(o => { if (o.name === 'Third person player') me = o; });
    const bones = [], parts = {};
    me.traverse(o => { if (o.isBone) bones.push(o); });
    me.traverse(o => {
      if (!/^Ch17_(Pants|Shirt|Vest|Body)$/.test(o.name) || !o.isSkinnedMesh) return;
      const { position, normal, uv, skinIndex, skinWeight } = o.geometry.attributes;
      const list = a => { const l = []; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) l.push(a.getComponent(i, k)); return l; };
      parts[o.name] = { p: list(position), n: list(normal), uv: list(uv), si: list(skinIndex), sw: list(skinWeight), f: [...o.geometry.index.array],
        bones: o.skeleton.bones.map(b => b.name), inv: o.skeleton.boneInverses.map(m => m.elements.slice()) };
    });
    const pose = () => { me.updateMatrixWorld(true); const home = me.matrixWorld.clone().invert(); return bones.map(b => home.clone().multiply(b.matrixWorld).elements.slice()); };
    T.teleportTo(0, 36, 2.2, -.03); step([], 60);
    return { parts, parent: bones.map(b => bones.indexOf(b.parent)), names: bones.map(b => b.name), poses: { stand: [pose()] } };
  });
  fs.writeFileSync(out, JSON.stringify(result));
  console.log(Object.entries(result.parts).map(([n, p]) => `${n} ${p.p.length / 3}`).join(', '));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
