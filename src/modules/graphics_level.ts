// How much picture the game draws. A player who has never been here gets the level that suits their machine; anyone
// can pick another in Settings, Video. The level decides what is built at the start, so a change needs a reload.
import type * as ThreeTypes from "three";
import { graphicsChip } from "./render_savings";

export type GraphicsLevel = "lowest" | "low" | "medium" | "high";
export type GraphicsChoice = GraphicsLevel | "auto";
export const GRAPHICS_LEVELS: [GraphicsLevel, string][] = [["lowest", "Very low"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]];
export const levelName = (level: GraphicsLevel) => GRAPHICS_LEVELS.find(([id]) => id === level)![1];

export interface DeviceProfile {
  level: GraphicsLevel; tier: "low" | "medium" | "high"; mobile: boolean; antialias: boolean; cinematic: boolean;
  /** Sharpness: the most pixels per point, and the share of that the 3D starts at and may move between. */
  maxDpr: number; startScale: number; minScale: number; maxScale: number;
  /** Plain surfaces: no fine grain, bumps, rain on things or highlights on rough walls. */
  lite: boolean;
  /** The longest side a picture is kept at in memory, and whether all of them are halved (modules/phone.ts). 0 = as made. */
  longestPicture: number; halvePictures: boolean;
}

const DESKTOP: Record<GraphicsLevel, Omit<DeviceProfile, "level" | "mobile">> = {
  lowest: { tier: "low", antialias: false, cinematic: false, maxDpr: 0.75, startScale: 0.66, minScale: 0.36, maxScale: 0.66, lite: true, longestPicture: 1024, halvePictures: true },
  low: { tier: "low", antialias: false, cinematic: false, maxDpr: 0.95, startScale: 0.66, minScale: 0.36, maxScale: 0.82, lite: false, longestPicture: 0, halvePictures: false },
  medium: { tier: "medium", antialias: true, cinematic: true, maxDpr: 1.25, startScale: 0.92, minScale: 0.54, maxScale: 1, lite: false, longestPicture: 0, halvePictures: false },
  high: { tier: "high", antialias: true, cinematic: true, maxDpr: 1.55, startScale: 1, minScale: 0.62, maxScale: 1.1, lite: false, longestPicture: 0, halvePictures: false },
};
// A phone keeps the light build at every level (no post effects, few textures at once); the levels only sharpen it.
const PHONE: Record<GraphicsLevel, Omit<DeviceProfile, "level" | "mobile">> = {
  lowest: { tier: "low", antialias: false, cinematic: false, maxDpr: 1.2, startScale: 0.75, minScale: 0.5, maxScale: 1, lite: true, longestPicture: 1024, halvePictures: true },
  low: { tier: "low", antialias: false, cinematic: false, maxDpr: 1.4, startScale: 0.75, minScale: 0.5, maxScale: 1, lite: false, longestPicture: 1024, halvePictures: false },
  medium: { tier: "low", antialias: false, cinematic: false, maxDpr: 1.6, startScale: 0.85, minScale: 0.5, maxScale: 1, lite: false, longestPicture: 1024, halvePictures: false },
  high: { tier: "low", antialias: false, cinematic: false, maxDpr: 1.8, startScale: 1, minScale: 0.6, maxScale: 1, lite: false, longestPicture: 0, halvePictures: false },
};

export interface Machine { chip: string; weak: "" | "built-in" | "software"; cores: number; memory: number | null; mobile: boolean }

/** The level a new player starts on. */
export function suitableLevel(m: Machine): GraphicsLevel {
  if (m.weak === "software") return "lowest";
  // The chips of the better phones of the last few years; every other phone starts on the lightest picture.
  if (m.mobile) return /Adreno.*\b(7[3-9]|8\d)\d|Mali-G7[1-9]\d|Immortalis|Xclipse|Apple/i.test(m.chip) ? "low" : "lowest";
  const small = m.cores <= 4 || (m.memory !== null && m.memory <= 4);
  if (m.weak === "built-in") {
    // Iris Xe and the newer Radeon chips are two to four times what a plain HD or UHD Graphics can do.
    const strong = /Iris.*Xe|Radeon.*(6[68]0M|7[468]0M|8[4689]0M)/i.test(m.chip);
    return strong ? (small ? "low" : "medium") : small ? "lowest" : "low";
  }
  if (small) return "low";
  return m.cores >= 8 && (m.memory === null || m.memory >= 8) ? "high" : "medium";
}

/** What the game did before there were levels, for players whose settings date from then: nothing changes for them. */
export function formerLevel(m: Machine): GraphicsLevel {
  if (m.mobile) return suitableLevel(m); // phones drew another way then, so what they had says nothing
  if (m.cores <= 4 || (m.memory !== null && m.memory <= 4)) return "low";
  return m.cores >= 8 && (m.memory === null || m.memory >= 8) ? "high" : "medium";
}

const KEY = "rb-graphics-v1";
/** `phone`: picked since phones draw with WebGL; an older pick is made again. */
interface Saved { choice: GraphicsChoice; auto: GraphicsLevel; phone?: boolean }
const known = (v: any): v is GraphicsLevel => GRAPHICS_LEVELS.some(([id]) => id === v);

export function readGraphics(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && known(s.auto) && (s.choice === "auto" || known(s.choice))) return { choice: s.choice, auto: s.auto, ...(s.phone ? { phone: true } : {}) };
  } catch (_) { /* start over */ }
  return null;
}
function write(s: Saved) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) { /* picked again next time */ } }

/** Separate switches (shadows, cinematic look, sharpness...) belong to the level, so choosing one clears them. */
export const LEVEL_SWITCHES = ["performanceMode", "shadows", "cinematic", "filmLook", "antialiasing", "renderScaleCap", "performanceHintSeen"];

export function chooseGraphics(choice: GraphicsChoice, settingsKey: string) {
  const now = readGraphics();
  write({ ...now, choice, auto: now?.auto ?? "medium" });
  try {
    const settings = JSON.parse(localStorage.getItem(settingsKey) || "{}") || {};
    for (const name of LEVEL_SWITCHES) delete settings[name];
    localStorage.setItem(settingsKey, JSON.stringify(settings));
  } catch (_) { /* the level still counts */ }
}

/** Auto only: the machine turned out slower than it looked. Counts from the next start. */
export function lowerAuto(): GraphicsLevel | null {
  const s = readGraphics();
  if (!s || s.choice !== "auto") return null;
  const at = GRAPHICS_LEVELS.findIndex(([id]) => id === s.auto);
  if (at <= 0) return null;
  const auto = GRAPHICS_LEVELS[at - 1][0];
  write({ ...s, auto });
  return auto;
}

function lookAtMachine(): Machine {
  const nav = navigator as any, canvas = document.createElement("canvas");
  let chip = "", weak: Machine["weak"] = "";
  try {
    const gl = canvas.getContext("webgl2", { powerPreference: "high-performance" });
    if (gl) { ({ name: chip, weak } = graphicsChip({ getContext: () => gl })); gl.getExtension("WEBGL_lose_context")?.loseContext(); }
  } catch (_) { /* unknown chip: go by the processor */ }
  // deviceMemory only exists on secure pages: when it is missing, it says nothing about the machine.
  return { chip, weak, cores: nav.hardwareConcurrency || 4, memory: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null, mobile: /Mobi|Android|iPhone|iPad/.test(nav.userAgent) };
}

/** Everything switched on, whatever this machine is set to: for looking at the picture, not for playing. */
export const fullProfile = (): DeviceProfile => ({ level: "high", mobile: false, ...DESKTOP.high });

/** Read once, before anything is built. `returning` = this browser has settings from an earlier visit. */
export function deviceProfileNow(returning: boolean): DeviceProfile {
  const mobile = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
  let saved = readGraphics();
  if (!saved || (mobile && !saved.phone)) {
    const machine = lookAtMachine();
    saved = { choice: saved?.choice ?? "auto", auto: returning ? formerLevel(machine) : suitableLevel(machine), ...(mobile ? { phone: true } : {}) };
    write(saved);
  }
  const level = saved.choice === "auto" ? saved.auto : saved.choice;
  return { level, mobile, ...(mobile ? PHONE : DESKTOP)[level] };
}

/**
 * Plain surfaces for the weakest machines. The surface shaders are most of what a frame costs, so this takes out the
 * parts that are only seen close up. Colour, daylight, shade and fog stay. Call before any material compiles.
 */
export function installLiteShading(THREE: typeof ThreeTypes) {
  const C = THREE.ShaderChunk as any, swap = (chunk: string, from: string, to: string) => {
    if (!C[chunk].includes(from)) console.warn(`[graphics] ${chunk} has changed: a saving is missing`);
    C[chunk] = C[chunk].replaceAll(from, to);
  };
  // Highlights and mirrored sky only where something is smooth or metal enough to show them.
  swap("lights_physical_pars_fragment", "reflectedLight.directSpecular += irradiance * BRDF_GGX(", "if ( material.roughness < 0.6 ) reflectedLight.directSpecular += irradiance * BRDF_GGX(");
  swap("lights_fragment_maps", "radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );",
    "if ( material.roughness < 0.6 || metalnessFactor > 0.3 ) radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ); else radiance += iblIrradiance * RECIPROCAL_PI;");
  // No bumps.
  for (const chunk of ["normal_fragment_begin", "normal_fragment_maps"]) swap(chunk, "USE_NORMALMAP_TANGENTSPACE", "RB_BUMPS");
}
