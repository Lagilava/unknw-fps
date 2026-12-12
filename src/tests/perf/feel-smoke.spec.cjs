// Feel-change smoke: boots, starts a mission, jumps (incl. a buffered re-jump), and asserts
// the frame loop threw nothing. Feel itself (raw input, ADS sens, coyote) needs a human.
const { test, expect } = require("@playwright/test");
const URL = "http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1";

test("feel smoke: jump, buffered re-jump, no frame exceptions", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && /Frame exception|animate/.test(m.text())) errors.push(m.text()); });

  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", { timeout: 180000 });
  await page.waitForFunction(() => window.__rbTest, { timeout: 15000 });
  await page.locator("#startBtn").click();
  await page.waitForFunction(() => window.__rbTest.getState() === "playing", { timeout: 15000 });
  await page.waitForTimeout(3000);

  const y = () => page.evaluate(() => window.__rbTest.getPlayerPosition().y);
  const base = await y();
  await page.keyboard.down("Space");
  await page.waitForTimeout(80);
  await page.keyboard.up("Space");
  // Sample the jump apex.
  let peak = base;
  for (let i = 0; i < 12; i++) { peak = Math.max(peak, await y()); await page.waitForTimeout(60); }
  expect(peak).toBeGreaterThan(base + 0.3);

  // Wait to land, then tap Space again shortly before touching down (buffer path).
  await page.waitForFunction((b) => window.__rbTest.getPlayerPosition().y < b + 0.05, base, { timeout: 8000 });
  await page.keyboard.down("Space");
  await page.waitForTimeout(80);
  await page.keyboard.up("Space");
  let peak2 = base;
  for (let i = 0; i < 12; i++) { peak2 = Math.max(peak2, await y()); await page.waitForTimeout(60); }
  expect(peak2).toBeGreaterThan(base + 0.3);

  const prof = await page.evaluate(() => window.__rbProfile());
  console.log("PROFILE", JSON.stringify(prof));
  expect(errors).toEqual([]);
});
