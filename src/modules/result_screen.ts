// The end-of-run screen: how far the broadcast got, what it was worth, and the
// reason to go again (the next thing a cleared wave gives back).
import { CHAPTERS, MEMORIES } from "./lore_data";
import { loadCareer } from "./career";

export interface RunResult {
  won: boolean;
  score: number;
  bestScore: number;
  wave: number;
  kills: number;
  accuracy: number;
  shots: number;
  time: string;
}

const VEY = [
  "Oh, that's a shame. Don't go anywhere, Meridian, we've got more of them.",
  "Out already? Send something down to the next one, it really does help.",
  "A brave try from Block 9. The arrears stand, I'm afraid.",
  "You at home will have seen that coming. Stay in. Stay lively.",
];

const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function renderResult(root: HTMLElement | null, run: RunResult) {
  const panel = root?.querySelector<HTMLElement>("#stats-panel");
  if (!root || !panel) return;

  const career = loadCareer();
  const best = career.bestWaveCleared;
  const newBest = run.score > 0 && run.score >= run.bestScore;
  const cleared = Math.max(0, run.wave - 1);
  // Ten waves to a block; the tenth is the blackout.
  const start = Math.floor((run.wave - 1) / 10) * 10 + 1;
  const track = Array.from({ length: 10 }, (_, i) => {
    const wave = start + i;
    const state = wave <= cleared ? "done" : wave === run.wave ? "fell" : "";
    return `<li class="${state}${wave % 10 === 0 ? " dark" : ""}" style="--i:${i}"><b>${wave}</b></li>`;
  }).join("");

  const chapter = CHAPTERS.find(c => c.wave > best);
  const memory = [...MEMORIES].reverse().find(m => m.wave <= best);
  const toGo = chapter ? Math.max(1, chapter.wave - cleared) : 0;

  const tile = (label: string, value: string, extra = "") => `<div class="rs-stat ${extra}"><span>${label}</span><b>${value}</b></div>`;
  panel.innerHTML = `
    <div class="rs-score${newBest ? " record" : ""}">
      <span>${newBest ? "New best score" : "Score"}</span>
      <b>${run.score.toLocaleString()}</b>
      <small>${newBest ? "The Gallery is on its feet." : `Best ${Math.max(run.bestScore, run.score).toLocaleString()}`}</small>
    </div>
    <div class="rs-stats">
      ${tile("Wave reached", String(run.wave))}
      ${tile("Eliminated", String(run.kills))}
      ${tile("Accuracy", `${run.accuracy}%`)}
      ${tile("Shots", String(run.shots))}
      ${tile("Survived", run.time)}
    </div>
    <ol class="rs-track" aria-label="Waves in this block">${track}</ol>
    <div class="rs-story">
      ${chapter ? `<div class="rs-next"><span>Still locked</span><b>${escape(chapter.title)}</b>
        <small>Clear wave ${chapter.wave} to recover it. ${toGo === 1 ? "One more wave than" : `${toGo} more waves than`} this run cleared.</small></div>` : ""}
      ${memory ? `<div class="rs-memory"><span>You still remember</span><p>${escape(memory.line)}</p></div>` : ""}
    </div>`;

  const sub = root.querySelector<HTMLElement>("#state-sub");
  if (sub) sub.textContent = run.won ? "The grid is yours for tonight." : `Lucan Vey: “${VEY[career.runs % VEY.length]}”`;
}

/** Relabels the two buttons once, so both HTML entry points get the same screen. */
export function installResultScreen(root: HTMLElement | null) {
  if (!root || root.querySelector(".rs-tag")) return;
  const tag = document.createElement("div");
  tag.className = "rs-tag";
  tag.innerHTML = "<i></i>Season 32 · broadcast ended";
  root.prepend(tag);
  const label = (id: string, title: string, hint: string) => {
    const button = root.querySelector<HTMLElement>(id);
    if (button) button.innerHTML = `<b>${title}</b><small>${hint}</small>`;
  };
  label("#stateRestartBtn", "Go again", "Space · wave one");
  label("#stateQuitBtn", "Main menu", "Leave the grid");
}
