// Records the trailer's gameplay clips frame by frame at a steady 30 fps, with no HUD.
//   node src/scripts/trailer/capture-trailer.cjs <workDir> [--only=a,b]
// The page's clock is virtual: requestAnimationFrame and performance.now are taken over after boot, and
// every frame advances the game exactly 1/30 s before it is grabbed. A slow machine just records slower;
// the footage is always smooth. Needs a real GPU (installed Chrome headless on ANGLE/D3D11).
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "../../..");
const args = process.argv.slice(2);
const WORK = path.resolve(args.find(a => !a.startsWith("--")) || path.join(ROOT, "test-artifacts", "trailer-clips"));
const ONLY = (args.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const PORT = 8014, W = 1920, H = 1080, FPS = 30, STEP = 1000 / FPS;
const ARENA = { x: 0, z: 112 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wanted = n => !ONLY.length || ONLY.includes(n);
fs.mkdirSync(WORK, { recursive: true });

(async () => {
  const srv = spawn(process.execPath, ["src/tests/static-server.cjs"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" }, stdio: "ignore" });
  await sleep(1500);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--force_high_performance_gpu"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on("pageerror", e => console.log("pageerror", String(e).slice(0, 200)));
    const cdp = await page.context().newCDPSession(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 12 });
      localStorage.setItem("rb-graphics-v1", JSON.stringify({ choice: "high", auto: "high" }));
      localStorage.setItem("rb-prefs-v1", JSON.stringify({
        damageNumbers: false, hitMarkers: false, killFeed: false, minimap: false, crosshair: "off",
        storyToasts: false, smartRes: false, subtitles: false,
      }));
      // The virtual clock.
      const realRaf = window.requestAnimationFrame.bind(window), realNow = performance.now.bind(performance);
      let on = false, vt = 0, queue = [];
      performance.now = () => (on ? vt : realNow());
      window.requestAnimationFrame = cb => { if (on) { queue.push(cb); return queue.length; } return realRaf(cb); };
      window.__vclock = {
        start() { if (on) return; vt = realNow(); on = true; },
        stop() { if (!on) return; on = false; const q = queue; queue = []; q.forEach(cb => realRaf(cb)); },
        step(ms, n = 1) { for (let i = 0; i < n; i++) { vt += ms; const q = queue; queue = []; for (const cb of q) { try { cb(vt); } catch (e) { console.error(e); } } } },
      };
    });
    const T = (fn, arg) => page.evaluate(fn, arg);
    // Game time passes only when we step it.
    const adv = async ms => { const n = Math.max(1, Math.round(ms / STEP)); for (let i = 0; i < n; i += 10) await T(([s, k]) => window.__vclock.step(s, k), [STEP, Math.min(10, n - i)]); };
    const until = async (fn, maxMs = 60000) => { for (let t = 0; t < maxMs; t += 500) { if (await T(fn)) return true; await adv(500); } return false; };

    // Records `ms` of game time. events: [[atMs, async fn], ...]
    const record = async (name, ms, events = []) => {
      await T(() => { const b = window.__rbTest.getScene().getObjectByName("Arena / wave billboard"); if (b) b.scale.set(0.0001, 0.0001, 0.0001); });
      const dir = path.join(WORK, name);
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      const n = Math.round(ms / STEP), queue = [...events].sort((a, b) => a[0] - b[0]);
      const t0 = Date.now();
      for (let i = 0; i < n; i++) {
        while (queue.length && queue[0][0] <= i * STEP) await queue.shift()[1]();
        await T(s => window.__vclock.step(s), STEP);
        const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
        fs.writeFileSync(path.join(dir, `f${String(i).padStart(5, "0")}.jpg`), Buffer.from(shot.data, "base64"));
      }
      console.log(`  clip ${name}: ${n} frames (${(ms / 1000).toFixed(1)} s) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    };

    // ── boot (real clock) ───────────────────────────────────────────────────
    await page.goto(`http://127.0.0.1:${PORT}/src/first_person_shooter_room_game%20(1).html?test=1`, { waitUntil: "domcontentloaded", timeout: 0 });
    await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 600000 });
    await page.addStyleTag({ content: `
      body.media-clean > :not(canvas):not(#grade-overlay):not(#cinematic-overlay):not(script):not(style) { visibility: hidden !important; }
      body.media-clean #relay-waypoint, body.media-clean #perk-row, .rb-cap { visibility: hidden !important; display: none !important; }` });
    await sleep(3000);
    await T(() => document.getElementById("shadow-performance-prompt")?.querySelector('[data-choice="keep"]')?.click());
    await page.locator("#startBtn").click();
    await page.waitForFunction(() => window.__rbTest.getState() === "playing", null, { timeout: 120000 });
    await T(() => { window.__rbTest.setUnlimitedHealth(true); window.__rbTest.giveXp(90000); });
    await sleep(3000);
    await T(() => document.body.classList.add("media-clean"));
    await T(() => window.__vclock.start());

    // ── the arrival (intro cutscene) ────────────────────────────────────────
    if (wanted("t_intro")) {
      await T(() => { window.__rbTest.setWave(1); window.__rbTest.setWaveLighting(1); window.__rbTest.startIntroCutscene(); });
      await record("t_intro", 24000);
      await T(() => window.__rbTest.skipCutscene());
      await adv(1500);
    }

    const clearField = async () => {
      await T(() => window.__rbTest.completeWave());
      for (let i = 0; i < 120; i++) {
        if (await T(() => window.__rbTest.getState() === "playing")) break;
        if (await T(() => !!document.querySelector(".rb-stage, #story-note"))) await page.keyboard.press("Escape");
        await adv(500);
      }
      await adv(800);
      await T(() => window.__rbTest.setUnlimitedHealth(true));
    };
    const pan = (y0, y1, p0, p1, ms) => T(([a, y0, y1, p0, p1, ms]) => {
      const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, t0 = performance.now();
      const step = () => { const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k); window.__rbTest.tpTo(a.x, a.z, y0 + (y1 - y0) * e, p0 + (p1 - p0) * e); if (k < 1) requestAnimationFrame(step); };
      step();
    }, [ARENA, y0, y1, p0, p1, ms]);
    const down = () => page.mouse.down(), up = () => page.mouse.up();

    // One combat shot: clear the field, stage it, let the AI wake up, then record.
    const shot = async (name, { gun = "rifle", wave = 0, lighting = 0, setup, settle = 1500, ms = 4000, events = [] }) => {
      if (!wanted(name)) return;
      await clearField();
      if (wave) await T(w => window.__rbTest.setWave?.(w), wave);
      if (lighting) await T(l => window.__rbTest.setWaveLighting(l), lighting);
      await T(([a, g]) => { window.__rbTest.tpTo(a.x, a.z, 0, 0); window.__rbTest.grantGun(g); }, [ARENA, gun]);
      await T(s => (0, eval)(s)(window.__rbTest), setup.toString());
      await adv(settle);
      await T(() => window.__rbTest.aimAtNearest());
      await record(name, ms, events);
      await up();
    };

    const fireFrom = (at, len) => [[at, down], [at + len, up]];
    await shot("t_wardens", { setup: t => { t.spawnAt("Siege Drone", -7, -22); t.spawnAt("Siege Drone", 8, -25); t.spawnAt("Siege Drone", 0, -30); }, ms: 4500, settle: 2200,
      events: [[0, () => pan(-0.22, 0.18, -0.06, -0.03, 4500)], ...fireFrom(900, 3400)] });
    await shot("t_zombies", { gun: "shotgun", setup: t => { for (let i = 0; i < 10; i++) t.spawnAt("Zombie", -10 + i * 2.2, -15 - (i % 3) * 3); }, ms: 4000, settle: 900,
      events: [[300, down], [600, up], [1300, down], [1600, up], [2300, down], [2600, up], [3200, down], [3500, up]] });
    await shot("t_seraph", { setup: t => { t.spawnAt("Blink Seraph", 0, -11); t.spawnAt("Blink Seraph", -6, -14); t.spawnAt("Blink Seraph", 6, -14); }, ms: 4000, settle: 1600,
      events: fireFrom(400, 3200) });
    await shot("t_cherub", { setup: t => { t.spawnAt("Null Cherub", 0, -17); }, ms: 4500, settle: 1400,
      events: [[300, () => T(() => window.__rbTest.forceMegaBlast())], ...fireFrom(2600, 1800)] });
    await shot("t_clones", { wave: 7, lighting: 7, setup: t => { t.spawnAt("Cloned Ghost", -3, -8); t.spawnAt("Cloned Ghost", 3, -9); t.spawnAt("Cloned Ghost", 0, -12); }, ms: 4000, settle: 700,
      events: fireFrom(500, 3000) });
    await shot("t_roll", { setup: t => { t.spawnAt("Siege Drone", 2, -18); t.spawnAt("Zombie", -3, -10); t.spawnAt("Zombie", 3, -11); }, ms: 3500, settle: 1500,
      events: [...fireFrom(200, 900), [1300, async () => { await page.keyboard.down("ShiftLeft"); await page.keyboard.down("KeyA"); await page.keyboard.press("Space"); }],
        [2100, async () => { await page.keyboard.up("KeyA"); await page.keyboard.up("ShiftLeft"); }], ...fireFrom(2400, 1000)] });
    await shot("t_slow", { wave: 8, setup: t => { for (let i = 0; i < 6; i++) t.spawnAt("Zombie", -7 + i * 2.8, -13 - (i % 2) * 3); t.spawnAt("Siege Drone", 0, -24); }, ms: 5000, settle: 1000,
      events: [[200, () => page.keyboard.press("KeyG")], ...fireFrom(1200, 3600)] });
    // Blackout: the incinerator.
    const flame = async (name, setup, panArgs, ms = 5500) => {
      if (!wanted(name)) return;
      await clearField();
      await T(a => { window.__rbTest.setWaveLighting(10); window.__rbTest.tpTo(a.x, a.z, 0, -0.02); }, ARENA);
      await T(s => (0, eval)(s)(window.__rbTest), setup.toString());
      await adv(1600);
      await T(() => window.__rbTest.aimAtNearest());
      await record(name, ms, [[0, () => pan(...panArgs, ms)], ...fireFrom(300, ms - 500)]);
      await up();
    };
    await flame("t_flame1", t => { t.spawnAt("Zombie", -4, -10); t.spawnAt("Zombie", 3, -9); t.spawnAt("Zombie", 0, -13); t.spawnAt("Zombie", -7, -14); t.spawnAt("Siege Drone", 6, -22); }, [-0.35, 0.3, -0.06, -0.02]);
    await flame("t_flame2", t => { for (let i = 0; i < 8; i++) t.spawnAt("Zombie", -9 + i * 2.5, -9 - (i % 3) * 2.5); t.spawnAt("Null Cherub", 0, -20); }, [0.3, -0.25, -0.05, -0.02]);
  } finally {
    await browser.close().catch(() => {});
    srv.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
