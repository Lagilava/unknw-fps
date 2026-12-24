// The end-of-run screen. The water has closed over you (menu_halo.css draws it); the run is
// printed on a card: how far you got, what it cost outside, and what the next wave gives back.
import { CHAPTERS, MEMORIES } from "./lore_data";
import { loadCareer } from "./career";
import { junoAge } from "./juno";
import { punchCard, escapeHtml as escape } from "./ferry_ui";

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
  "Isn't that a shame. Same time next week.",
  "Don't worry, love. The family's been paid for what you managed.",
  "Lovely effort from Block 9. You're looking ever so well.",
  "Chin up. Somebody at home is very proud of you.",
];

export function renderResult(root: HTMLElement | null, run: RunResult) {
  const panel = root?.querySelector<HTMLElement>("#stats-panel");
  if (!root || !panel) return;

  const career = loadCareer();
  const best = career.bestWaveCleared;
  const newBest = run.score > 0 && run.score >= run.bestScore;
  const cleared = Math.max(0, run.wave - 1);
  const chapter = CHAPTERS.find(c => c.wave > best);
  const memory = [...MEMORIES].reverse().find(m => m.wave <= best);
  const outside = cleared ? `${cleared * 3} years gone outside. Juno is ${junoAge(cleared)}.` : `No time gone outside. Juno is ${junoAge(0)}.`;

  const facts: [string, string | number][] = [["Wave", run.wave], ["Kills", run.kills], ["Accuracy", `${run.accuracy}%`], ["Shots", run.shots], ["Time", run.time]];
  panel.innerHTML = `
    <div class="rs-score${newBest ? " record" : ""}"><b>${run.score.toLocaleString()}</b><span>${newBest ? "New best score" : `Best ${Math.max(run.bestScore, run.score).toLocaleString()}`}</span></div>
    ${punchCard(run.wave, cleared, !run.won)}
    <dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>
    <h3>${outside}</h3>
    <div class="rs-story">
      ${memory ? `<p><q>${escape(memory.short)}</q> ${escape(memory.who)}</p>` : ""}
      ${chapter ? `<p>Clear wave ${chapter.wave} to recover <b>${escape(chapter.title)}</b>.</p>` : ""}
    </div>`;

  const sub = root.querySelector<HTMLElement>("#state-sub");
  if (sub) sub.textContent = run.won ? "The grid is yours for tonight." : `Lucan Vey: “${VEY[career.runs % VEY.length]}”`;
}

/** Relabels the two buttons once, so both HTML entry points get the same screen. */
export function installResultScreen(root: HTMLElement | null) {
  if (!root || root.dataset.built) return;
  root.dataset.built = "1";
  const label = (id: string, title: string, hint: string) => {
    const button = root.querySelector<HTMLElement>(id);
    if (button) button.innerHTML = `<b>${title}</b><small>${hint}</small>`;
  };
  label("#stateRestartBtn", "Go again", "Space, from wave one");
  label("#stateQuitBtn", "Main menu", "Leave the grid");
}
