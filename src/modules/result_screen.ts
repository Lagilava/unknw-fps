// The end-of-run screen. The water has closed over you (menu_halo.css draws it); the run is
// printed on a card: how far you got, what it cost at home, and what the next wave gives back.
import { CHAPTERS, MEMORIES } from "./lore_data";
import { loadCareer } from "./career";
import { LAST_WEEK } from "./juno";
import VEY from "./vey_lines";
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
  /** What Vey said as you went down, if he spoke. */
  lastWords?: string;
  /** The wave the last save goes back to, if there is one. */
  retryWave?: number;
  /** A replay of this week can be watched. */
  replay?: boolean;
}


export function renderResult(root: HTMLElement | null, run: RunResult) {
  const panel = root?.querySelector<HTMLElement>("#stats-panel");
  if (!root || !panel) return;

  const onPhone = document.body.classList.contains("touch-device");
  const career = loadCareer();
  const best = career.bestWaveCleared;
  const newBest = run.score > 0 && run.score >= run.bestScore;
  const cleared = run.won ? run.wave : Math.max(0, run.wave - 1);
  const chapter = CHAPTERS.find(c => c.wave > best);
  const memory = [...MEMORIES].reverse().find(m => m.wave <= best);
  const outside = run.won ? "You lasted the whole year. The rent was paid." : cleared ? `You lasted ${cleared === 1 ? "one week" : `${cleared} weeks`} of ${LAST_WEEK}.` : `You didn't last the first week. There are ${LAST_WEEK}.`;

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

  const retry = root.querySelector<HTMLElement>("#stateRetryBtn"), again = root.querySelector("#stateRestartBtn small");
  if (retry) {
    retry.classList.toggle("hidden", !run.retryWave);
    retry.innerHTML = `<b>Try wave ${run.retryWave} again</b><small>${onPhone ? "From" : "Space, from"} your last save</small>`;
  }
  if (again) again.textContent = run.retryWave || onPhone ? "From wave one" : "Space, from wave one";
  root.querySelector<HTMLElement>("#stateReplayBtn")?.classList.toggle("hidden", !run.replay);

  const sub = root.querySelector<HTMLElement>("#state-sub");
  if (sub) sub.textContent = run.won ? "Fifty-two weeks. Nobody has ever done that before." : `Lucan Vey: “${run.lastWords || VEY.death[career.runs % VEY.death.length]}”`;
}

/** Relabels the two buttons and adds the one that goes back to the last save, so both HTML entry points get the same screen. */
export function installResultScreen(root: HTMLElement | null) {
  if (!root || root.dataset.built) return;
  root.dataset.built = "1";
  const retry = document.createElement("button");
  retry.id = "stateRetryBtn";
  retry.type = "button";
  retry.className = "state-action-btn hidden";
  root.querySelector("#stateRestartBtn")?.before(retry);
  // Watch the week you went under, from your own eyes.
  const replay = document.createElement("button");
  replay.id = "stateReplayBtn";
  replay.type = "button";
  replay.className = "state-action-btn hidden";
  replay.innerHTML = `<b>Watch the replay</b><small>How this week went</small>`;
  root.querySelector("#stateQuitBtn")?.before(replay);
  const label = (id: string, title: string, hint: string) => {
    const button = root.querySelector<HTMLElement>(id);
    if (button) button.innerHTML = `<b>${title}</b><small>${hint}</small>`;
  };
  label("#stateRestartBtn", "Go again", "Space, from wave one");
  label("#stateQuitBtn", "Main menu", "Leave the grid");
}
