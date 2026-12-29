// Every cutscene, the story's and the game's own, to play one at a time or all in a row, without playing the waves between them.
// F9 on the main menu opens it. The menu does not mention it, because the list gives the story away.
import * as juno from "./juno";
import { MEMORIES } from "./lore_data";
import { photo, visitPhoto } from "./menu_photos";
import { escapeHtml as escape } from "./ferry_ui";

/** Plays one of the game's own cutscenes: 1 is the arrival, 10 to 50 the blackouts. */
export type GameScene = (wave: number) => Promise<void>;
interface Entry { at: number; when: string; title: string; photo: string; play(audio: juno.StoryAudio, game: GameScene): Promise<void> }
const inGame = (wave: number, title: string, photo: string): Entry => ({ at: wave, when: `Start of wave ${wave}`, title, photo, play: (_, game) => game(wave) });
/** In the order a player would see them; the two endings where you put the gun down come last. */
const ENTRIES: Entry[] = [
  { at: 0, when: "Before wave 1", title: "The opening", photo: "you", play: audio => { juno.expectPrologue(); return juno.playPrologue(audio); } },
  inGame(1, "The Wardens arrive", "warden"),
  inGame(10, "The power fails", "pistol"),
  inGame(20, "The show switches the lights off", "clone"),
  inGame(30, "Lightning hits the crane", "seraph"),
  inGame(40, "The drones bring the dark", "cherub"),
  inGame(50, "You cut the power", "you"),
  ...MEMORIES.map(({ wave, who, about }): Entry => ({
    at: wave + .5, when: `After wave ${wave}`, title: about || who, photo: visitPhoto(wave),
    play: audio => { juno.expect(wave); return juno.visit(audio, juno.messageFor(wave)!); },
  })),
  { at: 100, when: `After wave ${juno.LAST_WEEK}`, title: "The ending", photo: "adeyemi", play: audio => { juno.expect(juno.LAST_WEEK); return juno.playFinale(audio, () => {}); } },
  { at: 101, when: "If you give up early", title: "Juno is alive", photo: "juno_1", play: audio => juno.playEnding(audio, 20, () => {}) },
  { at: 102, when: "If you give up late", title: "Juno is gone", photo: "nobody", play: audio => juno.playEnding(audio, 36, () => {}) },
].sort((a, b) => a.at - b.at);

/** `ready` says whether the main menu is up and nothing else is going on. */
export function installScenePicker(audio: juno.StoryAudio, ready: () => boolean, game: GameScene) {
  const root = document.createElement("section");
  root.id = "scene-picker"; root.hidden = true;
  root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Cutscenes");
  root.innerHTML = `<header><h2>Cutscenes</h2><button type="button" data-all><kbd>A</kbd>Play all in order</button><button type="button" data-close><kbd>Esc</kbd>Back</button></header>`
    + `<div class="sp-list">${ENTRIES.map((entry, i) => `<button type="button" data-scene="${i}">${photo(entry.photo)}<span><small>${escape(entry.when)}</small><strong>${escape(entry.title)}</strong></span></button>`).join("")}</div>`;
  document.body.append(root);
  const cards = [...root.querySelectorAll<HTMLButtonElement>("[data-scene]")];
  let playing = false, stopped = false;

  const close = () => { root.hidden = true; };
  async function play(from: number, all: boolean) {
    if (playing) return;
    playing = true; stopped = false;
    let at = from;
    root.hidden = true;
    juno.fromList(() => { stopped = true; juno.hush(); });
    try {
      do { await ENTRIES[at].play(audio, game); } while (all && !stopped && ++at < ENTRIES.length);
    } catch (error) { console.warn("Cutscene failed", error); }
    juno.fromList(null);
    playing = false;
    root.hidden = false;
    cards[Math.min(at, cards.length - 1)].focus();
  }

  root.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("button");
    if (!button) return;
    if (button.dataset.scene) void play(+button.dataset.scene, false);
    else if ("all" in button.dataset) void play(0, true);
    else close();
  });
  // While the list or one of its scenes is up, the menu behind must not hear a key: Enter there starts a run.
  window.addEventListener("keydown", event => {
    if (root.hidden && !playing) {
      if (event.code !== "F9" || event.repeat || !ready()) return;
      event.preventDefault(); event.stopPropagation();
      root.hidden = false; cards[0].focus();
      return;
    }
    event.stopPropagation();
    // A game cutscene plays to its end whatever is pressed; Backspace only stops the next one from starting.
    if (playing) { if (event.code === "Backspace") stopped = true; return; }
    const now = cards.indexOf(document.activeElement as HTMLButtonElement);
    const across = getComputedStyle(cards[0].parentElement!).gridTemplateColumns.split(" ").length;
    const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across } as Record<string, number>)[event.code];
    if (step) { event.preventDefault(); cards[Math.max(0, Math.min(cards.length - 1, now + step))].focus(); }
    else if (event.repeat) return;
    else if (event.code === "KeyA") void play(0, true);
    else if (event.code === "Escape" || event.code === "Backspace" || event.code === "F9") { event.preventDefault(); close(); }
  }, true);
}
