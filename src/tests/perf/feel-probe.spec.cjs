// Game-feel probe: per-system CPU breakdown of jsUpdateMs (via __rbProfile) with enemies alive.
// NOTE: headless Chromium is far slower than a desktop GPU session — read the RATIOS
// between buckets, not absolute fps.
const { test, expect } = require("@playwright/test");
const URL = "http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1";

test("feel probe: per-system update cost", async ({ page }) => {
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", { timeout: 180000 });
  await page.waitForFunction(() => window.__rbTest, { timeout: 15000 });
  await page.locator("#startBtn").click();
  await page.waitForFunction(() => window.__rbTest.getState() === "playing", { timeout: 15000 });
  await page.waitForFunction(() => window.__rbTest.getEnemyCount() > 0, { timeout: 15000 });
  await page.waitForTimeout(20000);
  const runs = [];
  for (let i = 0; i < 4; i++) {
    runs.push(await page.evaluate(() => ({ p: window.__rbProfile(), e: window.__rbTest.getEnemyCount(), f: window.__rbTest.getFrameStats() })));
    await page.waitForTimeout(3000);
  }
  for (const r of runs) console.log("PROFILE", JSON.stringify(r));
  expect(runs.length).toBe(4);
});
