// Cold-start time of the PACKAGED app (release/win-unpacked/UNKNW.exe) to the boot-ready gate.
const { test, expect, _electron } = require("@playwright/test");
const path = require("node:path");
const fs = require("node:fs");
const exe = path.join(__dirname, "..", "..", "..", "release", "win-unpacked", "UNKNW.exe");
test.skip(!fs.existsSync(exe), "run `npm run dist:win` first");
test("packaged app reaches the ready gate", async () => {
  const t0 = Date.now();
  const app = await _electron.launch({ executablePath: exe, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "ELECTRON_RUN_AS_NODE")) });
  const page = await app.firstWindow();
  await page.waitForFunction(() => document.body?.dataset?.rbReady === "1", null, { timeout: 180000 });
  console.log("PACKAGED_READY_MS", Date.now() - t0, page.url());
  expect(page.url().startsWith("app://game/")).toBe(true);
  await app.close();
});
