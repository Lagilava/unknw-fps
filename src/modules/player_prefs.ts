/** Player preferences beyond the original video/audio/control rows. */
export const PREFS_KEY = "rb-prefs-v1";

export type PrefTab = "Gameplay" | "HUD & Crosshair" | "Video" | "Audio" | "Controls" | "Accessibility";
export type PrefValue = string | number | boolean;

export interface PrefDef {
  key: string;
  tab: PrefTab;
  label: string;
  hint?: string;
  def: PrefValue;
  /** A boolean default is an On/Off choice; `options` is a segmented choice or list; otherwise a slider. */
  options?: [string, string][];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Shown as small pictures or patches of colour instead of words; the word stands beside the label. */
  look?: "crosshair" | "colour";
  /** A heading above this row. */
  group?: string;
  /** Says when the setting changes nothing, so its row can step back. */
  idle?: () => boolean;
  /** Only worth showing on a phone, or only with a mouse. */
  on?: "touch" | "mouse";
}

const pct = (key: string, tab: PrefTab, label: string, def: number, min: number, max: number, hint?: string): PrefDef =>
  ({ key, tab, label, def, min, max, step: 5, unit: "%", hint });

export const PREF_DEFS: PrefDef[] = [
  { key: "difficulty", tab: "Gameplay", label: "Difficulty", def: "standard", hint: "Only when you play alone. Multiplayer is always Standard.",
    options: [["story", "Story"], ["standard", "Standard"], ["veteran", "Veteran"], ["nightmare", "Nightmare"]] },
  { key: "callsign", tab: "Gameplay", label: "Your name", def: "ROOK", hint: "Printed on your staff pass." },
  { key: "autoReload", tab: "Gameplay", label: "Reload by itself", def: true, hint: "When the magazine is empty." },
  { key: "aimView", tab: "Gameplay", label: "When you aim", def: "sights", hint: "Look through the gun's own sights, or stay behind your shoulder.",
    options: [["sights", "Down the sights"], ["shoulder", "Over the shoulder"]] },
  { key: "skipIntro", tab: "Gameplay", label: "Skip the story opening", def: false, hint: "A new game starts with the drones arriving." },
  { key: "storyToasts", tab: "Gameplay", label: "Story scenes", def: true, hint: "The opening on the night bus, and Juno's visits between waves." },
  { key: "replays", tab: "Gameplay", label: "Keep replays", def: true, hint: "Records each week so you can watch it again from the pause screen. Turn off if the game is slow." },

  { key: "crosshair", tab: "HUD & Crosshair", label: "Shape", def: "crossdot", look: "crosshair", group: "Crosshair",
    options: [["crossdot", "Cross and dot"], ["cross", "Cross"], ["dot", "Dot"], ["circle", "Circle"], ["off", "No crosshair"]] },
  { key: "crosshairColor", tab: "HUD & Crosshair", label: "Colour", def: "#ffffff", look: "colour", idle: () => prefs.crosshair === "off",
    options: [["#ffffff", "White"], ["#35f0ff", "Cyan"], ["#5dff7a", "Green"], ["#ffe14d", "Yellow"], ["#ff4df0", "Magenta"], ["#ff5050", "Red"]] },
  { key: "crosshairSize", tab: "HUD & Crosshair", label: "Size", def: 11, min: 3, max: 16, step: 1, unit: "px", idle: () => ["off", "dot"].includes(prefs.crosshair) },
  { key: "crosshairGap", tab: "HUD & Crosshair", label: "Gap in the middle", def: 6, min: 0, max: 16, step: 1, unit: "px", idle: () => ["off", "dot"].includes(prefs.crosshair) },
  { key: "crosshairWidth", tab: "HUD & Crosshair", label: "Thickness", def: 2, min: 1, max: 5, step: 1, unit: "px", idle: () => prefs.crosshair === "off" },
  { ...pct("crosshairOpacity", "HUD & Crosshair", "Strength", 100, 20, 100, "Lower lets you see more through it."), idle: () => prefs.crosshair === "off" },
  { ...pct("hudScale", "HUD & Crosshair", "Size", 100, 70, 135, "Health, ammo, guns and the week."), group: "HUD" },
  pct("hudOpacity", "HUD & Crosshair", "Strength", 100, 30, 100, "Lower lets you see more through it."),
  { key: "minimap", tab: "HUD & Crosshair", label: "Minimap", def: true },
  { ...pct("minimapSize", "HUD & Crosshair", "Minimap size", 100, 70, 150), idle: () => !prefs.minimap },
  { key: "hitMarkers", tab: "HUD & Crosshair", label: "Hit markers", def: true, group: "When you hit something", hint: "A small cross when your shot lands." },
  { key: "damageNumbers", tab: "HUD & Crosshair", label: "Damage numbers", def: true, hint: "How much each shot took off." },
  { key: "killFeed", tab: "HUD & Crosshair", label: "Messages", def: true, hint: "Short notes under the minimap, such as a bonus you won." },

  { key: "fpsCap", tab: "Video", label: "Frame rate limit", def: "0", hint: "A lower limit saves battery and keeps the computer cooler.",
    options: [["0", "Display"], ["120", "120"], ["90", "90"], ["60", "60"], ["30", "30"]] },
  { key: "smartRes", tab: "Video", label: "Smart upscaling", def: true, hint: "If the game slows down, it draws the 3D a little smaller and rebuilds it sharp. Fast computers never use it." },
  { key: "advancedLight", tab: "Video", label: "Reflections and shading", def: true, hint: "Wet ground, soft shadows and beams of light. Turn off if the game is slow." },
  pct("camDistance", "Video", "Camera distance", 100, 85, 140, "How far the camera sits behind you."),
  pct("camShoulder", "Video", "Camera to the side", 100, 60, 150, "How far over your shoulder it looks."),

  { key: "veyTalk", tab: "Audio", label: "Lucan Vey", def: "often", hint: "How much the host talks to you while you play.",
    options: [["often", "Often"], ["sometimes", "Now and then"], ["off", "Never"]] },
  pct("uiVolume", "Audio", "Menu sounds", 100, 0, 100),
  { key: "mono", tab: "Audio", label: "Mono sound", def: false, hint: "The same sound in both ears." },

  { ...pct("touchSens", "Controls", "Look speed", 100, 30, 250, "How far the view turns when you drag a finger."), on: "touch" },
  { key: "touchAim", tab: "Controls", label: "Aim button", def: "tap", on: "touch", options: [["tap", "Tap on and off"], ["hold", "Hold"]] },
  { key: "touchAimHelp", tab: "Controls", label: "Aiming help", def: true, on: "touch", hint: "Slows your view a little as it passes over an enemy." },
  { key: "touchLeftFire", tab: "Controls", label: "Second fire button", def: true, on: "touch", hint: "On the left, above the stick." },
  { ...pct("touchSize", "Controls", "Button size", 100, 75, 130), on: "touch" },
  { ...pct("touchOpacity", "Controls", "Button opacity", 80, 25, 100), on: "touch" },
  { key: "touchBuzz", tab: "Controls", label: "Vibration", def: true, on: "touch", hint: "A short tick when you press a button." },
  pct("adsSens", "Controls", "Sensitivity while aiming", 100, 30, 150),
  pct("vertSens", "Controls", "Up and down sensitivity", 100, 50, 150, "Compared with left and right."),
  { key: "invertX", tab: "Controls", label: "Invert left and right", def: false },
  { key: "toggleSprint", tab: "Controls", on: "mouse", label: "Tap to sprint", def: false, hint: "Tap sprint once instead of holding it." },

  { key: "colorFilter", tab: "Accessibility", label: "Colour help", def: "off",
    options: [["off", "Off"], ["protanopia", "Protan"], ["deuteranopia", "Deutan"], ["tritanopia", "Tritan"], ["contrast", "High contrast"]] },
  pct("damageFlash", "Accessibility", "Damage flash", 100, 0, 100, "How strong the red flash is when you are hit."),
  pct("subtitleSize", "Accessibility", "Subtitle size", 100, 80, 180),
  { key: "reduceMotion", tab: "Accessibility", label: "Less movement in menus", def: false, hint: "Keeps the menu pictures still." },
  { key: "largeText", tab: "Accessibility", label: "Larger menu text", def: false },
];

export const DIFFICULTY: Record<string, { damageTaken: number; enemyHp: number; score: number; note: string }> = {
  story: { damageTaken: 0.5, enemyHp: 0.8, score: 0.5, note: "You take half the damage and enemies are weaker. Half the score." },
  standard: { damageTaken: 1, enemyHp: 1, score: 1, note: "The way the game is meant to be played." },
  veteran: { damageTaken: 1.4, enemyHp: 1.2, score: 1.5, note: "You take 40% more damage and enemies are 20% tougher. One and a half times the score." },
  nightmare: { damageTaken: 2, enemyHp: 1.45, score: 2, note: "You take double damage and enemies are 45% tougher. Double the score." },
};

function clean(def: PrefDef, value: any): PrefValue {
  if (typeof def.def === "boolean") return typeof value === "boolean" ? value : def.def;
  if (def.options) return def.options.some(([v]) => v === value) ? value : def.def;
  if (typeof def.def === "number") return Number.isFinite(value) ? Math.max(def.min!, Math.min(def.max!, value)) : def.def;
  return typeof value === "string" ? value.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 14) : def.def;
}

function load(): Record<string, any> {
  let saved: any = {};
  try { saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}; } catch (_) {}
  return Object.fromEntries(PREF_DEFS.map(d => [d.key, clean(d, saved[d.key])]));
}

/** Live values; read directly, write through setPref. */
export const prefs: Record<string, any> = load();
const listeners = new Set<(key: string) => void>();

export function onPrefs(listener: (key: string) => void) { listeners.add(listener); }

function persist() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {} }

export function setPref(key: string, value: PrefValue) {
  const def = PREF_DEFS.find(d => d.key === key);
  if (!def) return;
  prefs[key] = clean(def, value);
  persist();
  applyPrefStyles();
  for (const listener of listeners) listener(key);
}

export function resetPrefs() {
  for (const def of PREF_DEFS) if (def.key !== "callsign") setPref(def.key, def.def);
}

// ── Looks: everything that is pure CSS lives here ──────────────────────────
const FILTERS: Record<string, string> = {
  protanopia: "1 0 0 0 0  -0.255 1.255 0 0 0  0.303 -0.545 1.242 0 0  0 0 0 1 0",
  deuteranopia: "1 0 0 0 0  -0.437 1.437 0 0 0  0.263 -0.563 1.3 0 0  0 0 0 1 0",
  tritanopia: "1.05 -0.383 0.333 0 0  0 1.235 -0.235 0 0  0 0 1 0 0  0 0 0 1 0",
};

function ensureFilters() {
  if (document.getElementById("rb-color-filters")) return;
  const holder = document.createElement("div");
  holder.innerHTML = `<svg id="rb-color-filters" width="0" height="0" aria-hidden="true" style="position:absolute">`
    + Object.entries(FILTERS).map(([id, m]) => `<filter id="rb-${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${m}"/></filter>`).join("")
    + `</svg>`;
  document.body.append(holder.firstElementChild!);
}

/** A thin dark edge, so the crosshair shows against a bright sky too. */
const EDGE = "0 0 0 1px rgba(0,0,0,.75)";

/** At the largest sizes the chart and the rack of guns would run into each other on the right-hand edge:
 *  the chart stops at a third of the screen and the rack takes what is left, with room for nine guns. */
function rightEdge(zoom: number) {
  if (document.body.classList.contains("touch-device")) return { chart: prefs.minimapSize / 100 * zoom, gun: 0 };
  const chart = Math.min(prefs.minimapSize / 100 * zoom, Math.max(1, innerHeight * .31 / 200));
  const room = innerHeight - 206 * zoom - (prefs.minimap ? chart * 200 : 0);
  return { chart, gun: Math.max(40, Math.floor((room / (9 * zoom) - (innerHeight > 800 ? 5 : 1)) * 264 / 92)) };
}

export function crosshairCss(scope: string) {
  const { crosshair, crosshairColor: color, crosshairSize: size, crosshairGap: gap, crosshairWidth: width, crosshairOpacity } = prefs;
  const half = `calc(50% - ${width / 2}px)`;
  const bars = crosshair === "cross" || crosshair === "crossdot";
  const dot = crosshair === "dot" || crosshair === "crossdot" || crosshair === "circle";
  const radius = gap + size / 2;
  return `
${scope} .xhair-seg { display:${bars ? "block" : "none"}; background:${color}; box-shadow:${EDGE}; }
${scope} .xhair-v-top, ${scope} .xhair-v-bottom { width:${width}px; height:${size}px; left:${half}; }
${scope} .xhair-h-left, ${scope} .xhair-h-right { height:${width}px; width:${size}px; top:${half}; }
${scope} .xhair-v-top { top:auto; bottom:calc(50% + ${gap}px); }
${scope} .xhair-v-bottom { bottom:auto; top:calc(50% + ${gap}px); }
${scope} .xhair-h-left { left:auto; right:calc(50% + ${gap}px); }
${scope} .xhair-h-right { right:auto; left:calc(50% + ${gap}px); }
${scope} #xhair-dot, ${scope} .xhair-dot { display:${dot ? "block" : "none"}; background:${color}; box-shadow:${EDGE}; width:${width + 1}px; height:${width + 1}px; }
${scope} .xhair-ring { display:${crosshair === "circle" ? "block" : "none"}; position:absolute; left:calc(50% - ${radius}px); top:calc(50% - ${radius}px); width:${radius * 2}px; height:${radius * 2}px; border:${width}px solid ${color}; border-radius:50%; box-shadow:${EDGE},inset ${EDGE}; }
${scope} > * { opacity:${crosshairOpacity / 100}; }`;
}

let watching = false;
export function applyPrefStyles() {
  if (typeof document === "undefined" || !document.body) return;
  let style = document.getElementById("rb-pref-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "rb-pref-style";
    document.head.append(style);
  }
  const xhair = document.getElementById("xhair");
  if (xhair && !xhair.querySelector(".xhair-ring")) {
    const ring = document.createElement("div"); ring.className = "xhair-ring"; xhair.append(ring);
  }
  if (!watching) { watching = true; window.addEventListener("resize", applyPrefStyles); }
  const zoom = prefs.hudScale / 100, fade = prefs.hudOpacity / 100, edge = rightEdge(zoom);
  const usual = innerHeight > 800 ? 101 : innerHeight > 700 ? 76 : 58;
  style.textContent = crosshairCss("#xhair") + `
${prefs.crosshair === "off" ? "#xhair { display:none !important; }" : ""}
#bottom-hud, #center-hud { zoom:${zoom}; }
#bottom-hud, #center-hud, #minimap-canvas { opacity:${fade}; }
${edge.gun && edge.gun < usual ? `#hud #weapon-slots { --w:${edge.gun}px; }` : ""}
${edge.gun && edge.chart > 1 ? `#hud.combat-hud #kill-feed { top:${Math.round(edge.chart * 200 + 36)}px; } #hud.combat-hud #tracker-caption { top:${Math.round(edge.chart * 200 + 6)}px; }` : ""}
#minimap-canvas { zoom:${edge.chart}; ${prefs.minimap ? "" : "display:none !important;"} }
${prefs.hitMarkers ? "" : "#hit-marker { display:none !important; }"}
${prefs.killFeed ? "" : "#kill-feed { display:none !important; }"}
#damage-vignette { filter:opacity(${prefs.damageFlash / 100}); }
#announcer-subtitle { font-size:${12 * prefs.subtitleSize / 100}px !important; }
`;
  document.body.classList.toggle("rb-reduce-motion", !!prefs.reduceMotion);
  document.body.classList.toggle("rb-large-text", !!prefs.largeText);
  const filter = prefs.colorFilter;
  if (filter !== "off") ensureFilters();
  document.documentElement.style.filter = filter === "off" ? "" : filter === "contrast" ? "contrast(1.18) saturate(1.15)" : `url(#rb-${filter})`;
}
