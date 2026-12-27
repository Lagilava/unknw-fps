// Cuts the 30-second trailer from the clips capture-trailer.cjs recorded (steady 30 fps, no HUD).
//   FFMPEG=path/to/ffmpeg node src/scripts/trailer/build-trailer.cjs <clipsDir> <cardsDir> <out.mp4>
// The edit is cut to the blackout record (123 to the minute, a bar is 1.95 s): two bars of the arrival,
// then the drums come in with the fight and every cut lands on a bar or a half bar. Every sound is the
// game's own (assets/audio/music, assets/audio/bank). The only text is the name and where to play it.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.resolve(__dirname, "../../..");
const [clipsDir, cardsDir, outFile] = process.argv.slice(2).map(p => path.resolve(p));
const FF = process.env.FFMPEG || "ffmpeg";
const work = path.join(path.dirname(outFile), "trailer-work");
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
const ff = args => execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const FPS = 30, BAR = 1.95, HALF = BAR / 2;

// [clip, start second in the clip, length]  or  ["black", length]
const SHOTS = [
  ["t_intro", 0.6, BAR],          // the site draws itself in
  ["t_intro", 10.2, BAR],         // something comes down on the crossing
  ["t_wardens", 0.9, BAR],        // DROP: the drums come in with the guns
  ["t_zombies", 0.2, HALF],
  ["t_seraph", 0.8, HALF],
  ["t_cherub", 0.6, BAR],
  ["t_slow", 2.9, HALF],
  ["t_roll", 1.2, HALF],
  ["t_wardens", 2.9, HALF],
  ["t_zombies", 2.2, HALF],
  ["t_slow", 0.2, BAR],           // slow time
  ["black", HALF],                // the power goes
  ["t_flame1", 0.4, BAR + HALF],  // the incinerator
  ["t_flame2", 1.0, BAR],
  ["t_flame1", 3.6, HALF],
  ["t_seraph", 2.4, HALF],
  ["t_zombies", 3.0, HALF],
  ["t_flame2", 3.4, BAR],
  ["black", 30 - 13.5 * BAR],     // name, where to play
];

const segs = [], cuts = [];
let t = 0;
SHOTS.forEach((s, i) => {
  const seg = path.join(work, `seg${String(i).padStart(2, "0")}.mp4`);
  const dur = s[0] === "black" ? s[1] : s[2];
  if (s[0] === "black") {
    ff(["-f", "lavfi", "-i", `color=c=black:s=1920x1080:r=${FPS}:d=${dur.toFixed(3)}`, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "14", seg]);
  } else {
    const first = Math.round(s[1] * FPS);
    ff(["-framerate", String(FPS), "-start_number", String(first), "-i", path.join(clipsDir, s[0], "f%05d.jpg"),
      "-vf", `trim=duration=${dur.toFixed(3)},setpts=PTS-STARTPTS`, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "14", seg]);
  }
  segs.push(seg); cuts.push(t); t += dur;
});
const TOTAL = t;
console.log("length", TOTAL.toFixed(2), "s; cuts at", cuts.map(c => c.toFixed(2)).join(" "));
const cat = path.join(work, "cat.txt");
fs.writeFileSync(cat, segs.map(s => `file '${s.replace(/\\/g, "/")}'`).join("\n"));
const picture = path.join(work, "picture.mp4");
ff(["-f", "concat", "-safe", "0", "-i", cat, "-c", "copy", picture]);

const at = i => cuts[i];
const DROP = at(2), DARK = at(11), FIRE = at(12), END = at(SHOTS.length - 1);
const CARDS = [["c5", END + 0.15, TOTAL + 1]];
const inputs = ["-i", picture];
CARDS.forEach(c => inputs.push("-loop", "1", "-t", String(TOTAL), "-i", path.join(cardsDir, `card_${c[0]}.png`)));
let fc = `[0:v]drawbox=x=0:y=0:w=iw:h=104:color=black:t=fill,drawbox=x=0:y=ih-104:w=iw:h=104:color=black:t=fill,fade=t=in:st=0:d=0.4[v0];`;
CARDS.forEach((c, k) => {
  const [, a, b] = c, fd = 0.25;
  fc += `[${k + 1}:v]format=rgba,fade=t=in:st=${a.toFixed(2)}:d=${fd}:alpha=1,fade=t=out:st=${(b - fd - 0.3).toFixed(2)}:d=${fd}:alpha=1[c${k}];`;
  fc += `[v${k}][c${k}]overlay=0:0:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'[v${k + 1}];`;
});
fc = fc.replace(/;$/, "");

// Sound. Two bars of the loop alone, then the record with its drums. The power cut stops everything for half
// a bar; the music comes back with the fire. Music and effects take turns: the few hits sit on the cuts.
const music = n => path.join(ROOT, "assets/audio/music", n + ".ogg");
const bank = n => path.join(ROOT, "assets/audio/bank", n + ".ogg");
const SONG = 62.4; // w10_song: the drop section (bar 32), where the whole tune plays
// [file, startInTrailer, offsetInFile, length, gain, fadeIn, fadeOut]
const beds = [ // the loop is 16 bars; the drums and the tune are kept on the same bar of it
  [music("dark_base"), 0, 0, DARK + 0.02, 0.9, 0.3, 0.02],
  [music("dark_drive"), DROP, SONG + 2 * BAR, DARK - DROP + 0.02, 1.0, 0, 0.02],
  [music("w10_song"), DROP, SONG + 2 * BAR, DARK - DROP + 0.02, 0.85, 0, 0.02],
  [music("dark_base"), FIRE, 8 * BAR, END - FIRE + 0.05, 0.9, 0, 0.05],
  [music("dark_drive"), FIRE, 40 * BAR, END - FIRE + 0.05, 1.0, 0, 0.05],
  [music("w10_song"), FIRE, 40 * BAR, END - FIRE + 0.05, 0.85, 0, 0.05],
  [music("sting_grid"), END + 0.05, 0, TOTAL - END - 0.05, 1.0, 0, 1.2],
];
const hits = [ // [file, time, gain]
  ["cine_boom", DROP, 0.9], ["pw_empBlast", at(5) + 0.35, 0.55], ["pw_blinkStrike", at(4) + 0.1, 0.5],
  ["power_down", DARK, 1.0], ["flame_ignite_1", FIRE, 0.9], ["cine_boom", END + 0.02, 0.9],
];
const ain = [];
beds.forEach(m => ain.push("-ss", m[2].toFixed(3), "-t", m[3].toFixed(3), "-i", m[0]));
hits.forEach(h => ain.push("-i", bank(h[0])));
ain.push("-stream_loop", "-1", "-i", bank("flame_roar"));
const base = 1 + CARDS.length, D = TOTAL.toFixed(3);
let af = "";
const mix = [];
beds.forEach((m, k) => {
  const [, st, , len, g, fi, fo] = m, ms = Math.round(st * 1000);
  af += `[${base + k}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${g}` + (fi ? `,afade=t=in:d=${fi}` : "") +
    `,afade=t=out:st=${(len - fo).toFixed(3)}:d=${fo},adelay=${ms}|${ms}[m${k}];`;
  mix.push(`[m${k}]`);
});
hits.forEach((h, k) => {
  const ms = Math.round(h[1] * 1000);
  af += `[${base + beds.length + k}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${h[2]},adelay=${ms}|${ms}[h${k}];`;
  mix.push(`[h${k}]`);
});
const fa = FIRE + 0.2, fb = END;
af += `[${base + beds.length + hits.length}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${D},volume='if(between(t,${fa.toFixed(2)},${fb.toFixed(2)}),0.35*min(1,(t-${fa.toFixed(2)})*4)*min(1,(${fb.toFixed(2)}-t)*20),0)':eval=frame[fire];`;
mix.push("[fire]");
af += `${mix.join("")}amix=inputs=${mix.length}:normalize=0,atrim=0:${D},afade=t=out:st=${(TOTAL - 1.0).toFixed(2)}:d=1.0,` +
  `alimiter=limit=0.89,loudnorm=I=-14:TP=-1.5:LRA=9[aout]`;

ff([...inputs, ...ain, "-filter_complex", `${fc};${af}`, "-map", `[v${CARDS.length}]`, "-map", "[aout]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart",
  "-c:a", "aac", "-b:a", "192k", "-t", D, outFile]);
console.log("wrote", outFile, (fs.statSync(outFile).size / 1e6).toFixed(1), "MB");
