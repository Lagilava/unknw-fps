// Turns the settings panel into tabs and adds the preference rows. The original
// rows are moved, not rebuilt, so their ids and bindings stay as they were.
import { GRAPHICS_LEVELS, levelName, readGraphics, type GraphicsChoice } from "./graphics_level";
import { PREF_DEFS, DIFFICULTY, prefs, setPref, resetPrefs, onPrefs, crosshairCss, type PrefDef, type PrefTab } from "./player_prefs";

const TABS: PrefTab[] = ["Gameplay", "HUD & Crosshair", "Video", "Audio", "Controls", "Accessibility"];

/** Where each original control lives now. */
const EXISTING: Record<string, PrefTab> = {
  "opt-renderer": "Video", "opt-resscale": "Video", "opt-brightness": "Video",
  "opt-contrast": "Video", "opt-saturation": "Video", "opt-fov": "Video", "opt-aa": "Video", "opt-cinematic": "Video",
  "opt-perf": "Video", "opt-shadows": "Video",
  "opt-vol-music": "Audio", "opt-vol-master": "Audio", "opt-vol-weapons": "Audio", "opt-vol-voices": "Audio",
  "opt-vol-world": "Audio", "opt-mute-blur": "Audio",
  "sens-slider": "Controls", "opt-inverty": "Controls", "opt-toggleads": "Controls",
  "opt-subtitles": "Accessibility", "opt-motion": "Accessibility",
};

function buildRow(def: PrefDef) {
  const row = document.createElement("div");
  row.className = "set-row";
  if (def.on) row.dataset.on = def.on;
  const label = document.createElement("span");
  label.className = "set-label";
  label.textContent = def.label;
  if (def.hint) {
    const hint = document.createElement("span");
    hint.className = "set-hint"; hint.textContent = def.hint; label.append(hint);
  }
  const out = document.createElement("span");
  out.className = "set-val";
  let control: HTMLElement;
  let sync: () => void;
  const options: [string, string][] | undefined = typeof def.def === "boolean" ? [["off", "Off"], ["on", "On"]] : def.options;

  if (options) {
    control = document.createElement("span");
    control.className = "set-choice" + (options.length > 3 ? " set-choice-wrap" : "");
    const current = () => typeof def.def === "boolean" ? (prefs[def.key] ? "on" : "off") : prefs[def.key];
    for (const [value, text] of options) {
      const button = document.createElement("button");
      button.type = "button"; button.dataset.value = value; button.textContent = text;
      button.addEventListener("click", () => { setPref(def.key, typeof def.def === "boolean" ? value === "on" : value); });
      control.append(button);
    }
    sync = () => {
      for (const button of control.querySelectorAll("button")) button.classList.toggle("on", button.dataset.value === current());
      if (def.key === "difficulty") out.textContent = "×" + DIFFICULTY[prefs.difficulty].score;
    };
  } else {
    const input = document.createElement("input");
    input.id = `pref-${def.key}`;
    input.setAttribute("aria-label", def.label);
    if (typeof def.def === "string") {
      input.type = "text"; input.maxLength = 14; input.className = "set-text"; input.autocomplete = "off"; input.spellcheck = false;
      input.addEventListener("change", () => setPref(def.key, input.value.trim() || def.def));
      sync = () => { input.value = prefs[def.key]; };
    } else {
      input.type = "range"; input.min = String(def.min); input.max = String(def.max); input.step = String(def.step);
      input.addEventListener("input", () => setPref(def.key, Number(input.value)));
      sync = () => { input.value = String(prefs[def.key]); out.textContent = prefs[def.key] + (def.unit || ""); };
    }
    control = input;
  }
  control.dataset.pref = def.key;
  row.append(label, control, out);
  onPrefs(key => { if (key === def.key) sync(); });
  sync();
  return row;
}

/** How much picture: Auto or a level. The game saves it and starts again (it listens for `rb-graphics`). */
function graphicsRow(panel: HTMLElement) {
  const row = document.createElement("div"), label = document.createElement("span"), hint = document.createElement("span");
  const choice = document.createElement("span"), out = document.createElement("span");
  row.className = "set-row"; label.className = "set-label"; hint.className = "set-hint"; out.className = "set-val";
  choice.className = "set-choice set-choice-wrap"; choice.id = "opt-graphics";
  label.textContent = "Graphics level"; label.append(hint);
  const sync = () => {
    const now = readGraphics() ?? { choice: "auto", auto: "medium" } as const;
    hint.textContent = now.choice === "auto" ? `Auto picked ${levelName(now.auto)} for this computer. Lower runs smoother, higher looks better.`
      : "Lower runs smoother, higher looks better. Auto picks one for this computer.";
    for (const button of choice.querySelectorAll("button")) button.classList.toggle("on", button.dataset.value === now.choice);
  };
  for (const [value, text] of [["auto", "Auto"], ...GRAPHICS_LEVELS] as [GraphicsChoice, string][]) {
    const button = document.createElement("button");
    button.type = "button"; button.dataset.value = value; button.textContent = text;
    button.addEventListener("click", () => {
      if (readGraphics()?.choice === value) return;
      panel.dispatchEvent(new CustomEvent("rb-graphics", { detail: value })); sync();
    });
    choice.append(button);
  }
  row.append(label, choice, out); sync();
  return row;
}

export function installSettingsTabs(panel: HTMLElement | null) {
  if (!panel || panel.querySelector(".set-tabs")) return;
  const groups = panel.querySelector<HTMLElement>(".set-groups");
  if (!groups) return;

  const bar = document.createElement("div");
  bar.className = "set-tabs";
  bar.setAttribute("role", "tablist");
  const host = document.createElement("div");
  host.className = "set-pages";
  const pages = {} as Record<PrefTab, HTMLElement>;

  const show = (tab: PrefTab) => {
    for (const button of bar.querySelectorAll<HTMLButtonElement>("button")) {
      button.classList.toggle("on", button.dataset.tab === tab);
      button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    }
    for (const name of TABS) pages[name].hidden = name !== tab;
  };

  for (const tab of TABS) {
    const button = document.createElement("button");
    button.type = "button"; button.textContent = tab; button.dataset.tab = tab; button.setAttribute("role", "tab");
    button.addEventListener("click", () => show(tab));
    bar.append(button);
    const page = document.createElement("div");
    page.className = "set-group set-page";
    pages[tab] = page;
    host.append(page);
  }

  pages.Video.append(graphicsRow(panel));
  for (const def of PREF_DEFS) pages[def.tab].append(buildRow(def));
  // Phones: the signs can be dragged to where a thumb wants them (touch_hud.ts opens on this button).
  const move = document.createElement("div");
  move.className = "set-row"; move.dataset.on = "touch";
  move.innerHTML = `<span class="set-label">Move the buttons<span class="set-hint">Drag each one where you want it, and change its size.</span></span><button type="button" class="mp-btn" id="touchPlacesBtn">Move them</button><span class="set-val"></span>`;
  pages.Controls.prepend(move);
  for (const [id, tab] of Object.entries(EXISTING)) {
    const row = panel.querySelector(`#${id}`)?.closest(".set-row");
    if (row) pages[tab].append(row);
    if (row && (id === "sens-slider" || id === "opt-toggleads")) (row as HTMLElement).dataset.on = "mouse";
  }

  const note = document.createElement("p");
  note.className = "set-diff-note";
  const syncNote = () => { note.textContent = DIFFICULTY[prefs.difficulty].note; };
  onPrefs(syncNote); syncNote();
  pages.Gameplay.querySelector('[data-pref="difficulty"]')?.closest(".set-row")?.after(note);

  // Live crosshair preview, drawn by the same CSS the HUD uses.
  const preview = document.createElement("div");
  preview.className = "xhair-preview";
  preview.innerHTML = `<div class="xhair-sample"><div class="xhair-seg xhair-v-top"></div><div class="xhair-seg xhair-v-bottom"></div>`
    + `<div class="xhair-seg xhair-h-left"></div><div class="xhair-seg xhair-h-right"></div><div class="xhair-dot"></div><div class="xhair-ring"></div></div><style></style>`;
  const sheet = preview.querySelector("style")!;
  const sample = preview.querySelector<HTMLElement>(".xhair-sample")!;
  const syncPreview = () => { sheet.textContent = crosshairCss(".xhair-sample"); sample.hidden = prefs.crosshair === "off"; };
  onPrefs(syncPreview); syncPreview();
  pages["HUD & Crosshair"].prepend(preview);

  const bindings = panel.querySelector("#keybinding-list");
  if (bindings) {
    const heading = document.createElement("div");
    heading.className = "set-group-title"; heading.textContent = "Keys"; heading.dataset.on = "mouse";
    const hint = document.createElement("p");
    hint.className = "set-diff-note"; hint.dataset.on = (bindings as HTMLElement).dataset.on = "mouse"; hint.textContent = "Click a key to change it. The mouse looks around, left click fires and right click aims. Esc pauses.";
    pages.Controls.append(heading, hint, bindings);
  }

  groups.replaceWith(bar, host);
  panel.querySelector("#settingsResetBtn")?.addEventListener("click", () => resetPrefs());
  show("Gameplay");
}
