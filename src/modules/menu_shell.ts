// Main menu and pause screen. The menu hangs on the painted bow of a ferry: the job you told Juno
// you had. The nav list is a rack of card tickets, the highlighted one is printed in full over the
// live scene, and your profile is the staff pass that goes with the lie.
// Built in code so both HTML entry points get it; the nav ids are untouched.
import { photo, visitPhoto } from "./menu_photos";
import { MEMORIES } from "./lore_data";
import { archiveProgress } from "./archive";
import { loadCareer } from "./career";
import { latestSave } from "./save_game";
import { savedWhen, savePhoto } from "./save_screen";
import { prefs, onPrefs, DIFFICULTY } from "./player_prefs";
import { LAST_WEEK } from "./juno";
import { bow, punchCard, escapeHtml as escape } from "./ferry_ui";

export interface RunSnapshot {
  wave: number; score: number; kills: number; accuracy: number; seconds: number;
  health: number; maxHealth: number; weapon: string; ammo: string; objective: string;
  multiplayer: boolean;
}

interface ShellHooks { run: () => RunSnapshot; onMove?: () => void; /** Is there a replay to watch from the pause screen? */ replays?: () => boolean; }

/** `stock` is the card colour; the screen a ticket opens is printed on the same card. */
const ENTRIES: Record<string, { label: string; sub: string; stock: string; desc: string; photo?: string }> = {
  continueBtn: { label: "Continue", sub: "", stock: "yellow", desc: "Carry on from your last save, with everything you had." },
  startBtn: { label: "Enter the Grid", sub: "Alone", stock: "yellow", photo: "juno_1", desc: "One wave is one week. Last all 52 and the show pays the rent." },
  resumeBtn: { label: "Resume", sub: "Back in", stock: "yellow", desc: "Go back to where you were standing." },
  restartBtn: { label: "Restart", sub: "Wave one", stock: "white", desc: "Start again from the first wave. Your last save is kept." },
  savesBtn: { label: "Load a game", sub: "Saves", stock: "blue", desc: "Every run you have kept. The game also saves itself each time you clear a wave." },
  replaysBtn: { label: "Watch a replay", sub: "This week", stock: "green", desc: "This week so far, or the ones before it, seen through your own eyes. V looks behind you." },
  multiplayerBtn: { label: "Multiplayer", sub: "With friends", stock: "orange", photo: "clone", desc: "Fight the waves together, or each other. One of you hosts, the rest type in the code." },
  intelBtn: { label: "Archive", sub: "Story", stock: "pink", photo: "vey", desc: "Voice messages, letters and logs, and the people in them." },
  loadoutBtn: { label: "Armory", sub: "Weapons", stock: "green", photo: "rifle", desc: "The pistol you start with, and the guns the mystery box can give you." },
  briefingBtn: { label: "Briefing", sub: "How to play", stock: "white", photo: "warden", desc: "How a run goes, what comes for you, and the keys." },
  settingsBtn: { label: "Settings", sub: "Options", stock: "blue", desc: "Difficulty, HUD and crosshair, video, audio, controls and accessibility." },
  quitBtn: { label: "Quit", sub: "", stock: "white", desc: "Close the game." },
};
const ORDER = Object.keys(ENTRIES);
const TAGLINE = "She thinks you got a job on the ferries.";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = "") => {
  const node = document.createElement(tag);
  node.className = cls;
  node.innerHTML = html;
  return node;
};
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const facts = (rows: [string, string | number][]) => rows.map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`).join("");

export function installMenuShell(overlay: HTMLElement | null, hooks: ShellHooks) {
  const left = overlay?.querySelector<HTMLElement>(".ov-left");
  const list = overlay?.querySelector<HTMLElement>(".ov-nav");
  if (!overlay || !left || !list || overlay.querySelector(".mm-ticket")) return;

  for (const id of ORDER) {
    const item = document.getElementById(id);
    if (!item) continue;
    const entry = ENTRIES[id];
    const text = item.querySelector(".ov-nav-text");
    if (text) {
      text.textContent = entry.label;
      if (!item.querySelector(".ov-nav-sub")) text.after(el("span", "ov-nav-sub", entry.sub));
    }
    item.dataset.stock = entry.stock;
    item.dataset.desc = entry.desc;
    item.setAttribute("aria-label", entry.label);
    item.removeAttribute("title");
    list.append(item);
  }
  const tagline = overlay.querySelector(".ov-tagline");

  overlay.prepend(el("div", "mm-shade"), el("div", "mm-bow", bow()));

  const pass = el("button", "mm-pass");
  pass.type = "button";
  const ticket = el("section", "mm-ticket", `<div class="mm-serial" aria-hidden="true">032</div><div class="mm-face"><h2></h2><div class="mm-desc"></div><dl class="mm-facts"></dl><button type="button" class="mm-go"></button></div><div class="mm-over" aria-hidden="true"></div>`);
  const desc = document.getElementById("halo-desc");
  if (desc) ticket.querySelector(".mm-desc")!.append(desc);
  // On a phone the ticket itself is the button (menu_halo.css, "PHONES").
  ticket.addEventListener("click", () => list.querySelector<HTMLElement>(".ov-nav-item.active-nav")?.click());
  const pause = el("section", "mm-pause");
  left.append(pass, ticket, pause);

  // Continue only exists while there is something to continue, and then it is the big one.
  const syncSaves = () => {
    const save = latestSave(), paused = overlay.dataset.mode === "pause";
    for (const [id, shown] of [["continueBtn", !!save && !paused], ["savesBtn", !!save || paused], ["replaysBtn", paused && !!hooks.replays?.()]] as const) {
      const item = document.getElementById(id);
      if (item && item.classList.contains("hidden-menu") === shown) item.classList.toggle("hidden-menu", !shown);
    }
    list.classList.toggle("has-save", !!save && !paused);
    const text = (selector: string, value: string) => { const node = list.querySelector(selector); if (node && node.textContent !== value) node.textContent = value; };
    text("#continueBtn .ov-nav-sub", save ? `Wave ${save.cleared + 1}` : "");
    text("#startBtn .ov-nav-text", save ? "New game" : ENTRIES.startBtn.label);
    text("#startBtn .ov-nav-sub", save ? "Wave one" : ENTRIES.startBtn.sub);
    text("#savesBtn .ov-nav-text", paused ? "Save or load" : ENTRIES.savesBtn.label);
  };

  const syncTicket = () => {
    const active = list.querySelector<HTMLElement>(".ov-nav-item.active-nav");
    const id = active?.id || "startBtn";
    const entry = ENTRIES[id] || ENTRIES.startBtn;
    ticket.dataset.stock = entry.stock;
    const save = id === "continueBtn" || id === "startBtn" ? latestSave() : null;
    ticket.querySelector("h2")!.textContent = id === "startBtn" && save ? "New game" : entry.label;
    ticket.querySelector(".mm-go")!.textContent = id === "continueBtn" ? "Carry on" : id === "startBtn" ? "Start" : "Open";
    const over = ticket.querySelector<HTMLElement>(".mm-over")!;
    const print = id === "continueBtn" && save ? savePhoto(save) : entry.photo;
    if (over.dataset.of !== id + print) { over.dataset.of = id + print; over.innerHTML = print ? photo(print) : entry.label[0]; }
    if (desc) desc.textContent = entry.desc;
    let rows: [string, string | number][] = [];
    if (id === "continueBtn" && save) {
      rows = [["Wave", `${save.cleared + 1} of ${LAST_WEEK}`], ["Score", save.score.toLocaleString()], ["Saved", savedWhen(save.at)]];
    } else if (id === "startBtn") {
      const career = loadCareer();
      rows = [["Difficulty", prefs.difficulty], ["Best wave cleared", career.bestWaveCleared || "None yet"]];
    } else if (id === "intelBtn") {
      const progress = archiveProgress();
      rows = [["Recovered", `${progress.open} of ${progress.total}`], [progress.unread ? "Not read yet" : "Latest", progress.latest.title]];
    } else if (id === "settingsBtn") rows = [["Difficulty", prefs.difficulty], ["Score", "×" + DIFFICULTY[prefs.difficulty].score]];
    ticket.querySelector(".mm-facts")!.innerHTML = facts(rows);
  };

  const syncPass = () => {
    const career = loadCareer();
    pass.setAttribute("aria-label", `Staff pass, ${prefs.callsign}. Open the archive`);
    pass.innerHTML = `<span class="mm-photo">${photo("you")}</span><span class="mm-id"><small>Ferry staff pass</small><strong>${escape(prefs.callsign)}</strong><span>Deckhand, nights</span></span>`
      + `<span class="mm-tally"><span><b>${career.runs}</b> runs</span><span><b>${career.kills}</b> kills</span></span>`;
  };

  // ── Pause ────────────────────────────────────────────────────────────────
  // The quick sliders drive the real settings inputs, so there is one source of truth.
  const touch = () => document.body.classList.contains("touch-device");
  const QUICK = (): [string, string][] => [touch() ? ["pref-touchSens", "Look speed"] : ["sens-slider", "Mouse sensitivity"], ["opt-vol-master", "Volume"], ["opt-vol-music", "Music"], ["opt-fov", "Field of view"]];
  const syncPause = () => {
    const run = hooks.run();
    const memory = [...MEMORIES].reverse().find(m => m.wave <= loadCareer().bestWaveCleared);
    pause.innerHTML = `<header><h2>Wave ${run.wave}</h2><p>${run.multiplayer ? "The match carries on while you are here." : escape(run.objective)}</p></header>`
      + punchCard(run.wave, run.wave - 1)
      + `<dl class="mm-facts">${facts([["Health", `${Math.ceil(run.health)} of ${run.maxHealth}`], [run.weapon, run.ammo], ["Score", run.score.toLocaleString()], ["Kills", run.kills], ["Accuracy", run.accuracy + "%"], ["Time", clock(run.seconds)]])}</dl>`
      + `<div class="mm-quick"></div>`
      + (memory ? `<blockquote><p>${escape(memory.short)}</p><cite>${escape(memory.who)}</cite></blockquote>` : "");
    const quick = pause.querySelector(".mm-quick")!;
    for (const [id, label] of QUICK()) {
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

  // The quit sheet carries Juno as you last saw her.
  const quitPanel = document.getElementById("quitPanel");
  const quitPhoto = el("div", "quit-photo");
  quitPanel?.append(quitPhoto);
  const syncQuit = () => {
    const seen = MEMORIES.filter(m => m.wave <= loadCareer().bestWaveCleared).pop();
    quitPhoto.innerHTML = photo(visitPhoto(seen?.wave ?? 1), "Juno");
  };

  const visible = () => !overlay.classList.contains("hidden");
  const syncAll = () => {
    syncSaves(); syncTicket(); syncPass(); syncQuit();
    const paused = overlay.dataset.mode === "pause";
    if (tagline) tagline.textContent = paused ? "Paused" : TAGLINE;
    const quit = document.querySelector("#quitBtn .ov-nav-text");
    if (quit) quit.textContent = paused ? "Quit to menu" : "Quit";
    if (paused && visible()) syncPause();
  };

  new MutationObserver(syncTicket).observe(list, { subtree: true, attributes: true, attributeFilter: ["class"] });
  // Opening or closing the menu, or switching main/pause, re-reads everything.
  new MutationObserver(syncAll).observe(overlay, { attributes: true, attributeFilter: ["class", "data-mode", "data-panel"] });
  window.addEventListener("rb:career", syncAll);
  window.addEventListener("rb:saves", syncAll);
  onPrefs(() => { syncTicket(); syncPass(); });
  syncAll();
  pass.addEventListener("click", () => { hooks.onMove?.(); document.getElementById("intelBtn")?.click(); });
}
