// Original vector illustrations for the archive and menu, drawn in code so they cost
// no downloads. Motion is CSS only (classes la-spin, la-pulse, la-rise, la-flow),
// which the reduced-motion preference switches off.

// Printed like the tickets: four inks on pale card. C green, A orange, R red, V blue, W black.
const C = "#1b6152", A = "#c2511c", R = "#b3202c", V = "#2c4f9e", W = "#132621", PAPER = "#e8ede1";
/** The drawings were made for a dark screen; their dark solids print as bare card. */
const print = (svg: string) => svg.replace(/(fill|stroke)="#(?:0|1|2|3)[0-9a-f]{5}"/g, all => [C, V, W].some(ink => all.includes(ink)) ? all : all.replace(/#.{6}/, PAPER));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const f = (n: number) => +n.toFixed(1);

const line = (x1: number, y1: number, x2: number, y2: number, stroke = C, width = 1, opacity = 1, extra = "") =>
  `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" ${extra}/>`;
const circle = (cx: number, cy: number, r: number, stroke = C, width = 1, fill = "none", opacity = 1, extra = "") =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" stroke="${stroke}" stroke-width="${width}" fill="${fill}" opacity="${opacity}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, stroke = C, fill = "none", width = 1, opacity = 1, extra = "") =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" stroke="${stroke}" stroke-width="${width}" fill="${fill}" opacity="${opacity}" ${extra}/>`;
const path = (d: string, stroke = C, width = 1, fill = "none", opacity = 1, extra = "") =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${width}" fill="${fill}" opacity="${opacity}" ${extra}/>`;

/** A standing figure, feet at (x, y), `h` tall. */
function figure(x: number, y: number, h: number, stroke = C, fill = "#06121f", opacity = 1) {
  const s = h / 100;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * 100) / 100})" opacity="${opacity}">`
    + circle(0, -90, 9, stroke, 1.6, fill)
    + path("M-6-80 L-15-74 L-19-44 L-13-43 L-9-64 L-9-42 L-13 0 L-5 0 L0-34 L5 0 L13 0 L9-42 L9-64 L13-43 L19-44 L15-74 L6-80 Z", stroke, 1.6, fill)
    + `</g>`;
}

function floorGrid(horizon: number, width = 800, height = 300, stroke = C) {
  const vx = width / 2;
  const across = range(9).map(i => { const t = (i + 1) / 9; return line(0, horizon + (height - horizon) * t * t, width, horizon + (height - horizon) * t * t, stroke, 1, 0.12 + t * 0.3); }).join("");
  const deep = range(21).map(i => { const x = (i - 10) * 26; return line(vx + x, horizon, vx + x * 7, height, stroke, 1, 0.22); }).join("");
  return across + deep + line(0, horizon, width, horizon, stroke, 1.5, 0.7);
}

const stars = (n: number, width: number, height: number, stroke = W) =>
  range(n).map(i => circle((i * 193.7) % width, (i * 71.3) % height, i % 7 === 0 ? 1.4 : 0.7, "none", 0, stroke, 0.18 + (i % 5) * 0.09)).join("");

function halo(cx: number, cy: number, r: number, stroke = A, spokes = 12) {
  return `<g class="la-spin" style="transform-origin:${cx}px ${cy}px">`
    + circle(cx, cy, r, stroke, 2)
    + circle(cx, cy, r + 8, stroke, 1, "none", 0.45, `stroke-dasharray="4 9"`)
    + range(spokes).map(i => { const a = i / spokes * Math.PI * 2; return line(cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12), cx + Math.cos(a) * (r + 24), cy + Math.sin(a) * (r + 24), stroke, 1.5, 0.7); }).join("")
    + `</g>`;
}

function clockFace(cx: number, cy: number, r: number, stroke = C, hour = -60, minute = 66) {
  const hand = (deg: number, len: number, width: number) => { const a = (deg - 90) * Math.PI / 180; return line(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len, stroke, width); };
  return circle(cx, cy, r, stroke, 1.5, "#040d17")
    + range(12).map(i => { const a = i / 12 * Math.PI * 2; return line(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94, stroke, 1, 0.6); }).join("")
    + hand(hour, r * 0.5, 2.2) + hand(minute, r * 0.74, 1.4) + circle(cx, cy, 2, stroke, 1, stroke);
}

const PLATES: Record<string, () => string> = {
  draw: () => {
    const drum = range(14).map(i => line(400 + (i - 7) * 13, 46, 400 + (i - 7) * 9, 148, C, 1, 0.35)).join("");
    const crowd = range(46).map(i => figure(12 + i * 17.4, 296 - (i % 3) * 7, 42 + (i * 7) % 16, "#6f9489", "#030a12", 0.9)).join("");
    return path("M70 0 L400 150 L250 0 Z", "none", 0, A, 0.08) + path("M730 0 L400 150 L550 0 Z", "none", 0, A, 0.08)
      + `<g class="la-spin" style="transform-origin:400px 97px">` + circle(400, 97, 62, C, 2) + circle(400, 97, 70, C, 1, "none", 0.4, `stroke-dasharray="3 8"`) + drum + `</g>`
      + rect(386, 82, 28, 38, A, "#1a0f04", 1.5) + line(392, 92, 408, 92, A, 1.5) + line(392, 99, 404, 99, A, 1.5)
      + rect(330, 182, 140, 14, C, "#07131f") + rect(300, 196, 200, 14, C, "#07131f")
      + figure(352, 182, 74, W) + crowd;
  },
  grid: () => {
    const frame = (x: number, w: number, h: number) => range(4).map(i => line(x + i * w / 3, 196, x + i * w / 3, 196 - h, C, 1.4, 0.8)).join("")
      + range(4).map(i => line(x, 196 - i * h / 3, x + w, 196 - i * h / 3, C, 1.4, 0.8)).join("");
    return stars(60, 800, 150) + frame(80, 150, 104) + frame(560, 170, 136)
      + line(318, 196, 318, 30, A, 2) + line(330, 196, 330, 30, A, 2) + range(11).map(i => line(318, 196 - i * 15, 330, 181 - i * 15, A, 1, 0.7)).join("")
      + line(280, 42, 500, 42, A, 2) + line(324, 16, 480, 42, A, 1, 0.6) + line(460, 42, 460, 120, A, 1, 0.8) + rect(448, 120, 24, 14, A)
      + floorGrid(196) + figure(400, 270, 88, W)
      + `<g class="la-pulse">` + [[190, 130], [610, 96], [520, 160]].map(([x, y]) => path(`M${x} ${y - 14} L${x + 18} ${y} L${x} ${y + 14} L${x - 18} ${y} Z`, R, 1.6, "#1c0509") + circle(x, y, 4, R, 1, R) + line(x - 34, y - 8, x - 18, y, R) + line(x + 34, y - 8, x + 18, y, R)).join("") + `</g>`;
  },
  relay: () => {
    const motes = range(34).map(i => rect(384 + Math.sin(i * 2.4) * (10 + i * 1.5), 232 - i * 7, 4, 4, "none", i % 4 ? C : A, 0, 1 - i / 40, `class="la-rise" style="animation-delay:-${f(i * 0.21)}s"`)).join("");
    return stars(40, 800, 180) + floorGrid(188)
      + range(4).map(i => `<ellipse cx="400" cy="244" rx="${40 + i * 30}" ry="${10 + i * 7}" fill="none" stroke="${C}" stroke-width="${i ? 1 : 2.4}" opacity="${1 - i * 0.22}" class="la-pulse" style="animation-delay:-${i * 0.5}s"/>`).join("")
      + path("M362 244 L378 0 L422 0 L438 244 Z", "none", 0, C, 0.09) + motes + figure(400, 250, 92, W);
  },
  returned: () => {
    const names = range(32).map(i => { const col = Math.floor(i / 11), row = i % 11; const x = 70 + col * 150, y = 42 + row * 21; return i === 31
      ? rect(x, y - 9, 116, 12, A, "none", 1, 1, `stroke-dasharray="4 3" class="la-pulse"`)
      : rect(x, y - 8, 56 + (i * 37) % 56, 7, "none", C, 0, 0.3 + (i % 3) * 0.12) + line(x - 14, y - 9, x - 6, y - 1, R, 1.4, 0.8) + line(x - 6, y - 9, x - 14, y - 1, R, 1.4, 0.8); }).join("");
    return rect(40, 18, 450, 262, C, "#040e18", 1, 0.9) + names
      + [[560, 290, 176, -5], [642, 292, 196, 4], [726, 290, 168, 8]].map(([x, y, h, tilt]) => `<g transform="rotate(${tilt} ${x} ${y})">${figure(x, y, h, "#5d93a8", "#04090f", 0.95)}${circle(x - 4, y - h * 0.905, 2.2, R, 1, R)}${circle(x + 4, y - h * 0.905, 2.2, R, 1, R)}</g>`).join("");
  },
  shadow: () => {
    const scan = range(26).map(i => line(470, 46 + i * 9.4, 650, 46 + i * 9.4, V, 1, 0.16)).join("");
    return floorGrid(214) + figure(250, 282, 212, C) + `<g class="la-pulse">` + figure(554, 282, 212, V, "#120a22", 0.85) + figure(562, 282, 212, V, "none", 0.3) + `</g>` + scan
      + line(400, 20, 400, 292, W, 1, 0.35, `stroke-dasharray="2 8"`)
      + rect(372, 108, 56, 68, A, "#140c03", 1.5) + figure(390, 164, 40, A, "none") + figure(410, 164, 26, A, "none") + rect(392, 104, 16, 8, "none", A, 0, 0.7);
  },
  clocks: () => range(9).map(i => clockFace(96 + i * 76, 96 + (i % 2) * 46, 32, i === 4 ? A : C, -20, i === 4 ? 66 : 0)).join("")
    + floorGrid(208, 800, 300, "#7da096")
    + `<text x="400" y="272" text-anchor="middle" fill="${W}" font-family="'UNKNW Clarendon', serif" font-size="44" letter-spacing="14">00:11:00</text>`
    + `<text x="400" y="292" text-anchor="middle" fill="${A}" font-family="'UNKNW Grotesque', sans-serif" font-size="11" letter-spacing="6">OUTSIDE  00:01:00</text>`,
  choir: () => {
    const angel = (x: number, y: number, s: number, c: string) => halo(x, y - 74 * s, 22 * s, c)
      + path(`M${x} ${y - 50 * s} L${x + 20 * s} ${y + 16 * s} L${x} ${y + 92 * s} L${x - 20 * s} ${y + 16 * s} Z`, c, 1.8, "#0a0f18")
      + range(5).map(i => { const k = i / 4; return path(`M${x - 16 * s} ${y - 30 * s + i * 13 * s} L${f(x - (112 - k * 46) * s)} ${f(y - (84 - i * 30) * s)}`, c, 1.6, "none", 0.85 - k * 0.3) + path(`M${x + 16 * s} ${y - 30 * s + i * 13 * s} L${f(x + (112 - k * 46) * s)} ${f(y - (84 - i * 30) * s)}`, c, 1.6, "none", 0.85 - k * 0.3); }).join("");
    return stars(50, 800, 260, A) + path("M400 0 L250 300 L550 300 Z", "none", 0, A, 0.07)
      + angel(166, 168, 0.82, V) + angel(634, 168, 0.82, C) + angel(400, 152, 1.15, A) + floorGrid(262, 800, 300, A) + figure(400, 296, 46, W);
  },
  architect: () => {
    const blue = range(24).map(i => line(i * 35, 0, i * 35, 300, C, 1, 0.07)).join("") + range(9).map(i => line(0, i * 35, 800, i * 35, C, 1, 0.07)).join("");
    return blue + rect(170, 52, 380, 196, W, "none", 2) + rect(186, 68, 348, 164, C, "none", 1, 0.7)
      + rect(544, 112, 14, 76, "none", "#040c16", 0) + path("M550 114 L622 84", A, 4) + path("M550 186 A76 76 0 0 0 622 84", A, 1.2, "none", 0.8, `stroke-dasharray="5 5"`)
      + line(170, 270, 550, 270) + line(170, 262, 170, 278) + line(550, 262, 550, 278)
      + `<text x="360" y="290" text-anchor="middle" fill="${C}" font-family="'UNKNW Grotesque', sans-serif" font-size="12" letter-spacing="4">DRAWING 6.14 · DRY STORAGE</text>`
      + `<text x="640" y="80" fill="${A}" font-family="'UNKNW Grotesque', sans-serif" font-size="12">3 t · OPENS OUT</text>`
      + `<text x="360" y="156" text-anchor="middle" fill="${W}" opacity="0.45" font-family="'UNKNW Grotesque', sans-serif" font-size="13" letter-spacing="8">NO SHELVING</text>`;
  },
  echo: () => {
    const wave = (amp: number, phase: number, c: string, o: number) => path("M0 150 " + range(161).map(i => { const x = i * 5; const env = Math.exp(-(((x - 400) / 180) ** 2)); return `L${x} ${f(150 + Math.sin(i * 0.42 + phase) * amp * env)}`; }).join(" "), c, 1.5, "none", o, `class="la-flow" stroke-dasharray="14 6"`);
    return stars(30, 800, 300, V) + range(5).map(i => circle(400, 150, 50 + i * 34, V, 1, "none", 0.45 - i * 0.07, `class="la-pulse" style="animation-delay:-${i * 0.4}s"`)).join("")
      + wave(78, 0, V, 0.95) + wave(52, 2, C, 0.6) + wave(30, 4, W, 0.45)
      + `<text x="400" y="54" text-anchor="middle" fill="${V}" font-family="'UNKNW Clarendon', serif" font-size="20" letter-spacing="14">INTAKE 001</text>`;
  },
  depths: () => [0, 1, 2, 3].map(i => { const y = 46 + i * 62, w = 300 - i * 34, c = [W, C, V, A][i];
    return path(`M400 ${y - 34} L${400 + w} ${y} L400 ${y + 34} L${400 - w} ${y} Z`, c, 1.6, "#050d18", 0.96)
      + range(5).map(k => { const t = (k + 1) / 6; return line(400 - w * (1 - t), y - 34 * t, 400 + w * t, y + 34 * (1 - t), c, 1, 0.18); }).join("")
      + `<text x="${400 + w + 14}" y="${y + 4}" fill="${c}" font-family="'UNKNW Grotesque', sans-serif" font-size="12">×${[1, 11, 121, 1331][i]}</text>`; }).join("")
    + line(400, 20, 400, 268, W, 1, 0.5, `stroke-dasharray="3 7" class="la-flow"`),
  door: () => path("M352 60 L448 60 L560 300 L240 300 Z", "none", 0, A, 0.13) + floorGrid(228) + rect(348, 48, 104, 182, A, "#2a1704", 2)
    + rect(358, 58, 84, 166, "none", "#f5bc1e", 0, 0.9, `class="la-pulse"`) + path("M452 48 L516 24 L516 262 L452 230 Z", A, 2, "#0b0602")
    + range(6).map(i => rect(400 - 128 - i * 48, 40 + i * 4, 256 + i * 96, 198 + i * 2, C, "none", 1, 0.32 - i * 0.045)).join("")
    + figure(400, 262, 98, W, "#030811"),
  locked: () => range(150).map(i => rect((i * 263) % 800, (i * 97) % 300, 8 + (i * 13) % 60, 2, "none", i % 9 ? C : R, 0, 0.06 + (i % 6) * 0.035)).join("")
    + rect(366, 128, 68, 52, C, "#040c16", 2) + path("M378 128 V108 a22 22 0 0 1 44 0 V128", C, 2) + circle(400, 152, 6, C, 2) + line(400, 158, 400, 168, C, 2),
};

export function plate(name: string, label = "") {
  const body = (PLATES[name] || PLATES.locked)();
  return `<svg class="lore-plate" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">`
    + `<rect width="800" height="300" fill="${PAPER}"/>${print(body)}</svg>`;
}

function bust(stroke: string, extra: string, hair = "") {
  return path("M36 240 C40 186 64 168 100 166 C136 168 160 186 164 240 Z", stroke, 2, "#07121f")
    + path("M86 148 V170 H114 V148", stroke, 2, "#07121f")
    + `<ellipse cx="100" cy="108" rx="36" ry="46" fill="#07121f" stroke="${stroke}" stroke-width="2"/>` + hair + extra;
}

const eyes = (c: string) => line(82, 106, 92, 106, c, 3) + line(108, 106, 118, 106, c, 3);

const PORTRAITS: Record<string, () => string> = {
  operator: () => bust(C, eyes(W) + path("M100 122 V138", C, 1, "none", 0.6) + line(64, 196, 136, 196, A, 2) + `<text x="100" y="218" text-anchor="middle" fill="${A}" font-family="'UNKNW Grotesque', sans-serif" font-size="17" letter-spacing="4">032</text>`,
    path("M64 100 C62 56 138 56 136 100 C126 80 74 80 64 100 Z", C, 2, "#0d2740")),
  juno: () => bust(A, eyes(W) + path("M90 130 Q100 136 110 130", A, 2) + `<text x="120" y="212" fill="${C}" font-family="'UNKNW Grotesque', sans-serif" font-size="13">32</text>`,
    path("M62 118 C52 46 148 46 138 118 L150 162 L126 140 C136 108 122 82 100 80 C78 82 64 108 74 140 L50 162 Z", A, 2, "#24170a")),
  vey: () => bust(R, eyes(W) + path("M78 128 Q100 150 122 128", R, 2.5) + path("M76 176 L100 204 L124 176", R, 2) + path("M88 186 L100 192 L112 186 V198 L100 192 L88 198 Z", R, 1.5, R),
    path("M62 96 C58 52 142 44 140 92 C118 70 88 68 62 96 Z", R, 2, "#2a0a10")),
  echo: () => `<g class="la-pulse">` + bust(V, eyes(W)) + `</g>` + range(22).map(i => line(24, 40 + i * 9, 176, 40 + i * 9, "#030a13", 3, 0.75)).join("") + range(3).map(i => circle(100, 108, 62 + i * 14, V, 1, "none", 0.4 - i * 0.1)).join(""),
  noor: () => bust(C, eyes(W) + circle(87, 107, 12, W, 1.4) + circle(113, 107, 12, W, 1.4) + line(99, 107, 101, 107, W, 1.4) + path("M92 134 H108", C, 1.6),
    path("M64 104 C58 50 142 50 136 104 C128 76 72 76 64 104 Z", C, 2, "#1c3246") + circle(128, 66, 17, C, 2, "#1c3246")),
  warden: () => halo(100, 82, 46, A) + path("M100 66 L128 122 L100 228 L72 122 Z", A, 2, "#14100a") + line(100, 90, 100, 120, W, 4) + path("M72 122 L22 96 M72 140 L30 150 M128 122 L178 96 M128 140 L170 150", A, 2),
  seraph: () => halo(100, 80, 36, V, 6) + [-30, 0, 30].map((dx, i) => path(`M${100 + dx} 70 L${116 + dx} 128 L${100 + dx} 228 L${84 + dx} 128 Z`, V, 2, "#120a22", i === 1 ? 1 : 0.35)).join("") + line(92, 110, 108, 110, W, 4),
  cherub: () => range(3).map(i => circle(100, 120, 36 + i * 26, C, 1.5, "none", 0.9 - i * 0.25, `class="la-pulse" stroke-dasharray="${10 - i * 2} 6" style="animation-delay:-${i * 0.6}s"`)).join("") + path("M100 92 L126 120 L100 148 L74 120 Z", W, 2, "#08202c") + circle(100, 120, 8, C, 2, W),
};

export function portrait(name: string, label = "") {
  const body = (PORTRAITS[name] || PORTRAITS.operator)();
  return `<svg class="lore-portrait" viewBox="0 0 200 240" role="img" aria-label="${label}"><rect width="200" height="240" fill="${PAPER}"/>${print(body)}</svg>`;
}
