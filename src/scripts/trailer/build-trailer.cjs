// Edits the 30-second teaser from the clips capture-readme-media.cjs recorded.
//   FFMPEG=path/to/ffmpeg node src/scripts/trailer/build-trailer.cjs <clipsDir> <cardsDir> <out.mp4>
// Every picture is real game footage (CDP screencast frames, re-timed to 30 fps
// from their capture timestamps). Every sound is the game's own: its score
// (assets/audio/music) and its sound bank (assets/audio/bank).
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, "../../..");
const [clipsDir, cardsDir, outFile] = process.argv.slice(2).map(p => path.resolve(p));
const FF = process.env.FFMPEG || "ffmpeg";
const work = path.join(path.dirname(outFile), "trailer-work");
fs.mkdirSync(work, { recursive: true });
const ff = args => execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const FPS = 30;

// [clip, in, out]  (clip seconds)  — or ["black", dur]
const SHOTS = [
  ["intro", 0.2, 2.3],             // 0  the site draws itself in as a wireframe
  ["vista_high", 0.5, 3.4],        // 1  dusk over the yard, quiet
  ["vista_city", 1.0, 3.0],        // 2  the street district
  ["intro", 10.0, 12.5],           // 3  something comes down on the crossing
  ["intro", 15.0, 16.5],           // 4  a column from the sky
  ["intro", 16.8, 18.3],           // 5  you arrive
  ["clip_wardens", 1.0, 3.0],      // 6  DROP: the fight
  ["clip_cherub", 2.5, 4.0],       // 7
  ["clip_seraph", 2.5, 4.0],       // 8
  ["clip_flame", 0.0, 2.3],        // 9  the lights are out
  ["clip_flame", 2.3, 5.5],        // 10 the incinerator lights
  ["clip_rifle", 0.8, 3.8],        // 11
  ["black", 4.0],                  // 12 logo + call to action
]

// Cut a clip window into a constant-30 fps segment using real frame timing.
const segs = [];
let t = 0;
const cuts = [];
SHOTS.forEach((s, i) => {
  const seg = path.join(work, `seg${String(i).padStart(2, "0")}.mp4`);
  let dur;
  if (s[0] === "black") {
    dur = s[1];
    ff(["-f", "lavfi", "-i", `color=c=black:s=1920x1080:r=${FPS}:d=${dur}`, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "16", seg]);
  } else {
    const [clip, a, b] = s;
    dur = b - a;
    const dir = path.join(clipsDir, clip);
    const frames = JSON.parse(fs.readFileSync(path.join(dir, "frames.json"), "utf8"));
    const t0 = frames[0].t;
    const pick = frames.filter(f => f.t - t0 >= a - 0.1 && f.t - t0 <= b + 0.1);
    let list = "ffconcat version 1.0\n";
    pick.forEach((f, k) => {
      const next = pick[k + 1];
      list += `file '${path.join(dir, f.file).replace(/\\/g, "/")}'\nduration ${next ? Math.max(0.001, next.t - f.t).toFixed(4) : 0.05}\n`;
    });
    list += `file '${path.join(dir, pick[pick.length - 1].file).replace(/\\/g, "/")}'\n`;
    const lf = path.join(work, `seg${i}.txt`);
    fs.writeFileSync(lf, list);
    ff(["-f", "concat", "-safe", "0", "-i", lf, "-vf", `fps=${FPS},scale=1920:1080,trim=duration=${dur},setpts=PTS-STARTPTS`,
      "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "16", seg]);
  }
  segs.push(seg);
  cuts.push(t);
  t += dur;
});
const TOTAL = t;
console.log("picture length", TOTAL.toFixed(2), "s; cuts at", cuts.map(c => c.toFixed(2)).join(" "));
const cat = path.join(work, "cat.txt");
fs.writeFileSync(cat, segs.map(s => `file '${s.replace(/\\/g, "/")}'`).join("\n"));
const picture = path.join(work, "picture.mp4");
ff(["-f", "concat", "-safe", "0", "-i", cat, "-c", "copy", picture]);

// ── cards + finishing (letterbox, grade, fades) ────────────────────────────
const at = i => cuts[i];
const CARDS = [
  ["c1", at(1) + 0.3, at(3) - 0.2],
  ["c2", at(3) + 0.3, at(5) - 0.1],
  ["c3", at(9) + 0.15, at(10) - 0.05],
  ["c4", at(12) + 0.2, at(12) + 2.3],
  ["c5", at(12) + 2.4, TOTAL - 0.05],
];
const inputs = ["-i", picture];
CARDS.forEach(c => inputs.push("-loop", "1", "-t", String(TOTAL), "-i", path.join(cardsDir, `card_${c[0]}.png`)));
let fc = `[0:v]eq=contrast=1.04:saturation=1.04,` +
  `drawbox=x=0:y=0:w=iw:h=132:color=black:t=fill,drawbox=x=0:y=ih-132:w=iw:h=132:color=black:t=fill,` +
  `fade=t=in:st=0:d=0.6,fade=t=out:st=${(TOTAL - 0.6).toFixed(2)}:d=0.6[v0];`;
CARDS.forEach((c, k) => {
  const [, a, b] = c, fd = 0.35;
  fc += `[${k + 1}:v]format=rgba,fade=t=in:st=${a.toFixed(2)}:d=${fd}:alpha=1,fade=t=out:st=${(b - fd).toFixed(2)}:d=${fd}:alpha=1[c${k}];`;
  fc += `[v${k}][c${k}]overlay=0:0:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'[v${k + 1}];`;
});
fc = fc.replace(/;$/, "");

// ── sound: the game's own score and sound bank, no synthesis ───────────────
// The score's rules hold here too: no risers or braams, music and effects take turns.
const music = n => path.join(ROOT, "assets/audio/music", n + ".ogg");
const bank = n => path.join(ROOT, "assets/audio/bank", n + ".ogg");
const DROP = at(6), DARK = at(9), FIRE = at(10), LOGO = at(12);
// [file, startInTrailer, offsetInFile, length, gain, fadeIn, fadeOut]
const beds = [
  [music("cue_intro"), 0, 0, DROP, 1.0, 0.4, 0.6],
  [music("w1_song"), DROP - 0.05, 8, DARK - DROP + 0.1, 0.9, 0.05, 0.3],
  [music("w1_drive"), DROP - 0.05, 8, DARK - DROP + 0.1, 0.8, 0.05, 0.3],
  [music("w1_peak"), DROP - 0.05, 8, DARK - DROP + 0.1, 0.8, 0.05, 0.3],
  [music("dark_drive"), FIRE - 0.1, 15.6, LOGO - FIRE + 0.3, 0.9, 0.15, 0.4],
  [music("sting_grid"), LOGO + 0.1, 0, TOTAL - LOGO - 0.1, 1.0, 0.02, 1.0],
];
const hits = [ // [file, time, gain]
  ["cine_boom", DROP, 1.0], ["gun_rifle_1", DROP + 0.4, 0.5], ["gun_rifle_2", DROP + 0.52, 0.45], ["gun_rifle_3", DROP + 0.64, 0.45],
  ["pw_judgmentLance", DROP + 1.0, 0.7], ["pw_empBlast", at(7) + 0.5, 0.7], ["pw_blinkStrike", at(8) + 0.3, 0.7],
  ["power_down", DARK - 0.1, 1.0], ["flame_ignite_1", FIRE + 0.25, 0.9],
  ["explosion_1", at(11) + 0.4, 0.6], ["cine_boom", LOGO + 0.15, 0.9],
];
const ain = [];
beds.forEach(m => ain.push("-ss", String(m[2]), "-t", m[3].toFixed(2), "-i", m[0]));
hits.forEach(h => ain.push("-i", bank(h[0])));
ain.push("-stream_loop", "-1", "-i", bank("flame_roar"));
const base = 1 + CARDS.length;
const D = TOTAL.toFixed(2);
let af = "";
const mix = [];
beds.forEach((m, k) => {
  const [, st, , len, g, fi, fo] = m, ms = Math.round(st * 1000);
  af += `[${base + k}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${g},afade=t=in:d=${fi},afade=t=out:st=${(len - fo).toFixed(2)}:d=${fo},adelay=${ms}|${ms}[m${k}];`;
  mix.push(`[m${k}]`);
});
hits.forEach((h, k) => {
  const ms = Math.round(h[1] * 1000);
  af += `[${base + beds.length + k}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${h[2]},adelay=${ms}|${ms}[h${k}];`;
  mix.push(`[h${k}]`);
});
const fa = FIRE + 0.5, fb = LOGO;
af += `[${base + beds.length + hits.length}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${D},volume='if(between(t,${fa.toFixed(2)},${fb.toFixed(2)}),0.5*min(1,(t-${fa.toFixed(2)})*3)*min(1,(${fb.toFixed(2)}-t)*3),0)':eval=frame[fire];`;
mix.push("[fire]");
af += `${mix.join("")}amix=inputs=${mix.length}:normalize=0,atrim=0:${D},afade=t=out:st=${(TOTAL - 1.2).toFixed(2)}:d=1.2,` +
  `alimiter=limit=0.89,loudnorm=I=-15:TP=-1.5:LRA=11[aout]`;

ff([...inputs, ...ain, "-filter_complex", `${fc};${af}`, "-map", `[v${CARDS.length}]`, "-map", "[aout]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
  "-c:a", "aac", "-b:a", "192k", "-t", D, outFile]);
console.log("wrote", outFile, (fs.statSync(outFile).size / 1e6).toFixed(1), "MB");
