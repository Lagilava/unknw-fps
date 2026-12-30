// Turns a recorded cutscene film into the look the game is drawn with now. The films keep the colours they were recorded in
// (RECORDED_LOOK), so when a grade is changed, or the player uses Cinematic Mode, the film gets the difference as an SVG
// filter: a curve per channel, then a matrix. Worked out from the looks themselves, so a new grade needs no new film.
import { balance, COLOUR, type Look } from "./color_grade";

type RGB = [number, number, number];
type Eye = { x: number; y: number; z: number };
export interface FilmColours { curves: number[][]; matrix: number[][] }

const LUMA = [.2126, .7152, .0722], STEPS = 33;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const luma = (c: number[]) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];

/** The grade of color_grade.ts (`lookGLSL`) for one colour. Change that shader and this must change with it. */
export function gradeColour(hdr: number[], look: Look, eye: Eye): RGB {
  const bal = balance(look), white = [eye.x, eye.y, eye.z];
  let c = hdr.map((v, i) => clamp(v * look.exposure * (1 + (white[i] - 1) * look.adapt), 0, 64) * bal[i] / .6);
  c = [.59719 * c[0] + .35458 * c[1] + .04823 * c[2], .076 * c[0] + .90834 * c[1] + .01566 * c[2], .0284 * c[0] + .13383 * c[1] + .83777 * c[2]];
  c = c.map(v => (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081));
  c = [1.60475 * c[0] - .53108 * c[1] - .07367 * c[2], -.10208 * c[0] + 1.10813 * c[1] - .00605 * c[2], -.00327 * c[0] - .07276 * c[1] + 1.07602 * c[2]];
  c = c.map(v => { v = clamp(v); return v < .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055; });
  c = c.map(v => clamp((v - look.blackPoint) / (look.whitePoint - look.blackPoint)) ** look.gamma);
  const held = (v: number) => { const bent = v * v * (3 - 2 * v) - v; return (Math.min(bent, 0) + Math.max(bent, 0) * .3) * look.curve; };
  let l = luma(c);
  const lift = (l + held(l)) / Math.max(l, 1e-4);
  c = c.map(v => clamp((v + held(v)) * .4 + v * lift * .6));
  const strength = () => { const hi = Math.max(...c); return (hi - Math.min(...c)) / Math.max(hi, 1e-4); };
  l = luma(c);
  let sat = strength();
  const cool = clamp((c[1] * .35 + c[2] * .65 - c[0]) * 3) * look.teal, gb = (c[1] + c[2]) / 2;
  c = [c[0] + (c[0] - gb) * .1 * cool, c[1] + (gb - c[1]) * .55 * cool, c[2] + (gb - c[2]) * .35 * cool];
  c = c.map(v => (l + (v - l) * (look.saturation + look.vibrance * (1 - sat))) * (1 - look.density * sat * sat * (1 - l)));
  c = c.map((v, i) => clamp(v + look.shadowTint[i] * (1 - smooth(0, .55, l)) * smooth(0, .1, l) + look.highTint[i] * smooth(.4, .95, l)));
  sat = strength();
  const grey = luma(c), keep = COLOUR.muted - (COLOUR.muted - COLOUR.vivid) * sat;
  return c.map(v => grey + (v - grey) * keep) as RGB;
}

/** Solves a small set of equations (Gauss). */
function solve(a: number[][], b: number[]) {
  const n = b.length, m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const k = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c]; }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Null when both looks are the same. */
export function matchFilm(from: Look, to: Look, eye: Eye): FilmColours | null {
  const shades = Array.from({ length: 160 }, (_, i) => .0005 * 1.09 ** i); // darkest to far past white
  // Curves: what every shade of grey turns into, channel by channel.
  const greys = shades.map(v => [gradeColour([v, v, v], from, eye), gradeColour([v, v, v], to, eye)]);
  const curves = [0, 1, 2].map(ch => {
    const line = [...greys.map(([a, b]) => [a[ch], b[ch]])];
    let top = 0;
    return Array.from({ length: STEPS }, (_, i) => {
      const x = i / (STEPS - 1); let k = 1;
      while (k < line.length - 1 && line[k][0] < x) k++;
      const [x0, y0] = line[k - 1], [x1, y1] = line[k];
      return top = Math.max(top, clamp(x1 - x0 < 1e-6 ? y1 : y0 + (y1 - y0) * clamp((x - x0) / (x1 - x0))));
    });
  });
  const bend = (v: number, ch: number) => { const p = clamp(v) * (STEPS - 1), i = Math.min(STEPS - 2, Math.floor(p)); return curves[ch][i] + (curves[ch][i + 1] - curves[ch][i]) * (p - i); };
  // Matrix: what is left of the difference in coloured things. Greys count more, so white stays white.
  const all = [0, 1, 2].map(() => [0, 0, 0]), want = [0, 1, 2].map(() => [0, 0, 0]);
  let same = true;
  for (let i = 30; i < 110; i += 4) for (let hue = 0; hue < 7; hue++) for (const depth of [.35, .7]) {
    const v = shades[i], rgb = [0, 1, 2].map(ch => hue === 6 ? v : v * (1 - depth * (.5 + .5 * Math.cos(Math.PI * (hue / 3 - ch * 2 / 3)))));
    const a = gradeColour(rgb, from, eye), b = gradeColour(rgb, to, eye), x = a.map(bend), weight = hue === 6 ? 6 : 1;
    if (a.some((n, ch) => Math.abs(n - b[ch]) > .002)) same = false;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { all[r][c] += weight * x[r] * x[c]; want[r][c] += weight * x[c] * b[r]; }
  }
  return same ? null : { curves, matrix: want.map(row => solve(all, row)) };
}

/** What the filter makes of one colour of the film. */
export function throughFilm({ curves, matrix }: FilmColours, rgb: number[]): RGB {
  const x = rgb.map((v, ch) => { const p = clamp(v) * (STEPS - 1), i = Math.min(STEPS - 2, Math.floor(p)); return curves[ch][i] + (curves[ch][i + 1] - curves[ch][i]) * (p - i); });
  return matrix.map(row => clamp(row[0] * x[0] + row[1] * x[1] + row[2] * x[2])) as RGB;
}

export function filmFilterSVG(id: string, { curves, matrix }: FilmColours) {
  const n = (v: number) => +v.toFixed(4);
  return `<filter id="${id}" color-interpolation-filters="sRGB"><feComponentTransfer>${["R", "G", "B"].map((c, i) => `<feFunc${c} type="table" tableValues="${curves[i].map(n).join(" ")}"/>`).join("")}</feComponentTransfer><feColorMatrix values="${matrix.map(row => `${row.map(n).join(" ")} 0 0`).join(" ")} 0 0 0 1 0"/></filter>`;
}
