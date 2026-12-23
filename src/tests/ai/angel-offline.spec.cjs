const fs=require('fs'),path=require('path');
// Verification-only (not part of the required suite): confirms the angel rigs'
// expressive motion — each variant's head bone moves with a distinct signature,
// and two instances of the same variant are desynced (per-instance seeds).
const { test, expect } = require("@playwright/test");

const gameUrl = "http://127.0.0.1:8000/?test=1";

test("angel variants move expressively and instances desync", async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(180000);
  const root = path.resolve('dist');
  const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.glb':'model/gltf-binary', '.wasm':'application/wasm',
    '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.ogg':'audio/ogg',
    '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };
  const loadedGuns = new Set();
  await page.route('http://127.0.0.1:8000/**', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      await route.fulfill({ status: 404, body: 'Not found' }); return;
    }
    if (pathname.endsWith('.glb')) {
      const match = pathname.match(/\/([a-z]+)-reload-[^/]+\.glb$/);
      if (match) loadedGuns.add(match[1]);
    }
    await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await page.goto(gameUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", { timeout: 180000 });
  await page.waitForFunction(() => !!window.__rbTest, { timeout: 120000 });

  await page.locator("#startBtn").click();
  await page.waitForFunction(() => window.__rbTest.getState() === "playing", { timeout: 60000 });

  // One of each variant + a second Warden for the desync check.
  await page.evaluate(() => {
    window.__rbTest.setUnlimitedHealth(true);
    window.__rbTest.spawnAt("Siege Drone", 6, -10);
    window.__rbTest.spawnAt("Siege Drone", -6, -10);
    window.__rbTest.spawnAt("Blink Seraph", 6, -16);
    window.__rbTest.spawnAt("Null Cherub", -6, -16);
  });
  await page.waitForTimeout(1500);

  // Sample each rig's head-bone world Y + yaw basis over ~3s.
  const data = await page.evaluate(async () => {
    const scene = window.__extSun?.parent;
    const rigs = [];
    scene?.traverseVisible((o) => {
      if (o.name === "StormWarden") {
        let owner = o;
        while(owner && !owner.userData.enemyRef)owner=owner.parent;
        const enemy = owner?.userData.enemyRef;
        if(!enemy?.alive) return;
        let head = null;
        o.traverse((c) => { if (!head && c.isBone && c.name === "head") head = c; });
        if (head) rigs.push({ root: o, head, type:enemy.typeName });
      }
    });
    const out = rigs.map(() => ({ y: [], rx: [] }));
    for (let i = 0; i < 60; i++) {
      rigs.forEach((r, idx) => {
        r.head.updateWorldMatrix(true, false);
        const e = r.head.matrixWorld.elements;
        out[idx].y.push(e[13]);   // world Y (hover bob)
        out[idx].rx.push(e[0]);   // basis X.x (captures head yaw/tilt changes)
      });
      await new Promise((res) => setTimeout(res, 50));
    }
    return { count: rigs.length, types:rigs.map(r=>r.type), out };
  });

  console.log("angel rigs captured:", data.count);
  expect(data.count).toBeGreaterThanOrEqual(4);

  console.log(data.types);
  expect(data.types.filter(t=>t==="Siege Drone").length).toBeGreaterThanOrEqual(2);
  expect(data.types).toEqual(expect.arrayContaining(["Blink Seraph","Null Cherub"]));
  const spread = (a) => Math.max(...a) - Math.min(...a);
  const corr = (a, b) => {
    const n = Math.min(a.length, b.length);
    const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
    return num / Math.max(1e-9, Math.sqrt(da * db));
  };

  // Every rig's head must move (bob + look), and its orientation must vary.
  data.out.forEach((s, i) => {
    console.log(`rig ${i}: ySpread=${spread(s.y).toFixed(3)} rxSpread=${spread(s.rx).toFixed(3)}`);
    expect(spread(s.y)).toBeGreaterThan(0.03);
    expect(spread(s.rx)).toBeGreaterThan(0.002);
  });

  // Instances must be desynced: no pair of bob series may be near-lockstep.
  for (let i = 0; i < data.out.length; i++) {
    for (let j = i + 1; j < data.out.length; j++) {
      // De-trend by differencing so shared vertical drift doesn't mask phase.
      const d = (a) => a.slice(1).map((v, k) => v - a[k]);
      const c = corr(d(data.out[i].y), d(data.out[j].y));
      console.log(`bob-delta correlation rig${i} vs rig${j}: ${c.toFixed(3)}`);
      expect(Math.abs(c)).toBeLessThan(0.9);
    }
  }
});

