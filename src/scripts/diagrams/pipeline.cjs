// Frame to pixels.
const { C, head, ticket } = require("./style.cjs");
module.exports = () => {
  const W = 1290, H = 640, P0 = 280, STEP = 166, PW = 152;
  let s = head(W, H, "From frame to pixels", "Light stays unbounded until one tone map. Every pass sits where its maths holds, and none of them ever recompiles.");
  s += `  <text x="40" y="128" class="h">Light</text>\n`;
  s += ticket(40, 140, 210, 200, C.white, [["t", "One sky, one sun"], ["s", "an HDR sky lights the"], ["s", "scene and is the dome;"], ["s", "the sun sits on its sun", 30],
    ["t", "Weather per wave"], ["s", "sky, haze, sun, rain and"], ["s", "fog sweep in by uniforms"]]);
  const pass = [
    [C.orange, "Render", ["the scene, into a", "half-float target"]],
    [C.orange, "ArenaPost", ["reads depth for", "contact shade, wet", "ground and shafts"]],
    [C.orange, "Bloom", ["fire and energy", "add up in linear", "light"]],
    [C.blue, "Grade", ["ACES tone map,", "then the standard", "or cinematic look"]],
    [C.blue, "FXAA", ["on tone-mapped", "luma, so it runs", "last"]],
    [C.blue, "FSR 1", ["sharp upscale", "when the chip", "falls behind"]],
  ];
  s += `  <text x="${P0}" y="128" class="h">Linear light</text><text x="${P0 + 3 * STEP}" y="128" class="h">Display</text>\n`;
  pass.forEach(([col, name, lines], i) => {
    const x = P0 + i * STEP;
    s += ticket(x, 140, PW, 200, col, [["t", name, 26], ...lines.map(l => ["s", l])]);
    if (i) s += `  <path d="M${x - 13} 240 H${x - 2}" class="line" marker-end="url(#ar)"/>\n`;
  });
  s += `  <path d="M252 240 H276" class="line" marker-end="url(#ar)"/>\n`;
  const mid = P0 + 2 * STEP + PW, d0 = P0 + 3 * STEP, end = P0 + 5 * STEP + PW;
  s += `  <rect x="${P0}" y="356" width="${mid - P0}" height="8" fill="${C.orange}"/><rect x="${d0}" y="356" width="${end - d0}" height="8" fill="${C.blue}"/>\n`;
  s += `  <text x="${P0}" y="386" class="s on">radiance, unbounded</text><text x="${end}" y="386" class="s on" text-anchor="end">code values 0 to 1</text>\n`;
  s += `  <text x="40" y="436" class="h">Rules that keep it fast</text>\n`;
  [[C.yellow, "A fixed number of lights", ["three.js writes the light count into every", "shader. Change it and every program", "relinks, about 400 ms each. Lights dim to", "zero; they are never hidden."]],
   [C.yellow, "Two draw calls of particles", ["Particle data lives in the GPU buffers", "themselves. Dead ones are parked out", "of sight, so the draw range and the", "program never change."]],
   [C.yellow, "The backend by device", ["Desktop draws about 424 calls on WebGL.", "r166's WebGPU issued about 43 800 for", "the same scene, so only phones use it,", "and they fall back if it is slow."]]]
    .forEach(([col, name, lines], i) => { s += ticket(40 + i * 410, 448, 390, 150, col, [["t", name, 26], ...lines.map(l => ["s", l])]); });
  return s + "</svg>\n";
};
