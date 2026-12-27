// Samples the exterior collision footprints (window.__extWallAt) on a 2 m grid
// so draw-readme-diagrams.cjs can draw the real city blocks.
//   node src/scripts/trailer/sample-map.cjs [out.json]
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const ROOT = path.resolve(__dirname, "../../..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "docs", "media", "diagrams", "map-sample.json"));
(async () => {
  const srv = spawn(process.execPath, ["src/tests/static-server.cjs"], { cwd: ROOT, env: { ...process.env, PORT: "8014", HOST: "127.0.0.1" }, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 1500));
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto("http://127.0.0.1:8014/src/first_person_shooter_room_game%20(1).html?test=1", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 300000 });
    const sample = await page.evaluate(() => {
      const step = 2, blocked = [], b = window.__extBounds;
      for (let x = b.xMin + 1; x < b.xMax; x += step)
        for (let z = b.zNear + 1; z < b.zFar; z += step)
          if (window.__extWallAt(x, z)) blocked.push([x, z]);
      return { step, bounds: b, blocked };
    });
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(sample));
    console.log("sampled", sample.blocked.length, "blocked cells ->", OUT);
  } finally { await browser.close(); srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
