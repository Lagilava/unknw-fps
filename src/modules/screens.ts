// The Armory and Briefing sheets, rebuilt from the markup both entry points share,
// and the first-run coach card.
import { GUNS, GUN_SPECS, type GunType } from "./gun_config";
import { photo } from "./menu_photos";

// ── Armory ──────────────────────────────────────────────────────────────────
const NOTES: Record<GunType, [kind: string, note: string]> = {
  pistol: ["Good all-rounder to begin with", "Quick to aim and quick to reload. Go for heads and it will carry you through the first few waves."],
  rifle: ["Good at any distance", "Easy to control. Hold the trigger, correct your aim as you go, and you can hold a doorway with it."],
  shotgun: ["For very close range", "Kills almost anything within eight metres. Further away it does very little, so let them come to you."],
  sniper: ["For long range", "Hits harder than anything else and zooms right in. It is slow between shots, so try not to miss."],
  smg: ["For close range", "Fires very fast, but the bullets spread out. Get near and keep moving."],
  lmg: ["For holding your ground", "Seventy-five rounds before you have to reload. The reload is slow, so pick a safe moment."],
  dmr: ["For medium to long range", "One strong, accurate shot at a time. Stop, line it up, then fire."],
  akimbo: ["For close range, on the move", "One in each hand and fast to fire. Run past them instead of backing away."],
  flak: ["For crowds, up close", "A shotgun that keeps firing while you hold the trigger. When the room fills up, this empties it."],
};
const ALL = Object.values(GUNS) as GunType[];

function bars(gun: GunType) {
  const stats: [string, (g: GunType) => number, (g: GunType) => string][] = [
    ["Damage", g => GUN_SPECS[g].damage * GUN_SPECS[g].pellets, g => String(Math.round(GUN_SPECS[g].damage * GUN_SPECS[g].pellets))],
    ["Fire rate", g => 1 / GUN_SPECS[g].fireRate, g => `${Math.round(60 / GUN_SPECS[g].fireRate)} rpm`],
    ["Magazine", g => GUN_SPECS[g].magazine, g => String(GUN_SPECS[g].magazine)],
    ["Reload", g => 1 / GUN_SPECS[g].reloadTime, g => `${GUN_SPECS[g].reloadTime.toFixed(1)} s`],
    ["Accuracy", g => 1 / (GUN_SPECS[g].spread + 0.01), g => GUN_SPECS[g].spread < 0.01 ? "Tight" : GUN_SPECS[g].spread < 0.04 ? "Fair" : "Wide"],
  ];
  return stats.map(([label, value, text]) => {
    const max = Math.max(...ALL.map(value));
    const width = Math.max(6, Math.round(Math.sqrt(value(gun) / max) * 100));
    return `<div class="arm-bar"><span>${label}</span><i><em style="width:${width}%"></em></i><b>${text(gun)}</b></div>`;
  }).join("");
}

export function installArmory(panel: HTMLElement | null) {
  const grid = panel?.querySelector<HTMLElement>(".loadout-grid");
  if (!panel || !grid || panel.querySelector(".arm-shell")) return;
  const title = panel.querySelector(".ov-panel-title");
  if (title) title.textContent = "Armory"; // the same name as the ticket that opens it
  const shell = document.createElement("div");
  shell.className = "arm-shell";
  const detail = document.createElement("div");
  detail.className = "arm-detail";
  grid.before(shell);
  shell.append(detail, grid);

  const cards = [...grid.querySelectorAll<HTMLElement>(".loadout-card")];
  const show = (card: HTMLElement) => {
    const gun = card.dataset.loadout as GunType;
    if (!GUN_SPECS[gun]) return;
    for (const other of cards) other.classList.toggle("viewing", other === card);
    const [kind, note] = NOTES[gun];
    detail.innerHTML = `<header><h3>${card.querySelector(".loadout-name")?.textContent || gun}</h3><em>${kind}</em></header>`
      + `<div class="arm-art">${photo(gun)}${gun === GUNS.AKIMBO ? photo(gun) : ""}</div>`
      + `<div class="arm-bars">${bars(gun)}</div>`
      + `<div class="arm-note"><b>${gun === GUNS.PISTOL ? "You start every run with this." : "Comes out of the mystery box, by luck."}</b><p>${note}</p></div>`;
  };
  for (const card of cards) {
    card.insertAdjacentHTML("afterbegin", photo(card.dataset.loadout!));
    card.tabIndex = 0;
    for (const type of ["click", "focus", "pointerenter"]) card.addEventListener(type, () => show(card));
  }
  if (cards[0]) show(cards[0]);
}

// ── Briefing ────────────────────────────────────────────────────────────────
const STEPS = [
  ["Clear the wave", "Destroy every machine. Playing alone, you also have to stand on the relay marker until its upload finishes."],
  ["Spend your XP", "Every kill earns XP, and so does every wave you clear. Spend it on a new gun at the mystery box, on a stronger one at Pack-a-Punch, or on perks at the statue in the square, where you pick the ones you want."],
  ["Survive the blackout", "On every tenth wave the lights go out and you are given a flamethrower. Nothing can hurt you until the lights are back."],
  ["Slow down time", "The show freezes you after every episode. Clear wave 4 and you can turn that on the machines: press G, and for five seconds everything slows down except you. Kills charge it faster."],
  ["Stop when you like", "The game saves itself every time you clear a wave, so a year does not have to be one sitting. If you go down, you can try the same wave again."],
  ["Use what is lying around", "Shoot the gas bottles when machines are next to them, or drop the crane's load on their heads. Soak them with a hydrant or a water tap, then press E on the generator beside it: electricity hits wet machines far harder and jumps between them."],
];
const THREATS = [
  ["warden", "Siege Drone", "A lot of armour. Its mark on the ground follows you, so wait until it stops, then get out. If it flies up, it is about to land on you."],
  ["seraph", "Blink Seraph", "Vanishes, shows itself for a moment, then strikes from behind. When it is gone, turn round and keep moving."],
  ["cherub", "Null Cherub", "Shrinks the safe ground around you. Run when the ground lights up under it: that stops you sprinting and reloading."],
  ["clone", "Cloned Ghost", "Runs, hides and shoots like another player. Get behind something before you reload."],
];
/** Numbered on the plan by renderOverlayScan, in this order. */
const PLACES = [
  ["Mystery box", "Gives you a random gun for XP."],
  ["Pack-a-Punch", "Makes the gun in your hand stronger."],
  ["Exits", "Three ways out to the street, and the statue that sells perks."],
];
const KEYS: [string, string[]][] = [
  ["Move", ["KeyW", "KeyA", "KeyS", "KeyD"]], ["Sprint", ["ShiftLeft"]], ["Jump", ["Space"]], ["Crouch (hold)", ["KeyC"]], ["Slide", ["ShiftLeft", "KeyC"]], ["Roll (with A, D or S)", ["ShiftLeft", "Space"]], ["Fire / aim", ["Left click", "Right click"]],
  ["Reload", ["KeyR"]], ["Use", ["KeyE"]], ["Slow time", ["KeyG"]], ["Look back", ["KeyV"]], ["Change shoulder", ["KeyX"]], ["Pause", ["Esc"]],
];

/** The same on a phone, where there are signs instead of keys (touch_hud.ts). */
const HANDS: [string, string][] = [
  ["Walk", "Left thumb, anywhere on the left side."],
  ["Run", "Push the stick up past its ring. Slide on to the runner and let go, and you keep running."],
  ["Look around", "Drag on the right side. You can also drag while you hold fire."],
  ["Fire", "The lifebuoys, one for each thumb."],
  ["Aim", "The blue sign. Tap it again to stop."],
  ["Jump, crouch, roll, reload", "The green signs. Crouch while you run and you slide."],
  ["Change guns", "Tap the white gun to swap. Tap the yellow one to see them all."],
  ["Use things", "A yellow button comes up when there is something to use."],
  ["Slow time", "The yellow hourglass, once you have cleared wave 4."],
  ["Look behind you", "Hold the arrow beside the pause sign."],
];
const onPhone = () => document.body.classList.contains("touch-device");
const forHands = (text: string) => onPhone() ? text.replace("press G, and", "press the yellow hourglass, and").replace("press E on the generator", "switch on the generator") : text;

export const keyName = (bindings: Record<string, string>, code: string) =>
  (bindings[code] || code).replace(/^(Key|Digit)/, "").replace("ShiftLeft", "Shift");

export function installBriefing(panel: HTMLElement | null, bindings: () => Record<string, string>) {
  if (!panel || panel.querySelector(".br-shell")) return;
  const scan = panel.querySelector<HTMLElement>(".ov-room-scan");
  const shell = document.createElement("div");
  shell.className = "br-shell";
  shell.innerHTML = `<h2>How to play</h2>
    <ul class="br-steps">${STEPS.map(([title, text]) => `<li><b>${title}</b><p>${forHands(text)}</p></li>`).join("")}</ul>
    <div class="br-side"><h3>${onPhone() ? "Your thumbs" : "Keys"}</h3><ul class="br-keys"></ul></div>
    <section class="br-wide"><h3>What comes for you</h3><ul class="br-threats">${THREATS.map(([art, name, text]) =>
      `<li>${photo(art)}<b>${name}</b><p>${text}</p></li>`).join("")}</ul></section>
    <section class="br-wide br-plan"><div><h3>The building</h3><p class="br-you">You are the red arrow.</p><ol>${PLACES.map(([name, text]) => `<li><b>${name}</b><p>${text}</p></li>`).join("")}</ol></div></section>`;
  panel.append(shell);
  if (scan) shell.querySelector(".br-plan")!.prepend(scan);
  const list = shell.querySelector<HTMLElement>(".br-keys")!;
  const sync = () => {
    if (onPhone()) { list.className = "br-hands"; list.innerHTML = HANDS.map(([what, how]) => `<li><b>${what}</b><p>${how}</p></li>`).join(""); return; }
    list.innerHTML = KEYS.map(([label, codes]) => `<li><span>${label}</span><span>${codes.map(code => `<kbd>${keyName(bindings(), code)}</kbd>`).join("")}</span></li>`).join("");
  };
  sync();
  // Rebinding happens in Settings, so redraw each time the sheet opens.
  new MutationObserver(() => { if (panel.classList.contains("active")) sync(); }).observe(panel, { attributes: true, attributeFilter: ["class"] });
}

// ── First-run coach card ────────────────────────────────────────────────────
/** Left off the first-run card, which has to be read mid-fight (slow time is not earned yet). The Briefing lists them all. */
const OBVIOUS = new Set(["Look back", "Jump", "Fire / aim", "Pause", "Slow time"]);
export function showCoach(bindings: Record<string, string>, relaySeconds: number) {
  document.getElementById("mission-help")?.remove(); // the cutscene may have left an empty one
  const el = document.createElement("div");
  el.id = "mission-help";
  el.className = "coach";
  el.setAttribute("role", "status");
  el.innerHTML = `<b>Hold the relay</b><small>Stand on the marker for ${relaySeconds} seconds and keep it clear.</small><ul>${KEYS.filter(([label]) => !OBVIOUS.has(label)).map(([label, codes]) =>
    `<li>${codes.map(code => `<kbd>${keyName(bindings, code)}</kbd>`).join("")}<span>${label}</span></li>`).join("")}</ul>`;
  document.body.append(el);
  setTimeout(() => { el.hidden = true; }, 10000);
}
