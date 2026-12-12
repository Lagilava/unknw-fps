// Launches the packaged-style Electron shell against dist/ and waits for the game's boot gate.
// Run `npx vite build` first. Checks asset loading and mouse capture at mission start/resume.
const { test, expect, _electron } = require("@playwright/test");
const path = require("node:path");

test("electron shell boots and captures the mouse at mission start and resume", async () => {
  const app = await _electron.launch({ args: [path.join(__dirname, "..", "..", "..")], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "ELECTRON_RUN_AS_NODE")) });
  try {
    const page = await app.firstWindow();
    const failed = [];
    page.on("response", (r) => { if (r.status() >= 400) failed.push(r.status() + " " + r.url()); });
    await page.waitForFunction(() => document.body?.dataset?.rbReady === "1", null, { timeout: 180000 });
    expect(page.url().startsWith("app://game/")).toBe(true);
    const info = await page.evaluate(() => ({ canvas: !!document.querySelector("canvas"), gl: !!document.createElement("canvas").getContext("webgl2") }));
    console.log("ELECTRON", JSON.stringify({ url: page.url(), ...info, failed: failed.slice(0, 8) }));
    expect(info.canvas).toBe(true);
    await page.locator("#startBtn").click();
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector("canvas"), null, { timeout: 10000 });

    // Skip the opening cinematic before checking pause/resume.
    await page.keyboard.down("Space");
    await page.waitForFunction(() => !document.body.classList.contains("rb-cutscene"));
    await page.keyboard.up("Space");
    await page.keyboard.press("Escape");
    await expect(page.locator("#resumeBtn")).toBeVisible();
    expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
    await page.locator("#resumeBtn").click();
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector("canvas"), null, { timeout: 10000 });
  } finally {
    await app.close();
  }
});
