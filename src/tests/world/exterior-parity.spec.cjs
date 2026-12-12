const { test, expect, _electron } = require('@playwright/test');
const path = require('node:path');

async function inspect(page) {
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 180000 });
  return page.evaluate(() => {
    const scene = window.__rbTest.getScene();
    const named = name => scene.children.filter(o => o.name === name).map(o => o.position.toArray());
    const roomLights = [];
    scene.traverse(o => { if (/^(HeroCeilingLight|CeilingLight|SoftBounceLight|CeilingPanelAreaLight)$/.test(o.name)) roomLights.push(o.name); });
    return {
      mobile: window.__mobileMode,
      exteriorObjects: scene.children.filter(o => /Exterior/.test(o.name)).map(o => o.name),
      cars: named('Exterior / procedural parked car'), trees: named('Exterior / street tree'), roomLights,
      mystery: scene.getObjectByName('Mystery Box').position.toArray(),
      footprints: window.__extMapFootprints,
      layout: window.__extMapLayout,
      hud: !!document.querySelector('#wallet-readout'),
      clear: [[0, 123], [-44, 123], [44, 123], [10, 137], [0, 170], [0, 180], [-36, 175], [36, 175]]
        .map(([x, z]) => !window.__extWallAt(x, z) && !window.__physics.blocksAt(x, z, 0.4)),
    };
  });
}

async function capture(page, prefix) {
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__rbTest.getState() === 'playing');
  await page.evaluate(() => window.__rbTest.setUnlimitedHealth(true));
  for (const [name, pose] of [
    ['avenue', [0, 6, 127, 0, 3, 182, 65]],
    ['storefront', [-22, 3, 158, -44, 3, 176, 65]],
    ['square', [12, 3, 194, 0, 2, 175, 65]],
  ]) {
    await page.evaluate(p => window.__rbTest.freeCam(...p), pose);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-artifacts/exterior-${prefix}-${name}.png` });
  }
}

test('HTTP and Electron share the current page, exterior models and unlit construction shell', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  const browser = await inspect(page);
  expect(browser.cars).toHaveLength(7);
  expect(browser.trees).toHaveLength(6);
  expect(browser.roomLights).toEqual([]);
  expect(browser.mystery).toEqual([10, 0, 140]);
  expect(browser.hud).toBe(true);
  expect(browser.clear.every(Boolean)).toBe(true);
  await capture(page, 'chrome');
  await page.close();
  const app = await _electron.launch({ args: [path.resolve(__dirname, '../../..')],
    env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !['ELECTRON_RUN_AS_NODE', 'ELECTRON_DEV'].includes(k))) });
  try {
    const desktop = await app.firstWindow();
    await desktop.waitForURL('app://game/index.html', { waitUntil: 'domcontentloaded' });
    await desktop.goto('app://game/index.html?test=1');
    await desktop.setViewportSize({ width: 1280, height: 720 });
    desktop.on('pageerror', e => errors.push(e.message));
    expect(await inspect(desktop)).toEqual(browser);
    await capture(desktop, 'electron');
  } finally { await app.close(); }
  expect(errors).toEqual([]);
});
