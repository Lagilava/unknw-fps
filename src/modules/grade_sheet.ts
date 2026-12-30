// The numbers behind the colour grading room (grade_panel.ts): what can be set, and what was set. No page, no three.js.
//
// Everything is kept as a SHIFT from the grade in the game, so "every wave" can be moved together without flattening what
// makes each wave its own. A picture's value is: the game's + the shift for every wave + the shift for this wave.
// Blackouts have their own "every": they are graded for the dark and share nothing with daylight.
import type { Look } from "./color_grade";

/** Values are shifts from the grades in the game. Put new grades in the game and this must change, or everybody's old shifts are
 *  added a second time. */
export const GRADES_SINCE = "2026-12-30";

export type LookName = "default" | "cinematic";
export type Flat = Record<string, number>;
export interface Field { key: string; label: string; hint: string; min: number; max: number; step: number; group: string; only?: LookName }
export const GROUPS = ["Light", "Colour", "Shadow colour", "Highlight colour", "Film and lens"];

const f = (group: string, key: string, label: string, hint: string, min: number, max: number, step: number, only?: LookName): Field => ({ group, key, label, hint, min, max, step, ...(only ? { only } : {}) });
const tint = (group: string, key: string) => ["R", "G", "B"].map((c, i) => f(group, key + c, ["Red", "Green", "Blue"][i], "Fine control of the wheel above", -.15, .15, .001));
export const FIELDS: Field[] = [
  f("Light", "exposure", "Exposure", "Overall brightness", .3, 2, .01),
  f("Light", "curve", "Contrast", "Darker darks, a little brighter brights", 0, 1.4, .01),
  f("Light", "gamma", "Midtones", "Right is darker, left is lighter", .5, 1.8, .01),
  f("Light", "blackPoint", "Black level", "Right crushes the blacks, left fades them", -.2, .2, .001),
  f("Light", "whitePoint", "White level", "Left makes whites brighter", .7, 1.3, .01),
  f("Colour", "warmth", "Temperature", "Left is cooler, right is warmer", -.3, .3, .005),
  f("Colour", "tint", "Tint", "Left is greener, right is pinker", -.3, .3, .005),
  f("Colour", "saturation", "Saturation", "How strong all colour is", 0, 1.8, .01),
  f("Colour", "vibrance", "Vibrance", "Strengthens only the quiet colours", -.6, 1, .01),
  f("Colour", "density", "Colour depth", "Strong colours get darker, as on film", 0, 1, .01),
  f("Colour", "teal", "Blue to teal", "Leans blues towards teal", 0, 1, .01),
  f("Colour", "adapt", "White balance", "How much of the weather's own colour is taken back out", 0, 1, .01),
  ...tint("Shadow colour", "shadow"), ...tint("Highlight colour", "high"),
  f("Film and lens", "bloom", "Bloom", "Glow round very bright things", 0, .6, .01, "default"),
  f("Film and lens", "glow", "Soft bloom", "Soft glow, like a mist filter", 0, 3, .05, "cinematic"),
  f("Film and lens", "halation", "Red glow", "Red fringe round the brightest light", 0, 1.5, .01),
  f("Film and lens", "vignette", "Dark corners", "", 0, 1, .01),
  f("Film and lens", "grain", "Grain", "", 0, .12, .001),
  f("Film and lens", "soft", "Soft corners", "", 0, 2, .05),
  f("Film and lens", "chroma", "Colour fringes", "Colours part in the corners", 0, 1, .02),
  f("Film and lens", "focus", "Far blur", "How soft the far city is", 0, 2, .05),
];
export const fieldsFor = (look: LookName) => FIELDS.filter(x => !x.only || x.only === look);
const byKey = new Map(FIELDS.map(x => [x.key, x]));

export const isDark = (wave: number) => wave > 0 && wave % 10 === 0;
/** What the game calls the weather or blackout of each picture in the room. 0 is the main menu's sky. */
export const ROOM_WAVES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 0];

const TINTS = [["shadow", "shadowTint"], ["high", "highTint"]] as const;
export function flatten(look: Look, bloom: number): Flat {
  const out: Flat = { bloom };
  for (const { key } of FIELDS) if (typeof (look as any)[key] === "number") out[key] = (look as any)[key];
  for (const [key, name] of TINTS) look[name].forEach((v, i) => { out[key + "RGB"[i]] = v; });
  return out;
}
export function unflatten(flat: Flat, look: Look): Look {
  const out: any = { ...look };
  for (const key of Object.keys(flat)) if (key in out) out[key] = flat[key];
  for (const [key, name] of TINTS) out[name] = [flat[key + "R"], flat[key + "G"], flat[key + "B"]];
  return out;
}

type Shifts = Record<string, Flat>; // "all", "blackouts" or a wave number
export type Sheet = Record<LookName, Shifts>;
export const emptySheet = (): Sheet => ({ default: {}, cinematic: {} });
export const scopeKey = (wave: number, every: boolean) => (every ? (isDark(wave) ? "blackouts" : "all") : String(wave));
const tidy = (v: number) => +v.toFixed(4);

/** The game's values with everything set in the room on top. */
export function graded(sheet: Sheet, look: LookName, wave: number, shipped: Flat): Flat {
  const every = sheet[look][scopeKey(wave, true)] ?? {}, own = sheet[look][String(wave)] ?? {}, out: Flat = {};
  for (const key of Object.keys(shipped)) {
    const shift = (every[key] || 0) + (own[key] || 0), field = byKey.get(key);
    out[key] = shift && field ? tidy(Math.min(field.max, Math.max(field.min, shipped[key] + shift))) : shipped[key];
  }
  return out;
}

/** Make a value what the slider says, by moving only the chosen scope. */
export function setValue(sheet: Sheet, look: LookName, wave: number, every: boolean, shipped: Flat, key: string, value: number) {
  const mine = scopeKey(wave, every), other = sheet[look][scopeKey(wave, !every)]?.[key] || 0;
  const shift = tidy(value - shipped[key] - other), row = (sheet[look][mine] ??= {});
  if (Math.abs(shift) < 1e-4) delete row[key]; else row[key] = shift;
  if (!Object.keys(row).length) delete sheet[look][mine];
}
export const touched = (sheet: Sheet, look: LookName, scope: string) => !!sheet[look][scope];
export const isEmpty = (sheet: Sheet) => !Object.keys(sheet.default).length && !Object.keys(sheet.cinematic).length;

/** Anything that is not a known look, scope or number is left out. */
export function readSheet(data: any): Sheet | null {
  const from = data?.shifts ?? data;
  if (!from || typeof from !== "object" || !(from.default || from.cinematic)) return null;
  const out = emptySheet(), scopes = ["all", "blackouts", ...ROOM_WAVES.map(String)];
  for (const look of ["default", "cinematic"] as const) for (const scope of scopes) {
    const row: Flat = {};
    for (const [key, v] of Object.entries(from[look]?.[scope] ?? {})) if (byKey.has(key) && Number.isFinite(v) && v) row[key] = tidy(v as number);
    if (Object.keys(row).length) out[look][scope] = row;
  }
  return out;
}
/** Text that was copied from the room, also with words round it. */
export function parseSheet(text: string): Sheet | null {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  try { const data = JSON.parse(text.slice(a, b + 1)); return data.since === GRADES_SINCE ? readSheet(data) : null; } catch (_) { return null; }
}

/** What gets copied: the shifts, and for every wave that changed the finished numbers. */
export function sheetText(sheet: Sheet, shippedFor: (look: LookName, wave: number) => Flat): string {
  const finished: any = {};
  for (const look of ["default", "cinematic"] as const) for (const wave of ROOM_WAVES) {
    const shipped = shippedFor(look, wave), now = graded(sheet, look, wave, shipped), row: Flat = {};
    for (const { key } of fieldsFor(look)) if (Math.abs(now[key] - shipped[key]) > 1e-5) row[key] = now[key];
    if (Object.keys(row).length) (finished[look] ??= {})[wave === 0 ? "menu" : `wave ${wave}`] = row;
  }
  return "UNKNW colour grades\n" + JSON.stringify({ since: GRADES_SINCE, shifts: sheet, finished }, null, 1).replace(/\n\s{3,}/g, " ").replace(/\n\s*\}/g, " }");
}

// The colour wheel: red, green and blue sit a third of a turn apart, and the middle is no tint.
const AXES = [90, 210, 330].map(d => [Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)]);
export const WHEEL = .1; // the tint at its rim
export function toWheel(rgb: number[]): [number, number] {
  return [0, 1].map(k => rgb.reduce((sum, v, i) => sum + v * AXES[i][k], 0) / WHEEL * 2 / 3) as [number, number];
}
/** A new place on the wheel keeps how light or dark the tint is (its mean). */
export function fromWheel(x: number, y: number, rgb: number[]): number[] {
  const long = Math.hypot(x, y), k = WHEEL / Math.max(1, long), mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  return AXES.map(([ax, ay]) => mean + (x * ax + y * ay) * k);
}
