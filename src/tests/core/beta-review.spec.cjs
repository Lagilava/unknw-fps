const { test, expect } = require('@playwright/test');
test.use({ channel: 'chrome' });
const URL = 'http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1';
test('beta review regressions: downloads, opening, pause, retries, progression and network recovery', async ({ page }) => {
  test.setTimeout(240000);
  const errors = [], assets = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/assets/')) assets.push(request.url()); });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 180000 });
  expect(assets.filter(url => /Pistol%20Animations|Pistol Animations/.test(url))).toEqual([]);
  expect(assets.filter(url => /animation-bank\.json\.gz/.test(url))).toHaveLength(1);
  expect(assets.filter(url => /Pete\.glb/.test(url))).toHaveLength(1);
  expect(await page.evaluate(() => window.__rbTest.getBetaState().animationKeys.length)).toBe(26);
  const groups = await page.evaluate(() => {
    const found = []; window.__rbTest.getScene().traverse(o => { if (o.name === 'StormWardenBody') found.push(o.geometry.groups.length); }); return found;
  });
  expect(groups.length).toBeGreaterThan(0);
  expect(Math.max(...groups)).toBeLessThanOrEqual(4);
  const transfers = await page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('/assets/')).reduce((sum, r) => sum + r.encodedBodySize, 0));
  console.log('First boot asset transfer MB:', (transfers / 1048576).toFixed(2));
  expect(transfers).toBeLessThan(60 * 1048576);
  expect(await page.evaluate(() => window.__rbTest.getScene().userData.propColliders.filter(c => c.maxY <= 2.2).length)).toBeGreaterThanOrEqual(20);
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__rbTest.getState() === 'playing');
  await page.evaluate(() => window.__rbTest.setUnlimitedHealth(true));
  expect(await page.evaluate(() => window.__rbTest.getEnemyCount())).toBe(2);
  expect(await page.evaluate(() => window.__rbTest.getNearestEnemy().dist)).toBeGreaterThanOrEqual(14);
  await expect(page.locator('#mission-help')).toContainText('HOLD THE RELAY');
  const relayDistances = await page.evaluate(() => Array.from({ length: 20 }, () => {
    const pos = window.__rbTest.getPlayerPosition(), relay = window.__rbTest.beginRelayForTest();
    return Math.hypot(relay.x - pos.x, relay.z - pos.z);
  }));
  expect(Math.min(...relayDistances)).toBeGreaterThanOrEqual(35);
  expect(Math.max(...relayDistances)).toBeLessThanOrEqual(60);
  // Browser consumes Escape when locked: release the lock directly to exercise that event.
  await page.click('#gameCanvas');
  await page.waitForFunction(() => !!document.pointerLockElement);
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => window.__rbTest.getState() === 'paused');
  await expect(page.locator('#resumeBtn')).toBeVisible();
  await page.click('#settingsBtn');
  await expect(page.locator('#opt-vol-music')).toBeVisible();
  await page.locator('#opt-graphics button[data-value="low"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rb-graphics-v1')).choice)).toBe('low'); // built at the next start
  await page.locator('#keybinding-list button[data-key="KeyW"]').click();
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('room-breach-settings-v2')).keybindings.KeyW)).toBe('ArrowUp');
  await page.keyboard.press('Escape');
  await page.click('#resumeBtn');
  await page.waitForFunction(() => window.__rbTest.getState() === 'playing');
  // Forced intro tests the real cleanup; retries must return straight to gameplay.
  expect(await page.evaluate(() => window.__rbTest.startIntroCutscene())).toBe(true);
  // Game cutscenes cannot be skipped: holding a key and clicking change nothing.
  await page.keyboard.down('Space'); await page.mouse.click(400, 300); await page.waitForTimeout(1500);
  expect(await page.evaluate(() => document.body.classList.contains('rb-cutscene'))).toBe(true);
  await page.keyboard.up('Space');
  await page.evaluate(() => window.__rbTest.skipCutscene());
  await page.waitForFunction(() => !document.body.classList.contains('rb-cutscene'), null, { timeout: 4000 });
  await page.evaluate(() => window.__rbTest.restart());
  expect(await page.evaluate(() => document.body.classList.contains('rb-cutscene'))).toBe(false);
  expect(await page.evaluate(() => window.__rbTest.getBetaState().packCost)).toBe(60);
  await page.evaluate(() => { window.__rbTest.setUnlimitedHealth(true); window.__rbTest.giveXp(1500); window.__rbTest.teleportTo(0, 175); });
  await page.waitForFunction(() => document.querySelector('#pack-prompt')?.textContent.includes('OVERCHARGE'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => document.querySelector('#pack-prompt')?.textContent.includes('VITALITY'));
  await page.keyboard.press('KeyE');
  expect(await page.evaluate(() => window.__rbTest.getBetaState().maxHp)).toBe(150);
  await page.evaluate(() => { window.__rbTest.teleportTo(0, 40); window.__rbTest.completeWave(); });
  await page.waitForFunction(() => window.__rbTest.getWave() === 2 && window.__rbTest.getState() === 'playing');
  expect(await page.evaluate(() => window.__rbTest.getHp())).toBe(150);
  // Host pause is still an active session, and heartbeat runs outside gameplay.
  await page.evaluate(() => window.__rbTest.setNetworkModeForTest('coop', true));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__rbTest.getState() === 'paused');
  await expect.poll(() => page.evaluate(() => window.__rbTest.getNetMessagesForTest().filter(m => m.t === 'session' && m.active && m.paused).length)).toBeGreaterThan(1);
  await page.click('#resumeBtn');
  await page.evaluate(() => {
    window.__rbTest.setNetworkModeForTest('coop', false);
    window.__rbTest.receiveNetForTest({ t: 'session', seq: 1, active: true, paused: true, mode: 'coop' });
  });
  expect(await page.evaluate(() => window.__rbTest.getBetaState().hostPaused)).toBe(true);
  await expect(page.locator('#host-paused-notice')).toBeVisible();
  for (let seq = 2; seq <= 11; seq++) {
    await page.waitForTimeout(1000);
    await page.evaluate(seq => window.__rbTest.receiveNetForTest({ t: 'session', seq, active: true, paused: true, mode: 'coop' }), seq);
  }
  expect(await page.evaluate(() => window.__rbTest.getNetActive())).toBe(true);
  await page.evaluate(() => window.__rbTest.receiveNetForTest({ t: 'session', seq: 12, active: true, paused: false, mode: 'coop' }));
  expect(await page.evaluate(() => window.__rbTest.getBetaState().hostPaused)).toBe(false);
  await page.evaluate(() => {
    window.__rbTest.receiveNetForTest({ t: 'state', seq: 20, x: 0, z: 0 }, 'remote-peer');
    window.__rbTest.receiveNetForTest({ t: 'state', seq: 21, x: 55, z: 70 }, 'remote-peer');
    window.__rbTest.receiveNetForTest({ t: 'state', seq: 22, x: 55.2, z: 70 }, 'remote-peer');
  });
  expect(await page.evaluate(() => window.__rbTest.getFirstRemoteTarget().x)).toBeCloseTo(55.2);
  expect(await page.locator('dialog[open]').count()).toBe(0);
  expect(errors).toEqual([]);
});
