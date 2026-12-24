// The Armory and Briefing sheets, rebuilt from the markup both entry points share,
// and the first-run coach card.
import { GUNS, GUN_SPECS, type GunType } from "./gun_config";
import { portrait } from "./lore_art";

// ── Armory ──────────────────────────────────────────────────────────────────
// Side-on silhouettes on a 200 x 80 board, muzzle to the right.
const SHAPES: Record<GunType, string> = {
  pistol: "M52 24H140V40H104L100 46H92L84 70H66L74 40H52Z",
  rifle: "M14 34L44 30H70V24H132V30H150V33H188V39H150V44H120L126 68H112L104 44H90L84 62H74L76 44H46L14 54Z",
  shotgun: "M12 36L50 30H118V26H188V34H118V36H180V44H118V46H86L76 62H64L70 46H50L12 56Z",
  sniper: "M10 36L46 34H62V30H76V18H128V30H118V34H140V36H194V41H140V44H108V54H96V44H80L72 62H60L64 46H46L10 56Z",
  smg: "M46 30H62V26H140V32H158V38H140V44H116V70H104V44H92L84 62H72L76 44H62L46 40Z",
  lmg: "M10 32L44 30H66V22H134V28H192V36H168L178 58H172L162 36H134V44H122V68H92V44H82L74 62H62L66 44H44L10 52Z",
  dmr: "M12 34L48 32H68V28H84V20H118V28H136V32H190V39H136V44H112L116 60H102L98 44H84L76 62H64L68 44H48L12 54Z",
  akimbo: "M22 14H92V28H66L60 34L52 56H38L46 28H22ZM108 38H178V52H152L146 58L138 78H124L132 52H108Z",
  flak: "M12 34L46 30H72V24H150V28H182V46H150V42H128C132 56 124 66 108 66C92 66 86 56 90 44H82L74 64H62L68 44H46L12 56Z",
};
const NOTES: Record<GunType, string> = {
  pistol: "What you walk in with. Snappy and honest; aim for heads and it carries the first few waves.",
  rifle: "Forgiving at every distance. Correct your aim mid-burst and hold a doorway without committing.",
  shotgun: "Ends almost anything inside eight metres. A bad reload at mid range is how you go down.",
  sniper: "One shot, one drone. Every miss is a long window the other side owns.",
  smg: "A hose for close work. The spread opens fast, so get near and stay moving.",
  lmg: "Seventy-five rounds before you have to think. Slow to reload, so pick the moment.",
  dmr: "Deliberate and punchy. Rewards the player who stops to line one up.",
  akimbo: "Two machine pistols. Run past them, not away from them.",
  flak: "Automatic scatter. When the room fills up, this empties it.",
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

const silhouette = (gun: GunType) => `<svg viewBox="0 0 200 80" aria-hidden="true"><path d="${SHAPES[gun]}"/></svg>`;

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
  shell.append(grid, detail);

  const cards = [...grid.querySelectorAll<HTMLElement>(".loadout-card")];
  const show = (card: HTMLElement) => {
    const gun = card.dataset.loadout as GunType;
    if (!GUN_SPECS[gun]) return;
    for (const other of cards) other.classList.toggle("viewing", other === card);
    const starter = gun === GUNS.PISTOL;
    detail.innerHTML = `<span class="arm-from ${starter ? "starter" : ""}">${starter ? "You start with this" : "Found in the mystery box"}</span>`
      + `<h3>${card.querySelector(".loadout-name")?.textContent || gun}</h3>`
      + `<em>${card.querySelector(".loadout-role")?.textContent || ""}</em>`
      + `<div class="arm-art">${silhouette(gun)}</div>`
      + `<div class="arm-bars">${bars(gun)}</div><p>${NOTES[gun]}</p>`;
  };
  for (const card of cards) {
    const gun = card.dataset.loadout as GunType;
    card.insertAdjacentHTML("afterbegin", silhouette(gun));
    card.tabIndex = 0;
    for (const type of ["click", "focus", "pointerenter"]) card.addEventListener(type, () => show(card));
  }
  if (cards[0]) show(cards[0]);
}

// ── Briefing ────────────────────────────────────────────────────────────────
const STEPS = [
  ["Clear the wave", "Put down everything on the grid. Alone, also stand on the relay marker and hold it."],
  ["Spend what you earn", "XP buys a gun from the mystery box by the spawn, Pack-a-Punch upgrades in the yard, and perks at the statue out in the plaza."],
  ["Survive the blackout", "Every tenth wave the power dies and you get the flamethrower. You cannot be hurt until it comes back."],
  ["Use the street", "Set off a parked car's alarm and they walk to it instead of you."],
];
const THREATS = [
  ["warden", "Siege Drone", "Slow and armoured. Its barrages roll across the floor, so keep moving sideways."],
  ["seraph", "Blink Seraph", "Vanishes and arrives on your flank. Turn when you hear it go."],
  ["cherub", "Null Cherub", "Closes a ring around you, or cuts your sprint and reload."],
  ["echo", "Cloned Ghost", "Moves and shoots the way you do. Break line of sight before you reload."],
];
const KEYS: [string, string[]][] = [
  ["Move", ["KeyW", "KeyA", "KeyS", "KeyD"]], ["Sprint", ["ShiftLeft"]], ["Jump", ["Space"]], ["Fire / aim", ["LMB", "RMB"]],
  ["Reload", ["KeyR"]], ["Use", ["KeyE"]], ["Grenade", ["KeyG"]], ["Melee", ["KeyV"]], ["Pause", ["Esc"]],
];

export const keyName = (bindings: Record<string, string>, code: string) =>
  (bindings[code] || code).replace(/^(Key|Digit)/, "").replace("ShiftLeft", "Shift");

export function installBriefing(panel: HTMLElement | null, bindings: () => Record<string, string>) {
  if (!panel || panel.querySelector(".br-shell")) return;
  const scan = panel.querySelector<HTMLElement>(".ov-room-scan");
  const shell = document.createElement("div");
  shell.className = "br-shell";
  shell.innerHTML = `<h2>How a run goes</h2>
    <div><ul class="br-steps">${STEPS.map(([title, text]) => `<li><b>${title}</b><p>${text}</p></li>`).join("")}</ul>
    <h3>What comes for you</h3><ul class="br-threats">${THREATS.map(([art, name, text]) =>
      `<li>${portrait(art, name)}<div><b>${name}</b><p>${text}</p></div></li>`).join("")}</ul></div>
    <div class="br-side"><h3>Keys</h3><ul class="br-keys"></ul></div>`;
  panel.append(shell);
  if (scan) shell.querySelector(".br-side")!.append(scan);
  const list = shell.querySelector<HTMLElement>(".br-keys")!;
  const sync = () => {
    list.innerHTML = KEYS.map(([label, codes]) => `<li><span>${label}</span><span>${codes.map(code => `<kbd>${keyName(bindings(), code)}</kbd>`).join("")}</span></li>`).join("");
  };
  sync();
  // Rebinding happens in Settings, so redraw each time the sheet opens.
  new MutationObserver(() => { if (panel.classList.contains("active")) sync(); }).observe(panel, { attributes: true, attributeFilter: ["class"] });
}

// ── First-run coach card ────────────────────────────────────────────────────
/** Left off the first-run card, which has to be read mid-fight. The Briefing lists them all. */
const OBVIOUS = new Set(["Jump", "Fire / aim", "Pause"]);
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
