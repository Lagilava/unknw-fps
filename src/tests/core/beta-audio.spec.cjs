const { test, expect } = require('@playwright/test');
test.use({ channel: 'chrome' });
test('arena has an audible bed and movement plays footsteps, jump and landing', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 180000 });
  await page.click('#startBtn');
  await page.waitForFunction(() => window.__rbTest.getState() === 'playing');
  await page.evaluate(() => {
    window.__rbTest.setUnlimitedHealth(true);
    window.__rbTest.teleportTo(0, 50);
    const ctx = window.__rbTest.getAudioContextForTest();
    const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
    window.__rbTest.getAudioBusForTest().master.connect(analyser);
    window.__betaMeter = analyser;
    window.__betaMovementSounds = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      for (const key of ['footstep1', 'footstep2', 'land']) {
        if (this.buffer === window.__rbTest.getSampleForTest(key)) window.__betaMovementSounds.push(key);
      }
      return start.apply(this, args);
    };
  });
  await expect.poll(() => page.evaluate(() => {
    const data = new Float32Array(2048); window.__betaMeter.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((sum, sample) => sum + sample * sample, 0) / data.length);
  })).toBeGreaterThan(.00001);
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__betaMovementSounds.filter(name => name.startsWith('footstep')).length)).toBeGreaterThan(1);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space', { delay: 150 });
  await expect.poll(() => page.evaluate(() => window.__betaMovementSounds.includes('land')), { timeout: 6000 }).toBe(true);
  // Freeze playback while paused, then reopen Settings and persist music/motion choices.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__rbTest.getState() === 'paused');
  await page.click('#settingsBtn');
  await page.locator('#opt-vol-music').fill('0'); await page.locator('#opt-vol-music').dispatchEvent('input');
  await page.locator('#opt-motion').fill('0'); await page.locator('#opt-motion').dispatchEvent('input');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('room-breach-settings-v2')).vol_music)).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('room-breach-settings-v2')).cameraMotionScale)).toBe(0);
  expect(errors).toEqual([]);
});
