// Captures the README media: stills into docs/media/ and the raw trailer clips
// (CDP screencast frames + timestamps) into a work folder.
//
//   node src/scripts/capture-readme-media.cjs [workDir] [--only=a,b] [--stills] [--clips]
//
// Needs a real GPU: it launches installed Chrome headless on ANGLE/D3D11. On
// SwiftShader the scene renders at ~2 fps and the HDR sky washes out.
//
// Staging uses the read-only ?test=1 harness (window.__rbTest). Geometry notes
// (copied from src/tests/ui/readme-shots.spec.cjs, which they cost to learn):
//   tpTo(x, z, yawRad, pitchRad): yaw = PI faces +Z, yaw = 0 faces -Z.
//   spawnAt(type, dx, dz) offsets are WORLD axes, and resolve through the MAP grid
//   (z ~ -40 .. 120), so combat is staged in the open southern band at (0, 112).
//   freeCam(...) freezes enemy AI (cutscene mode): use it for vistas only.
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "../..");
const args = process.argv.slice(2);
const WORK = path.resolve(args.find(a => !a.startsWith("--")) || path.join(ROOT, "test-artifacts", "trailer"));
const ONLY = (args.find(a => a.startsWith("--only=")) || "").slice(7).split(",").filter(Boolean);
const DO_STILLS = !args.includes("--clips");
const DO_CLIPS = !args.includes("--stills");
const STILLS = path.join(ROOT, "docs", "media");
const PORT = 8013;
const W = 1920, H = 1080;
const ARENA = { x: 0, z: 112 };

fs.mkdirSync(STILLS, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });
const wanted = name => !ONLY.length || ONLY.includes(name);
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const srv = spawn(process.execPath, ["src/tests/static-server.cjs"], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" }, stdio: "ignore" });
  await sleep(1500);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--force_high_performance_gpu", "--autoplay-policy=no-user-gesture-required"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on("pageerror", e => console.log("pageerror", String(e).slice(0, 200)));
    const cdp = await page.context().newCDPSession(page);

    // ── helpers ────────────────────────────────────────────────────────────
    const T = (fn, arg) => page.evaluate(fn, arg);
    const dismissPerf = () => T(() => document.getElementById("shadow-performance-prompt")?.querySelector('[data-choice="keep"]')?.click());
    await page.addStyleTag({ content: `
      body.media-clean > :not(canvas):not(#grade-overlay):not(#cinematic-overlay):not(script):not(style) { visibility: hidden !important; }
      body.media-clean #relay-waypoint, body.media-clean #perk-row { visibility: hidden !important; }
      .rb-cap { display: none !important; }` }).catch(() => {});
    const clean = on => T(v => document.body.classList.toggle("media-clean", v), on);
    const still = async name => {
      if (!wanted(name)) return;
      await dismissPerf();
      await page.screenshot({ path: path.join(STILLS, `${name}.jpg`), type: "jpeg", quality: 86 });
      console.log("  still", name);
    };
    const clearField = async () => {
      await T(() => window.__rbTest.completeWave());
      // Story scenes and notes play between waves: skip them the way a player would (Esc).
      for (let i = 0; i < 90; i++) {
        if (await T(() => window.__rbTest.getState() === "playing")) break;
        if (await T(() => !!document.querySelector(".rb-stage, #story-note"))) await page.keyboard.press("Escape");
        await sleep(700);
      }
      await page.waitForFunction(() => window.__rbTest.getState() === "playing", null, { timeout: 60000 });
      await sleep(1000);
      await T(() => window.__rbTest.setUnlimitedHealth(true));
    };
    // Smooth camera moves run inside the page on rAF so they are frame-exact.
    const installMovers = () => T(() => {
      const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const lerp = (a, b, t) => a + (b - a) * t;
      window.__mediaDolly = (from, to, ms) => new Promise(done => {
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k);
          const p = from.map((v, i) => lerp(v, to[i], e));
          window.__rbTest.freeCam(p[0], p[1], p[2], p[3], p[4], p[5], p[6]);
          if (k < 1) requestAnimationFrame(step); else done();
        };
        step();
      });
      // Slow over-shoulder pan: yaw/pitch interpolate while the game runs live.
      window.__mediaPan = (x, z, y0, y1, p0, p1, ms) => new Promise(done => {
        const t0 = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k);
          window.__rbTest.tpTo(x, z, lerp(y0, y1, e), lerp(p0, p1, e));
          if (k < 1) requestAnimationFrame(step); else done();
        };
        step();
      });
    });
    // Records a clip: CDP screencast frames with their capture timestamps.
    const record = async (name, ms, during) => {
      if (!wanted(name) || !DO_CLIPS) return;
      const dir = path.join(WORK, name);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const frames = [];
      const onFrame = async f => {
        const i = frames.length;
        frames.push({ file: `f${String(i).padStart(5, "0")}.jpg`, t: f.metadata.timestamp });
        fs.writeFileSync(path.join(dir, frames[i].file), Buffer.from(f.data, "base64"));
        cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
      };
      cdp.on("Page.screencastFrame", onFrame);
      await dismissPerf();
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 90, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
      const work = during ? during() : Promise.resolve();
      await Promise.all([work, sleep(ms)]);
      await cdp.send("Page.stopScreencast");
      cdp.off("Page.screencastFrame", onFrame);
      fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify(frames));
      const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0;
      console.log(`  clip ${name}: ${frames.length} frames over ${span.toFixed(2)} s (${(frames.length / Math.max(span, .001)).toFixed(1)} fps)`);
    };

    // ── boot ────────────────────────────────────────────────────────────────
    await page.goto(`http://127.0.0.1:${PORT}/src/first_person_shooter_room_game%20(1).html?test=1`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 300000 });
    await page.addStyleTag({ content: `.rb-cap { display: none !important; } body.media-clean > :not(canvas):not(#grade-overlay):not(#cinematic-overlay):not(script):not(style) { visibility: hidden !important; }` });
    await installMovers();
    await sleep(3500);

    // Menu: the live plaza orbit behind the Halo-style list.
    if (DO_STILLS) await still("menu");
    await clean(true);
    await record("menu_orbit", 7000);
    await clean(false);
    if (DO_STILLS && wanted("intel_records")) {
      await page.locator("#intelBtn").click(); await sleep(1500); await still("intel_records");
      await page.keyboard.press("Escape"); await sleep(900);
    }

    await page.locator("#startBtn").click();
    await page.waitForFunction(() => window.__rbTest.getState() === "playing", null, { timeout: 120000 });
    await T(() => { window.__rbTest.setUnlimitedHealth(true); window.__rbTest.giveXp(90000); });
    await sleep(3500);

    // Intro cutscene in real time: TRON grid draw-in, render-in, the choir.
    if (wanted("intro") || wanted("intro_grid") || wanted("intro_choir")) {
      await T(() => { window.__rbTest.setWave(1); window.__rbTest.setWaveLighting(1); window.__rbTest.startIntroCutscene(); });
      if (DO_CLIPS && wanted("intro")) {
        await clean(true);
        await record("intro", 28500);
        await clean(false);
      }
      if (false) { // intro stills are lifted from the real-time clip instead
        await T(() => window.__rbTest.startIntroCutscene());
        for (const [t, name] of [[1.6, "intro_grid"], [2.9, "intro_render"], [4.6, "intro_choir"]]) {
          await T(tt => window.__rbTest.introJump(tt), t); await sleep(2000);
          await clean(true); await still(name); await clean(false);
        }
      }
      await T(() => window.__rbTest.skipCutscene());
      await sleep(2500);
    }

    // ── stills: places ──────────────────────────────────────────────────────
    if (DO_STILLS) {
      await clearField();
      for (const [name, x, z, yw, pt] of [
        ["pack_a_punch", 0.6, 16, Math.PI, -0.02],
        ["mystery_box", -0.6, 10.5, 0, -0.05],
        ["perk_statue", 0, 167, Math.PI, 0.03],
        ["interior_construction", 10, 36, 0.7, -0.03],
        ["interior_blockwork", -12, 30, 2.2, 0],
        ["street", 20, 149, -Math.PI / 2, -0.03],
      ]) {
        if (!wanted(name)) continue;
        await T(a => window.__rbTest.tpTo(a[0], a[1], a[2], a[3]), [x, z, yw, pt]);
        await sleep(2400);
        await still(name);
      }
      if (wanted("city_district")) {
        await T(() => window.__rbTest.freeCam(-40, 46, 120, 10, 4, 210, 62)); await sleep(2400);
        await clean(true); await still("city_district"); await clean(false);
        await T(() => window.__rbTest.freeCamOff()); await sleep(800);
      }
      if (wanted("overhead_map")) {
        await T(() => window.__rbTest.freeCam(0, 230, 70, 0, 0, 71, 55)); await sleep(2600);
        await clean(true); await still("overhead_map"); await clean(false);
        await T(() => window.__rbTest.freeCamOff()); await sleep(800);
      }
    }

    // ── clips: vistas (freeCam) ─────────────────────────────────────────────
    await clean(true);
    await record("vista_city", 6500, () => T(() => window.__mediaDolly([-60, 30, 100, 0, 10, 200, 55], [-20, 22, 130, 20, 8, 210, 50], 6500)));
    await record("vista_high", 6000, () => T(() => window.__mediaDolly([30, 70, 40, 0, 0, 120, 60], [-30, 60, 60, 0, 0, 140, 60], 6000)));
    await record("vista_statue", 6000, () => T(() => window.__mediaDolly([18, 6, 158, 0, 9, 175, 45], [-14, 4, 160, 0, 10, 175, 40], 6000)));
    await T(() => window.__rbTest.freeCamOff());
    await clean(false);
    await sleep(800);

    // ── combat (live AI, gameplay camera) ───────────────────────────────────
    const combat = async (name, setup, { gun = "rifle", fire = 0, ms = 5000, pan = null, settleMs = 1500, shotAt = 0 } = {}) => {
      const isClip = name.startsWith("clip_");
      if (!wanted(name) || (isClip && !DO_CLIPS) || (!isClip && !DO_STILLS)) return;
      await clearField();
      await T(([a, g, s]) => { window.__rbTest.tpTo(a.x, a.z, 0, 0); window.__rbTest.grantGun(g); (0, eval)(s)(window.__rbTest); }, [ARENA, gun, setup.toString()]);
      await sleep(settleMs);
      await T(() => window.__rbTest.aimAtNearest());
      if (isClip) {
        await clean(true);
        await record(name, ms, async () => {
          if (pan) T(p => window.__mediaPan(p[0], p[1], p[2], p[3], p[4], p[5], p[6]), pan);
          if (fire) { await sleep(fire); await page.mouse.down(); await sleep(ms - fire - 200); await page.mouse.up(); }
        });
        await clean(false);
      } else {
        if (shotAt) await sleep(shotAt);
        if (fire) { await page.mouse.down(); await sleep(fire); }
        await still(name);
        if (fire) await page.mouse.up();
      }
    };

    await combat("hero_combat", t => { t.spawnAt("Siege Drone", -8, -30); t.spawnAt("Siege Drone", 9, -33); t.spawnAt("Zombie", -4, -26); t.spawnAt("Zombie", 6, -28); t.spawnAt("Zombie", 0, -30); }, { fire: 160, settleMs: 700 });
    await combat("enemy_warden", t => { t.spawnAt("Siege Drone", -6, -16); t.spawnAt("Siege Drone", 7, -20); }, { shotAt: 2200 });
    await combat("enemy_seraph", t => { t.spawnAt("Blink Seraph", 0, -12); t.spawnAt("Blink Seraph", 5, -16); }, { shotAt: 1800 });
    await combat("enemy_cherub", t => { t.spawnAt("Null Cherub", 0, -18); setTimeout(() => t.forceMegaBlast(), 900); }, { shotAt: 1800 });
    await combat("enemy_zombies", t => { for (let i = 0; i < 8; i++) t.spawnAt("Zombie", -9 + i * 2.6, -11 - (i % 3) * 3.5); }, { gun: "shotgun", settleMs: 1300 });
    await combat("enemy_ghost", t => { t.spawnAt("Cloned Ghost", -3, -9); t.spawnAt("Cloned Ghost", 4, -11); }, { settleMs: 600, shotAt: 300 });

    await combat("clip_wardens", t => { t.spawnAt("Siege Drone", -8, -26); t.spawnAt("Siege Drone", 9, -29); t.spawnAt("Siege Drone", 0, -33); }, { ms: 5000, fire: 2600, pan: [ARENA.x, ARENA.z, -0.25, 0.2, -0.12, -0.05, 5000] });
    await combat("clip_zombies", t => { for (let i = 0; i < 10; i++) t.spawnAt("Zombie", -11 + i * 2.4, -16 - (i % 3) * 3.5); }, { gun: "shotgun", ms: 4500, fire: 1800, settleMs: 900 });
    await combat("clip_rifle", t => { t.spawnAt("Zombie", -4, -17); t.spawnAt("Zombie", 6, -19); t.spawnAt("Zombie", 0, -22); t.spawnAt("Siege Drone", 3, -28); }, { ms: 4500, fire: 600 });
    await combat("clip_seraph", t => { t.spawnAt("Blink Seraph", 0, -12); t.spawnAt("Blink Seraph", -6, -15); t.spawnAt("Blink Seraph", 6, -15); }, { ms: 5000 });
    await combat("clip_cherub", t => { t.spawnAt("Null Cherub", 0, -18); setTimeout(() => t.forceMegaBlast(), 1200); }, { ms: 5000 });
    await combat("clip_ghost", t => { t.spawnAt("Cloned Ghost", -4, -14); t.spawnAt("Cloned Ghost", 5, -17); }, { ms: 4500, fire: 2000 });

    // ── blackout ────────────────────────────────────────────────────────────
    if (wanted("clip_blackout_cut") && DO_CLIPS) {
      await clearField();
      await T(a => window.__rbTest.tpTo(a.x, a.z, 0, 0), ARENA);
      await clean(true);
      await T(() => window.__rbTest.startBlackoutCutsceneLit());
      await record("clip_blackout_cut", 17000);
      await clean(false);
      await T(() => window.__rbTest.skipCutscene());
      await sleep(1500);
    }
    const flame = async (name, isClip) => {
      if (!wanted(name) || (isClip ? !DO_CLIPS : !DO_STILLS)) return;
      await clearField();
      await T(a => {
        window.__rbTest.setWaveLighting(10);
        window.__rbTest.tpTo(a.x, a.z, 0, -0.02);
        window.__rbTest.spawnAt("Zombie", -4, -12); window.__rbTest.spawnAt("Zombie", 3, -11);
        window.__rbTest.spawnAt("Zombie", 0, -15); window.__rbTest.spawnAt("Siege Drone", 6, -22);
      }, ARENA);
      await sleep(1800);
      await T(() => window.__rbTest.aimAtNearest());
      if (isClip) {
        await clean(true);
        await record(name, 6000, async () => {
          await sleep(500); await page.mouse.down();
          T(a => window.__mediaPan(a.x, a.z, -0.35, 0.3, -0.06, -0.02, 5000), ARENA);
          await sleep(5200); await page.mouse.up();
        });
        await clean(false);
      } else {
        await page.mouse.down(); await sleep(1400);
        await still(name);
        await T(() => window.__rbTest.tpTo(0, 112, 0, -0.16)); await sleep(500);
        await still("blackout_firesky");
        await page.mouse.up();
      }
      await T(() => window.__rbTest.setWaveLighting(1));
      await sleep(1200);
    };
    await flame("blackout_flamethrower", false);
    await flame("clip_flame", true);
  } finally {
    await browser.close();
    srv.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
