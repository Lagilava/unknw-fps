// The player's skin, frame by frame, while a zombie has hold of them, for choreography/held_player.py.
//   node src/tests/static-server.cjs &   then   node src/scripts/export-held-player.cjs [out=/tmp/held-player.json]
const fs = require('node:fs');
const { chromium } = require('playwright');
const out = process.argv[2] || '/tmp/held-player.json';
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 12 }));
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 400000 });
  await page.evaluate(() => window.__rbTest.restart());
  await page.waitForTimeout(3000);
  await page.evaluate(() => { const T = window.__rbTest; T.skipCutscene?.(); T.setUnlimitedHealth(true); T.grantGun('rifle'); T.pauseForAnimationReview(true); });
  await page.waitForTimeout(4000); // the gun's own model loads
  const result = await page.evaluate(() => {
    const T = window.__rbTest;
    for (let i = 0; i < 30 && T.getEnemyDebug().length; i++) T.killNearest();
    T.stepCombat(6, 1 / 20);
    T.teleportTo(-6, 40, 0, 0);
    for (let i = 0; i < 60; i++) T.tickMovesForTest([]);
    T.spawnAt('Zombie', 0, -1.4); T.stepCombat(.5); T.attackWith(0, 'climb', 3); // the longest hold
    let me; T.getScene().traverse(o => { if (o.name === 'Third person player') me = o; });
    const text = array => { const u = new Uint8Array(array.buffer); let s = ''; for (let i = 0; i < u.length; i += 30000) s += String.fromCharCode(...u.subarray(i, i + 30000)); return btoa(s); };
    const parts = () => { const list = []; me.traverse(o => { let seen = true; for (let q = o; q; q = q.parent) seen &&= q.visible; if (o.isMesh && seen && o.geometry.attributes.position) list.push(o); }); return list; };
    const at = me.position.clone();
    const skin = () => { me.updateMatrixWorld(true); return parts().map(o => {
      const n = o.geometry.attributes.position.count, a = new Float32Array(n * 3); if (o.isSkinnedMesh) o.skeleton.update();
      for (let i = 0; i < n; i++) { o.getVertexPosition(i, at); at.applyMatrix4(o.matrixWorld); at.toArray(a, i * 3); }
      return [`${o.name}|${o.material?.name || ''}`, text(a)]; }); };
    const triangles = parts().map(o => o.geometry.index && text(Uint32Array.from(o.geometry.index.array)));
    const frames = [];
    for (let n = 0; n < 176; n++) {
      T.stepCombat(1 / 60 - 1e-4); T.tickMovesForTest([]);
      if (n % 2 || n < 18) continue;
      const bones = {}, body = skin(); me.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = Array.from(o.matrixWorld.elements); });
      frames.push({ t: n / 60, held: !!T.held().by, at: T.getPlayerPosition(), body, bones });
    }
    return { triangles, frames };
  });
  fs.writeFileSync(out, JSON.stringify(result));
  console.log(`${result.frames.length} frames, held in ${result.frames.filter(f => f.held).length}`);
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
