// Renders the trailer's transparent title cards (cards.html) to PNGs, and
// optionally rasterises SVG diagrams for review.
//   node src/scripts/trailer/render-cards.cjs <outDir> [file.svg ...]
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs");
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto("file://" + path.join(__dirname, "cards.html").replace(/\\/g, "/"));
    for (const id of ["c1", "c2", "c3", "c4", "c5"]) {
      await page.evaluate(i => window.show(i), id);
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(out, `card_${id}.png`), omitBackground: true });
    }
    for (const svg of process.argv.slice(3)) {
      const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
      await p.goto("file://" + path.resolve(svg).replace(/\\/g, "/"));
      const box = await p.evaluate(() => { const s = document.querySelector("svg"); return { w: s.width.baseVal.value, h: s.height.baseVal.value }; });
      await p.setViewportSize({ width: Math.ceil(box.w), height: Math.ceil(box.h) });
      await p.screenshot({ path: path.join(out, path.basename(svg, ".svg") + ".png") });
      await p.close();
    }
    console.log("rendered to", out);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
