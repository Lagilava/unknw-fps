// After a blackout wave the player holds E to restart the grid; the power only
// returns (and the next wave only starts) once they do.
const { test, expect } = require("@playwright/test");
const URL = "http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1";
test("blackout payoff waits for the player, then restores the grid", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", { timeout: 180000 });
  await page.locator("#startBtn").click();
  await page.waitForFunction(() => window.__rbTest.getState() === "playing", { timeout: 15000 });
  await page.evaluate(() => { window.__payoff = window.__rbTest.runBlackoutPayoff().then((v) => (window.__payoffDone = v)); });
  await page.waitForFunction(() => window.__rbTest.isDark(), { timeout: 15000 });
  await expect(page.locator("#rb-grid-prompt")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__payoffDone)).toBeUndefined(); // still waiting
  await page.keyboard.down("KeyE");
  await page.waitForFunction(() => window.__payoffDone !== undefined, { timeout: 120000 });
  await page.keyboard.up("KeyE");
  expect(await page.evaluate(() => window.__payoffDone)).toBe(true);
  expect(await page.evaluate(() => window.__rbTest.isDark())).toBe(false);
});
