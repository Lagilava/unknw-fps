// Main menu and pause screen: a broadcast frame around the live 3D scene. The
// profile sits top right, the highlighted entry is written large over the scene,
// and the authored nav list becomes a deck of illustrated tiles along the bottom.
// Built in code so both HTML entry points get it; the nav ids are untouched.
import { plate } from "./lore_art";
import { MEMORIES } from "./lore_data";
import { archiveProgress } from "./archive";
import { loadCareer } from "./career";
import { prefs, onPrefs, DIFFICULTY } from "./player_prefs";

export interface RunSnapshot {
  wave: number; score: number; kills: number; accuracy: number; seconds: number;
  health: number; maxHealth: number; weapon: string; ammo: string; objective: string;
  multiplayer: boolean;
}

interface ShellHooks { run: () => RunSnapshot; onMove?: () => void; }

const ENTRIES: Record<string, { label: string; sub: string; art: string; kicker: string; title: string }> = {
  startBtn: { label: "Enter The Grid", sub: "New solo run", art: "grid", kicker: "Season 32 · Live tonight", title: "Enter The Grid" },
  resumeBtn: { label: "Resume", sub: "Back into the broadcast", art: "relay", kicker: "Run held", title: "Resume" },
  restartBtn: { label: "Restart", sub: "Wave one, clean slate", art: "returned", kicker: "Stand down", title: "Restart Run" },
  multiplayerBtn: { label: "Multiplayer", sub: "Co-op or PvP", art: "shadow", kicker: "Peer to peer", title: "Draw Together" },
  intelBtn: { label: "Archive", sub: "Story and people", art: "echo", kicker: "Recovered by the relay", title: "The Archive" },
  loadoutBtn: { label: "Armory", sub: "Weapon profiles", art: "draw", kicker: "Patron supplies", title: "Armory" },
  briefingBtn: { label: "Briefing", sub: "How a run works", art: "architect", kicker: "Mission board", title: "Briefing" },
  settingsBtn: { label: "Settings", sub: "Play, HUD, video", art: "depths", kicker: "Your rules", title: "Settings" },
  quitBtn: { label: "Quit", sub: "Close the session", art: "door", kicker: "The Door", title: "Leaving?" },
  modelEditorBtn: { label: "Model Editor", sub: "Developer tool", art: "clocks", kicker: "Developer tool", title: "Model Editor" },
};
const DESCRIPTIONS: Record<string, string> = {
  startBtn: "Hold Grid 07 wave after wave. Stand on the marker and something of yours gets out.",
  multiplayerBtn: "Co-op waves or PvP free-for-all over a peer-to-peer link.",
  intelBtn: "Voice messages, cue cards, night logs and the people in them.",
  loadoutBtn: "Your sidearm, and what the Patrons can drop into a run.",
  settingsBtn: "Difficulty, HUD and crosshair, video, audio, controls and accessibility.",
};
const ORDER = ["startBtn", "resumeBtn", "restartBtn", "multiplayerBtn", "intelBtn", "loadoutBtn", "briefingBtn", "settingsBtn", "quitBtn", "modelEditorBtn"];

const TRANSMISSIONS = [
  "WREN // You're late. Sorry. Not you.",
  "GALLERY // Send something down. It really does help.",
  "CRADLE HALL // Occupant 32 due turning at 04:00.",
  "JUNO // Ferry job, yeah?",
  "UNKNOWN // Have you eaten?",
  "GALLERY // Flowers have been sent to number 12.",
  "WREN // What colour is your front door? Take your time.",
  "MAINTENANCE // Clock fault logged. Equipment fault. Again.",
];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = "") => {
  const node = document.createElement(tag);
  node.className = cls;
  node.innerHTML = html;
  return node;
};
const escape = (s: string) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function installMenuShell(overlay: HTMLElement | null, hooks: ShellHooks) {
  const left = overlay?.querySelector<HTMLElement>(".ov-left");
  const list = overlay?.querySelector<HTMLElement>(".ov-nav");
  if (!overlay || !left || !list || overlay.querySelector(".mm-feature")) return;

  for (const id of ORDER) {
    const item = document.getElementById(id);
    if (!item) continue;
    const entry = ENTRIES[id];
    const text = item.querySelector(".ov-nav-text");
    if (text) {
      text.textContent = entry.label;
      if (!item.querySelector(".ov-nav-sub")) text.after(el("span", "ov-nav-sub", entry.sub));
    }
    if (!item.querySelector(".mm-tile-art")) item.prepend(el("span", "mm-tile-art", plate(entry.art, "")));
    item.setAttribute("aria-label", entry.label);
    item.removeAttribute("title");
    if (DESCRIPTIONS[id]) item.dataset.desc = DESCRIPTIONS[id];
    list.append(item);
  }
  const eyebrow = overlay.querySelector(".ov-eyebrow");
  if (eyebrow) eyebrow.textContent = "Breach Systems presents";
  const tagline = overlay.querySelector(".ov-tagline");
  if (tagline) tagline.textContent = "She thinks you got a job on the ferries.";

  overlay.prepend(el("div", "mm-backdrop"));

  const head = el("div", "mm-head");
  const dossier = el("div", "mm-dossier");
  const logo = overlay.querySelector(".ov-logo");
  if (logo) head.append(logo);
  head.append(dossier);
  const hero = el("div", "mm-hero");
  const feature = el("section", "mm-feature", `<div class="mm-kicker"></div><h2></h2><div class="mm-desc"></div><dl class="mm-stats"></dl>`);
  const desc = document.getElementById("halo-desc");
  if (desc) feature.querySelector(".mm-desc")!.append(desc);
  const pause = el("section", "mm-pause");
  hero.append(feature, pause);
  const chyron = el("div", "mm-chyron", `<span class="mm-live">Live</span><span class="mm-channel">Gallery feed · Grid 07</span><div class="mm-ticker"><span></span></div><span class="mm-time"></span>`);
  left.append(head, hero, list, chyron);
  const ticker = chyron.querySelector<HTMLElement>(".mm-ticker")!;
  const top = chyron;

  const stats = (rows: [string, string | number][]) => rows.map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(String(v))}</dd></div>`).join("");
  const syncFeature = () => {
    const active = list.querySelector<HTMLElement>(".ov-nav-item.active-nav");
    const entry = ENTRIES[active?.id || "startBtn"] || ENTRIES.startBtn;
    feature.querySelector(".mm-kicker")!.textContent = entry.kicker;
    feature.querySelector("h2")!.textContent = entry.title;
    const career = loadCareer();
    const progress = archiveProgress();
    let rows: [string, string | number][] = [];
    if (active?.id === "startBtn" || !active) rows = [["Difficulty", prefs.difficulty], ["Best wave cleared", career.bestWaveCleared || "—"], ["Blackouts survived", career.blackouts]];
    else if (active.id === "intelBtn") rows = [["Recovered", `${progress.open} of ${progress.total}`], [progress.unread ? "Unread" : "Latest", progress.latest.title], ["Next", progress.next ? `Wave ${progress.next.wave}` : "All recovered"]];
    else if (active.id === "settingsBtn") rows = [["Difficulty", prefs.difficulty], ["Score", "×" + DIFFICULTY[prefs.difficulty].score]];
    feature.querySelector(".mm-stats")!.innerHTML = stats(rows);
  };

  const syncDossier = () => {
    const career = loadCareer();
    const progress = archiveProgress();
    dossier.innerHTML = `<div class="mm-id"><span>Intake 32</span><strong>${escape(prefs.callsign)}</strong></div><dl>`
      + stats([["Runs", career.runs], ["Kills", career.kills], ["Best wave", career.bestWaveCleared], ["Memory", `${Math.round(progress.open / progress.total * 100)}%`]])
      + `</dl><div class="mm-meter"><i style="width:${progress.open / progress.total * 100}%"></i></div>`;
  };

  // ── Pause ────────────────────────────────────────────────────────────────
  // The quick sliders drive the real settings inputs, so there is one source of truth.
  const QUICK: [string, string][] = [["sens-slider", "Sensitivity"], ["opt-vol-master", "Master volume"], ["opt-vol-music", "Music"], ["opt-fov", "Field of view"]];
  const syncPause = () => {
    const run = hooks.run();
    const career = loadCareer();
    const memory = [...MEMORIES].reverse().find(m => m.wave <= career.bestWaveCleared);
    pause.innerHTML = `<div class="mm-kicker">${run.multiplayer ? "Match continues while you are here" : "Broadcast held"}</div><h2>Wave ${run.wave}</h2>`
      + `<p class="mm-objective">${escape(run.objective)}</p>`
      + `<div class="mm-health"><i style="width:${Math.max(0, Math.min(100, run.health / Math.max(1, run.maxHealth) * 100))}%"></i><span>${Math.ceil(run.health)} / ${run.maxHealth} HP</span></div>`
      + `<dl class="mm-stats">${stats([["Score", run.score.toLocaleString()], ["Kills", run.kills], ["Accuracy", run.accuracy + "%"], ["Time", clock(run.seconds)], [run.weapon, run.ammo], ["Difficulty", run.multiplayer ? "standard" : prefs.difficulty]])}</dl>`
      + `<div class="mm-quick"></div>`
      + (memory ? `<blockquote><span>Last memory recovered</span>${escape(memory.line)}</blockquote>` : "");
    const quick = pause.querySelector(".mm-quick")!;
    for (const [id, label] of QUICK) {
      const source = document.getElementById(id) as HTMLInputElement | null;
      if (!source) continue;
      const row = el("label", "", `<span>${label}</span>`);
      const input = source.cloneNode() as HTMLInputElement;
      input.removeAttribute("id");
      input.value = source.value;
      input.addEventListener("input", () => { source.value = input.value; source.dispatchEvent(new Event("input")); });
      row.append(input);
      quick.append(row);
    }
  };

  let line = Math.floor(Math.random() * TRANSMISSIONS.length);
  const nextLine = () => {
    const span = ticker.querySelector("span")!;
    span.textContent = TRANSMISSIONS[line++ % TRANSMISSIONS.length];
    span.style.animation = "none"; void span.offsetWidth; span.style.animation = "";
  };
  nextLine();
  const visible = () => !overlay.classList.contains("hidden");
  window.setInterval(() => { if (visible()) nextLine(); }, 6500);
  window.setInterval(() => {
    if (!visible()) return;
    top.querySelector(".mm-time")!.textContent = new Date().toLocaleTimeString("en-GB", { hour12: false });
  }, 1000);

  const syncAll = () => {
    syncFeature(); syncDossier();
    const paused = overlay.dataset.mode === "pause";
    if (tagline) tagline.textContent = paused ? "Paused" : "She thinks you got a job on the ferries.";
    const quit = document.querySelector("#quitBtn .ov-nav-text");
    if (quit) quit.textContent = paused ? "Quit To Menu" : "Quit";
    if (paused && visible()) syncPause();
  };

  new MutationObserver(syncFeature).observe(list, { subtree: true, attributes: true, attributeFilter: ["class"] });
  // Opening or closing the menu, or switching main/pause, re-reads everything.
  new MutationObserver(syncAll).observe(overlay, { attributes: true, attributeFilter: ["class", "data-mode", "data-panel"] });
  window.addEventListener("rb:career", syncAll);
  onPrefs(() => { syncFeature(); syncDossier(); });
  syncAll();

  dossier.setAttribute("role", "button");
  dossier.tabIndex = 0;
  dossier.addEventListener("click", () => { hooks.onMove?.(); document.getElementById("intelBtn")?.click(); });
}

// ── In-run memory transmission ──────────────────────────────────────────────
let toastTimer = 0;
export function showMemoryToast(wave: number) {
  if (!prefs.storyToasts) return;
  const memory = MEMORIES.find(m => m.wave === wave);
  if (!memory) return;
  let toast = document.getElementById("rb-memory");
  if (!toast) {
    toast = el("div", ""); toast.id = "rb-memory"; toast.setAttribute("role", "status");
    document.body.append(toast);
  }
  toast.innerHTML = `<span>Memory recovered · Wave ${wave}</span><p>${escape(memory.line)}</p>`;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast!.classList.remove("show"), 7000);
}
