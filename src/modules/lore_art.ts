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

const locked = () => range(150).map(i => rect((i * 263) % 800, (i * 97) % 300, 8 + (i * 13) % 60, 2, "none", i % 9 ? C : R, 0, 0.06 + (i % 6) * 0.035)).join("")
    + rect(366, 128, 68, 52, C, "#040c16", 2) + path("M378 128 V108 a22 22 0 0 1 44 0 V128", C, 2) + circle(400, 152, 6, C, 2) + line(400, 158, 400, 168, C, 2);

export function plate(name: string, label = "") {
  const body = Object.prototype.hasOwnProperty.call(chapterPrints, name) ? chapterPrints[name]() : print(locked());
  return `<svg class="lore-plate" viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}">`
    + `<rect width="800" height="300" fill="${PAPER}"/>${body}</svg>`;
}
