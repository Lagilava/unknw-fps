// Usage: node src/scripts/capture-cutscene-frames.cjs <intro|blackout> <outDir> <t1,t2,...>
// Serves the repo with the static server and screenshots a cutscene at the given clock times.
const { chromium } = require("playwright"), path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const [kind, out, list] = process.argv.slice(2); const times = list.split(",").map(Number);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const srv = spawn(process.execPath, ["src/tests/static-server.cjs"], { env: { ...process.env, PORT: "8011", HOST: "127.0.0.1" }, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 1500));
  const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath: exe, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", e => console.log("pageerror", String(e).slice(0,200)));
    await page.goto("http://127.0.0.1:8011/src/first_person_shooter_room_game%20(1).html?test=1", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 240000 });
    await page.waitForTimeout(500); console.log("state", await page.evaluate(() => window.__rbTest && window.__rbTest.getState())); await page.locator("#startBtn").click({ timeout: 60000 }); console.log("clicked");
    await page.waitForFunction(() => window.__rbTest.getState() === "playing", null, { timeout: 180000 });
    await page.evaluate(() => window.__rbTest.setUnlimitedHealth(true));
    await page.waitForTimeout(1500);
    if (kind === "intro") await page.evaluate(() => window.__rbTest.startIntroCutscene());
    else await page.evaluate(() => window.__rbTest.startBlackoutCutsceneLit());
    let last = 0;
    for (const t of times) {
      if (kind === "intro") await page.evaluate(tt => window.__rbTest.introJump(tt), t);
      else await page.evaluate(d => window.__rbTest.advanceCutscene(d), Math.max(0, t - last));
      last = t;
      await page.waitForTimeout(kind === "intro" ? 2200 : 900);
      await page.screenshot({ path: path.join(out, `${kind}-${String(Math.round(t * 100)).padStart(4, "0")}.png`) });
    }
    console.log("captured", times.length);
  } finally { await browser.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
