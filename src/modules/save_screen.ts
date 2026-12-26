// The Saves sheet: every save as a ticket stub, with what you can do with it. Also the short
// descriptions of a save that the menu and the pause screen print.
import { LAST_WEEK, messageFor } from "./juno";
import { photo, visitPhoto } from "./menu_photos";
import { escapeHtml as escape } from "./ferry_ui";
import { SLOTS, deleteSave, loadSaves, saveTo, type SavedRun, type SlotId } from "./save_game";

interface Hooks {
  /** The checkpoint of the run being played, or null when there is nothing to save. */
  current: () => SavedRun | null;
  paused: () => boolean;
  multiplayer: () => boolean;
  gunName: (gun: string) => string;
  load: (save: SavedRun) => void;
}

/** Whoever came to the window last before this save. */
export function savePhoto(save: SavedRun) {
  for (let wave = save.cleared; wave > 0; wave--) if (messageFor(wave)) return visitPhoto(wave);
  return "you";
}

export function savedWhen(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000), date = new Date(at), today = new Date(now);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  return `${date.toLocaleDateString([], { day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" })}, ${time}`;
}

export function playTime(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function installSaveScreen(panel: HTMLElement | null, hooks: Hooks) {
  if (!panel || panel.querySelector(".sv-list")) return;
  const title = panel.querySelector(".ov-panel-title");
  const note = document.createElement("p"), list = document.createElement("ul"), status = document.createElement("p");
  note.className = "sv-note";
  list.className = "sv-list";
  status.className = "sv-status";
  status.setAttribute("role", "status");
  panel.append(note, list, status);
  let asked = ""; // the button waiting for a second press

  const draw = () => {
    const saves = loadSaves(), paused = hooks.paused(), online = hooks.multiplayer(), current = online ? null : hooks.current();
    if (title) title.textContent = paused ? "Save or load" : "Load a game";
    note.textContent = online ? "Only games you play alone can be saved or loaded."
      : !paused ? "The game saves itself every time you clear a wave. Loading puts you at the start of the next one."
      : current ? `A save takes you back to the start of wave ${current.cleared + 1}, with what you had then.`
      : "Clear this wave first. Then there is something to save.";
    list.innerHTML = SLOTS.map(({ id, name, manual }) => {
      const save = saves[id];
      if (!save && !manual) return "";
      const button = (act: string, label: string, sure: string, off = false) => {
        const key = `${act}:${id}`;
        return `<button type="button" data-act="${key}"${off ? " disabled" : ""}${asked === key ? " data-sure" : ""} aria-label="${asked === key ? sure : label}, ${name}">${asked === key ? sure : label}</button>`;
      };
      const facts: [string, string | number][] = save ? [["Score", save.score.toLocaleString()], ["Kills", save.kills], ["Gun", hooks.gunName(save.gun)], ["Played", playTime(save.seconds)]] : [];
      return `<li class="${save ? "" : "empty"}">${save ? photo(savePhoto(save)) : `<span class="photo"></span>`}`
        + `<div class="sv-what"><small>${name}${save ? `, ${escape(savedWhen(save.at))}` : ""}</small><b>${save ? `Wave ${save.cleared + 1} <i>of ${LAST_WEEK}</i>` : "Empty"}</b></div>`
        + `<dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join("")}</dl>`
        + `<div class="sv-do">${save ? button("load", "Load", paused ? "Leave this run?" : "", online) : ""}`
        + `${manual && paused ? button("save", "Save here", "Replace it?", !current) : ""}`
        + `${save ? button("delete", "Delete", "Delete it?") : ""}</div></li>`;
    }).join("");
  };

  list.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
    if (!button) return;
    const key = button.dataset.act!, [act, id] = key.split(":") as [string, SlotId], save = loadSaves()[id];
    status.textContent = "";
    // Anything that loses something is pressed twice.
    const costs = act === "delete" || (act === "save" ? !!save : hooks.paused());
    if (costs && asked !== key) asked = key;
    else {
      asked = "";
      if (act === "load" && save) { hooks.load(save); return; }
      if (act === "delete") status.textContent = deleteSave(id) ? "Deleted." : "Your browser would not change the save.";
      const current = hooks.current();
      if (act === "save" && current) status.textContent = saveTo(id, current) ? "Saved." : "Your browser would not keep the save. Its storage may be full or blocked.";
    }
    draw();
    list.querySelector<HTMLElement>(`[data-act="${key}"]`)?.focus();
  });

  new MutationObserver(() => {
    if (!panel.classList.contains("active")) return;
    asked = status.textContent = "";
    draw();
  }).observe(panel, { attributes: true, attributeFilter: ["class"] });
  draw();
}
