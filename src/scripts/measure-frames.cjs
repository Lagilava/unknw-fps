// Plays a fixed two-minute route through the real game in a real window and says how even the frames were, and what
// was running when one came late. The numbers only mean something on a machine with a graphics chip.
//   node src/scripts/measure-frames.cjs [--level high] [--gpu low] [--cpu 6] [--phone] [--size 2560x1440] [--only street,crowd]
//                                       [--profile] [--free] [--out frames.json]
// --gpu low = the built-in chip of a laptop with two. --cpu 6 = a processor six times slower. --phone = touch build and
// screen of a phone. --profile names the functions behind late frames (costs a little itself). --free = no waiting for
// the screen, which shows how much time is to spare. --hollow = nothing is drawn and every frame counts as 1/60 s, so the
// processor's part can be compared on a machine without a graphics chip. --trace = also what the browser itself did in
// long stops (cleaning up memory, decoding sound, the graphics driver). CHROMIUM picks the browser (default: installed Chrome on Windows).
const { chromium } = require("playwright"), fs = require("node:fs"), path = require("node:path"), { spawn } = require("node:child_process");
const args = process.argv.slice(2), has = n => args.includes(n), option = (n, or) => { const i = args.indexOf(n); return i < 0 ? or : args[i + 1]; };
const root = path.join(__dirname, "../.."), windows = process.platform === "win32", PORT = Number(option("--port", 8019));
const phone = has("--phone"), level = option("--level", phone ? "lowest" : "high"), cpu = Number(option("--cpu", 1)), only = option("--only", "").split(",").filter(Boolean);
const [w, h] = option("--size", phone ? "892x412" : "1920x1080").split("x").map(Number), seconds = Number(option("--seconds", 12));

/** [name, wave, enemies to add, where to walk: x, z pairs, what to do] */
const SCENES = [
  ["yard", 1, 0, [[0, 14], [-10, 4], [10, 0], [0, 14]], ""],
  ["street", 1, 0, [[0, 135], [0, 160], [-12, 200], [0, 135]], ""],
  ["rain", 3, 0, [[0, 135], [0, 160], [-12, 200], [0, 135]], ""],
  ["fight", 6, 6, [[0, 14], [-6, 8], [6, 8], [0, 14]], "fire"],
  ["crowd", 19, 0, [[0, 14], [-6, 8], [6, 8], [0, 14]], "fire"],
  ["wavestart", 24, 0, [[0, 14], [-6, 8], [6, 8], [0, 14]], "next"],
];

function watch() { // in the page
  const log = window.__frames = { on: false, rows: [], gl: {} };
  let gl = {};
  const P = WebGL2RenderingContext.prototype;
  for (const name of ["linkProgram", "texImage2D", "texSubImage2D", "texStorage2D", "bufferData", "readPixels", "drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "generateMipmap", "renderbufferStorage"]) {
    const real = P[name]; const draws = name.startsWith("draw"); P[name] = function (...a) { gl[name] = (gl[name] || 0) + 1; if (draws && log.hollow) return; return real.apply(this, a); };
  }
  const real = window.requestAnimationFrame.bind(window);
  let last = 0, steady = 0;
  window.requestAnimationFrame = f => f.name !== "animate" ? real(f) : real(now => {
    if (log.hollow) now = steady = Math.max(steady, 0) ? steady + 1000 / 60 : now;
    gl = {}; const from = performance.now();
    window.__route?.(now); f(now);
    if (log.on) log.rows.push({ at: from, gap: now - last, js: performance.now() - from, gl });
    last = now;
  });
}

const at = (list, p) => list.length ? list[Math.min(list.length - 1, Math.floor(list.length * p))] : 0;
const r = v => +v.toFixed(1);

/** Everything over 25 ms that the browser's own threads did, outermost first, on the scene's clock. */
const traceFile = path.join(require("node:os").tmpdir(), `rb-trace-${process.pid}.json`);
function browserStops(name) { // read in pieces: the file is longer than one string may be
  const events = [], threads = {}, file = fs.readFileSync(traceFile);
  for (let at = 0, mark = Buffer.from('{"args":'), next; (at = file.indexOf(mark, at)) >= 0; at = next) {
    next = file.indexOf(mark, at + 1); if (next < 0) next = file.length;
    const text = file.toString("utf8", at, Math.min(next, at + 4000));
    if (!text.includes('"thread_name"') && !text.includes('"rb-from"') && !/"dur":\d{5,}/.test(text)) continue;
    try { events.push(JSON.parse(text.slice(0, text.lastIndexOf("}") + 1).replace(/\]\s*,\s*"metadata".*$/s, ""))); } catch { /* a nested one */ }
  }
  for (const e of events) if (e.name === "thread_name") threads[`${e.pid}:${e.tid}`] = e.args.name;
  const from = events.find(e => e.name === "rb-from")?.ts || 0;
  console.log(`   stops in ${name}: start ms | thread | what | ms | of that working | details`);
  for (const e of events.filter(e => e.ph === "X" && e.dur > 25000 && e.ts >= from && /RendererMain|GpuMain|VizCompositor|^Compositor$/.test(threads[`${e.pid}:${e.tid}`] || "")).sort((a, b) => b.dur - a.dur).slice(0, 60).sort((a, b) => a.ts - b.ts))
    console.log("   ", Math.round((e.ts - from) / 1000), "|", threads[`${e.pid}:${e.tid}`], "|", e.name, "|", r(e.dur / 1000), "|", r((e.tdur || 0) / 1000), "|", JSON.stringify(e.args).slice(0, 140));
  fs.unlinkSync(traceFile);
}

(async () => {
  const server = spawn(process.execPath, ["src/tests/static-server.cjs"], { cwd: root, env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" }, stdio: "ignore" });
  await new Promise(go => setTimeout(go, 1500));
  const flags = ["--ignore-gpu-blocklist", option("--gpu", "high") === "low" ? "--force_low_power_gpu" : "--force_high_performance_gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows", "--disable-features=UseEcoQoSForBackgroundProcess", "--autoplay-policy=no-user-gesture-required", `--window-size=${w + 16},${h + 90}`, "--window-position=0,0",
    ...(has("--free") ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []), ...(windows ? [] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])];
  const browser = await chromium.launch({ headless: !windows, args: flags, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : windows ? { channel: "chrome" } : {}) });
  try {
    const context = await browser.newContext(phone ? { viewport: { width: w, height: h }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
      userAgent: "Mozilla/5.0 (Linux; Android 14; SM-A266B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" } : { viewport: { width: w, height: h } });
    const page = await context.newPage(), cdp = await context.newCDPSession(page), errors = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (/Frame exception/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto("about:blank");
    const refresh = await page.evaluate(() => new Promise(done => { const t = []; const f = n => { t.push(n); t.length < 90 ? requestAnimationFrame(f) : done(t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b)[44]); }; requestAnimationFrame(f); }));
    await page.addInitScript(watch);
    await page.addInitScript(level => {
      localStorage.setItem("rb-graphics-v1", JSON.stringify({ choice: level, auto: level, phone: true }));
      localStorage.setItem("rb-prefs-v1", JSON.stringify({ ...JSON.parse(localStorage.getItem("rb-prefs-v1") || "{}"), skipIntro: true, storyToasts: false }));
      if (navigator.hardwareConcurrency < 8) Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 12 });
    }, level);
    const began = Date.now();
    await page.goto(`http://127.0.0.1:${PORT}/src/first_person_shooter_room_game%20(1).html?test=1`, { timeout: 0 });
    await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 900000 });
    const boot = (Date.now() - began) / 1000;
    await page.evaluate(() => document.getElementById("startBtn").click());
    await page.waitForFunction(() => window.__rbTest?.getState() === "playing" && !window.__rbTest.getCutsceneState?.()?.active, null, { timeout: 300000 });
    const machine = await page.evaluate(() => { const g = window.__rbTest.getRenderer().getContext(), e = g.getExtension("WEBGL_debug_renderer_info"); return { chip: g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER), canvas: [g.drawingBufferWidth, g.drawingBufferHeight], ratio: devicePixelRatio, cores: navigator.hardwareConcurrency }; });
    if (has("--hollow")) await page.evaluate(() => { window.__frames.hollow = true; });
    if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    console.log(JSON.stringify({ ...machine, level, cpu, phone, refresh: r(refresh), boot: r(boot) }));
    if (has("--profile")) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 400 }); }

    let offset = 0;
    const report = { machine, level, cpu, phone, refresh, boot, scenes: {} };
    for (const [name, wave, add, spots, act] of SCENES) {
      if (only.length && !only.includes(name)) continue;
      await page.evaluate(async ([wave, add, spots, act, seconds]) => {
        const T = window.__rbTest; window.__route = null;
        T.setUnlimitedHealth(true); T.setUnlimitedAmmo?.(true);
        if (wave !== T.getWave()) await T.jumpToWave(wave);
        for (const p of [spots[0]]) T.teleportTo(p[0], p[1], 0, 0);
        const kinds = ["Cloned Ghost", "Siege Drone", "Blink Seraph", "Null Cherub", "Zombie", "Zombie"];
        for (let i = 0; i < add; i++) T.spawnAt(kinds[i % 6], (i % 3 - 1) * 4, -8 - i);
        let from = 0; const legs = spots.length - 1;
        window.__route = now => { // the same walk and the same look round every time
          from ||= now; const t = Math.max(0, (now - from) / 1000 - 3), p = Math.min(.9999, t / seconds) * legs, i = Math.floor(p), f = p - i, a = spots[i], b = spots[i + 1];
          T.teleportTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, t * 6.283 / seconds * 1.5, Math.sin(t) * .12);
        };
      }, [wave, add, spots, act, seconds]);
      await page.waitForTimeout(3000);
      if (act === "fire" && !phone) { await page.mouse.move(w / 2, h / 2); await page.evaluate(() => { window.__trigger = setInterval(() => window.__rbTest.fireForTest?.(), 110); }); }
      // The same sums every time, in the game's own thread: how fast this processor is right now, in milliseconds (less is faster).
      const sums = await page.evaluate(() => {
        const size = 4096 * 16, a = new Float32Array(size).fill(.5), b = new Float32Array(size), times = [];
        for (let turn = 0; turn < 12; turn++) {
          const from = performance.now();
          for (let again = 0; again < 20; again++) for (let i = 0; i < size; i += 4) { const x = a[i], y = a[i + 1], z = a[i + 2]; b[i] = x * .9 + y * .1; b[i + 1] = y * .9 + z * .1; b[i + 2] = z * .9 + Math.sqrt(x); a[i] = b[(i * 7) % size]; }
          times.push(performance.now() - from);
        }
        return times.sort((x, y) => x - y)[6];
      });
      if (has("--profile")) await cdp.send("Profiler.start");
      const clock = await page.evaluate(() => { const from = performance.now(); let n = 0; (function markerForClock() { while (performance.now() - from < 30) n += Math.sqrt(n); })(); window.__frames.rows = []; window.__frames.on = true; return n < 0 ? 0 : from; });
      if (has("--trace")) { await browser.startTracing(page, { path: traceFile, categories: ["toplevel", "v8", "devtools.timeline", "blink.user_timing", "gpu", "gpu.angle", "webaudio", "disabled-by-default-v8.gc"] }); await page.evaluate(() => performance.mark("rb-from")); }
      if (act === "next") { await page.waitForTimeout(1500); await page.evaluate(() => { const one = setInterval(() => { if (!window.__rbTest.killNearest()) { clearInterval(one); window.__rbTest.completeWave(); } }, 250); }); } // one after another, as a player would
      await page.waitForTimeout(seconds * 1000 * (act === "next" ? 1.6 : 1));
      const rows = await page.evaluate(() => { window.__frames.on = false; clearInterval(window.__trigger); return window.__frames.rows; });
      if (has("--trace")) { await browser.stopTracing(); browserStops(name); }
      const profile = has("--profile") ? (await cdp.send("Profiler.stop")).profile : null;
      const stats = await page.evaluate(() => ({ ...window.__rbTest.getFrameStats(), ...window.__rbTest.getRuntimeCounts(), wave: window.__rbTest.getWave(), parts: window.__rbProfile?.(), shadows: window.__rbShadows?.stats?.mode }));
      rows.shift();
      const gaps = rows.map(x => x.gap).sort((a, b) => a - b), js = rows.map(x => x.js).sort((a, b) => a - b), aim = Math.max(refresh, 1000 / 60);
      const late = rows.filter(x => x.gap > aim * 1.5), draws = rows.map(x => (x.gl.drawElements || 0) + (x.gl.drawArrays || 0) + (x.gl.drawElementsInstanced || 0) + (x.gl.drawArraysInstanced || 0)).sort((a, b) => a - b);
      const scene = report.scenes[name] = { sums: r(sums), frames: rows.length, fps: r(rows.length / rows.reduce((t, x) => t + x.gap, 0) * 1000), gap: [.5, .95, .99].map(p => r(at(gaps, p))), worst: r(gaps.at(-1) || 0), latePercent: r(late.length / rows.length * 100), over50: rows.filter(x => x.gap > 50).length,
        js: [.5, .95, .99].map(p => r(at(js, p))), jsWorst: r(js.at(-1) || 0), gpu: stats.gpuMs && r(stats.gpuMs), scale: r(stats.renderScale * 100), draws: at(draws, .5), enemies: stats.enemies, wave: stats.wave, shadows: stats.shadows, parts: stats.parts };
      console.log(name.padEnd(10), JSON.stringify(scene));
      const worst = rows.map((x, i) => ({ ...x, before: rows[i - 1] })).sort((a, b) => Math.max(b.gap, b.js) - Math.max(a.gap, a.js)).slice(0, 10);
      if (profile) {
        const by = new Map(profile.nodes.map(n => [n.id, n])), parent = new Map(); for (const n of profile.nodes) for (const k of n.children || []) parent.set(k, n.id);
        const key = n => `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop().slice(0, 30)}:${n.callFrame.lineNumber + 1}`;
        let t = profile.startTime / 1000, first = null; const marked = id => { for (; id; id = parent.get(id)) if (by.get(id).callFrame.functionName === "markerForClock") return true; return false; };
        const samples = profile.samples.map((id, i) => { t += profile.timeDeltas[i] / 1000; if (first === null && marked(id)) first = t; return [t, id, profile.timeDeltas[i] / 1000]; });
        if (first !== null) offset = clock - first;
        const shift = offset, sum = (from, to) => {
          const self = new Map(), all = new Map();
          for (const [t, id, d] of samples) { if (t + shift < from || t + shift > to) continue; const seen = new Set(); let n = id; const k0 = key(by.get(id)); self.set(k0, (self.get(k0) || 0) + d); while (n) { const k = key(by.get(n)); if (!seen.has(k)) { seen.add(k); all.set(k, (all.get(k) || 0) + d); } n = parent.get(n); } }
          return [self, all];
        };
        const top = (m, n, by = 1) => [...m].filter(([k]) => !/^\((root|program|idle)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / by).toFixed(2)} ${k}`);
        const [self, all] = sum(rows[0].at, rows.at(-1).at + rows.at(-1).js);
        scene.self = top(self, 30, rows.length); scene.all = top(all, 200, rows.length);
        for (const x of worst) { const from = x.before ? x.before.at : x.at - x.gap, [s, a] = sum(from, x.at + x.js); x.self = top(s, 6); x.all = top(a, 22); }
      }
      scene.worstFrames = worst.map(({ before, ...x }) => ({ ...x, at: r(x.at - rows[0].at), gap: r(x.gap), js: r(x.js), jsBefore: before && r(before.js), glBefore: before?.gl }));
      for (const x of scene.worstFrames.slice(0, 4)) console.log("   late", x.at, "gap", x.gap, "js", x.js, "before", x.jsBefore, JSON.stringify(x.gl), (x.self || []).slice(0, 4).join(" | "));
    }
    report.errors = [...new Set(errors)];
    if (errors.length) console.log("ERRORS", report.errors.slice(0, 5));
    fs.writeFileSync(option("--out", "frames.json"), JSON.stringify(report, null, 1));
  } finally { await browser.close(); server.kill(); }
})().catch(error => { console.error(error); process.exit(1); });
