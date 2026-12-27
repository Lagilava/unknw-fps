// Records the game's own cutscenes for modules/recorded_films.ts, frame by frame, so any machine gives the same film.
//   node src/scripts/record-films.cjs [names, or all] [--height 2160] [--out assets/films]
// Needs ffmpeg (with libsvtav1 for the 4K copy) and a real graphics chip: about 200 frames a minute at 4K on one, 8 without.
// CHROMIUM picks the browser (default: installed Chrome on Windows), FFMPEG the encoder.
// Record again after a change to a cutscene, the map, the weather of its wave or a character in it.
const { chromium } = require("playwright"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn, spawnSync } = require("node:child_process"), { buildSync } = require("esbuild");

const root = path.join(__dirname, "../.."), args = process.argv.slice(2), option = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args.splice(i, 2)[1]; };
const height = Number(option("--height", 2160)), out = path.resolve(root, option("--out", "assets/films")), limit = Number(option("--seconds", 0));
const FPS = 30, PORT = 8017, ffmpeg = process.env.FFMPEG || "ffmpeg", windows = process.platform === "win32";

const built = buildSync({ entryPoints: [path.join(__dirname, "../modules/recorded_films.ts")], bundle: true, write: false, format: "cjs", platform: "node" });
const mod = { exports: {} }; new Function("module", "exports", built.outputFiles[0].text)(mod, mod.exports);
const SECONDS = mod.exports.FILM_SECONDS, names = args[0] && args[0] !== "all" ? args[0].split(",") : Object.keys(SECONDS);
const scene = (name) => ({ wave: name === "cue_intro" ? 1 : Number(name.match(/\d+/)?.[0] ?? 10), kept: name.endsWith("_kept") });

const COLOUR = ["-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv"];
// 4K in AV1, which every chip that plays 4K well can play; the others in H.264, which everything plays. The 4K copy has 10 bits
// a colour and the dark films more data, or their skies break into squares.
const copies = (name) => ({
  2160: ["-c:v", "libsvtav1", "-preset", "5", "-crf", name === "cue_intro" ? "44" : "34", "-g", "150", "-pix_fmt", "yuv420p10le"],
  1080: ["-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "6M", "-bufsize", "10M", "-g", "60"],
  720: ["-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", "4M", "-bufsize", "7M", "-g", "60"],
});
const run = (list) => { const done = spawnSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", ...list], { stdio: "inherit" }); if (done.status) throw new Error("ffmpeg failed"); };

async function record(browser, name) {
  const page = await browser.newPage({ viewport: { width: height * 16 / 9, height } });
  page.on("pageerror", error => console.error(name, error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 12 });
    localStorage.setItem("rb-graphics-v1", JSON.stringify({ choice: "high", auto: "high" }));
    localStorage.setItem("room-breach-settings-v2", JSON.stringify({ filmLook: true })); // always Cinematic Mode: NATURAL_FILM starts from it
  });
  await page.goto(`http://127.0.0.1:${PORT}/src/first_person_shooter_room_game%20(1).html?test=1&record`, { timeout: 0 }); // the first cold load can pass 30 s; the wait below bounds it
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 600000 });
  const { wave, kept } = scene(name);
  await page.evaluate(async ([wave, kept]) => {
    await window.__rbTest.filmFromStart(wave, kept);
    const from = performance.now(); let film = 0; // what flickers by the wall clock follows the film instead
    performance.now = () => from + film * 1000;
    window.__nextFrame = async seconds => {
      film += seconds;
      const { canvas } = window.__rbTest.filmDraw(seconds);
      if (!canvas) return "";
      const blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", .97));
      return await new Promise(done => { const read = new FileReader(); read.onload = () => done(read.result.split(",")[1]); read.readAsDataURL(blob); });
    };
  }, [wave, kept]);

  const master = path.join(os.tmpdir(), `${name}-master.mkv`), frames = Math.ceil((limit || SECONDS[name]) * FPS) + 3; // a few spare, or the last cut shows an empty frame
  const encoder = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
    "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709", ...COLOUR, "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", master], { stdio: ["pipe", "inherit", "inherit"] });
  const encoded = new Promise((done, fail) => encoder.on("close", code => code ? fail(new Error("ffmpeg failed")) : done()));
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    const jpeg = Buffer.from(await page.evaluate(s => window.__nextFrame(s), 1 / FPS), "base64");
    if (!jpeg.length) { console.log(name, `ended after ${i} frames`); break; }
    for (let copy = i ? 1 : 2; copy--;) if (!encoder.stdin.write(jpeg)) await new Promise(go => encoder.stdin.once("drain", go)); // the first twice: frame n is the scene at n / 30 s
    if (i % 60 === 59) console.log(name, `${i + 1} of ${frames}, ${((Date.now() - started) / (i + 1) / 1000).toFixed(2)} s a frame`);
  }
  encoder.stdin.end(); await encoded; await page.close();
  for (const [size, codec] of Object.entries(copies(name))) {
    if (Number(size) > height) continue;
    const file = path.join(out, `${name}-${size}.mp4`);
    run(["-i", master, "-an", "-vf", `scale=-2:${size}:flags=lanczos`, ...COLOUR, ...codec, "-movflags", "+faststart", file]);
    console.log(file, `${(fs.statSync(file).size / 1048576).toFixed(1)} MB`);
  }
  if (height < 720) console.log(`too small for a copy, look at ${master}`); else fs.unlinkSync(master);
}

(async () => {
  const unknown = names.filter(name => !(name in SECONDS)); if (unknown.length) throw new Error(`No such film: ${unknown}. There are ${Object.keys(SECONDS)}`);
  fs.mkdirSync(out, { recursive: true });
  const server = spawn(process.execPath, ["src/tests/static-server.cjs"], { cwd: root, env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" }, stdio: "ignore" });
  await new Promise(go => setTimeout(go, 1500));
  const browser = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : windows ? { channel: "chrome" } : {}),
    args: ["--ignore-gpu-blocklist", "--force_high_performance_gpu", ...(windows ? ["--use-angle=d3d11"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])] });
  try {
    for (const name of names) await record(browser, name);
  } finally { await browser.close(); server.kill(); }
})().catch(error => { console.error(error); process.exit(1); });
