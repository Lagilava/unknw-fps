import { chapterPrints } from "./chapter_prints";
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
function halo(cx: number, cy: number, r: number, stroke = A, spokes = 12) {
  return `<g class="la-spin" style="transform-origin:${cx}px ${cy}px">`
    + circle(cx, cy, r, stroke, 2)
    + circle(cx, cy, r + 8, stroke, 1, "none", 0.45, `stroke-dasharray="4 9"`)
    + range(spokes).map(i => { const a = i / spokes * Math.PI * 2; return line(cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12), cx + Math.cos(a) * (r + 24), cy + Math.sin(a) * (r + 24), stroke, 1.5, 0.7); }).join("")
    + `</g>`;
}

const locked = () => range(150).map(i => rect((i * 263) % 800, (i * 97) % 300, 8 + (i * 13) % 60, 2, "none", i % 9 ? C : R, 0, 0.06 + (i % 6) * 0.035)).join("")
    + rect(366, 128, 68, 52, C, "#040c16", 2) + path("M378 128 V108 a22 22 0 0 1 44 0 V128", C, 2) + circle(400, 152, 6, C, 2) + line(400, 158, 400, 168, C, 2);

export function plate(name: string, label = "") {
  const body = Object.prototype.hasOwnProperty.call(chapterPrints, name) ? chapterPrints[name]() : print(locked());
  return `<svg class="lore-plate" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">`
    + `<rect width="800" height="300" fill="${PAPER}"/>${body}</svg>`;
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
