// The picture on the "HUD & Crosshair" settings page: a still of the game with a copy of the real HUD on it.
// It is a copy of the page's own #hud, so every style and every setting works on it by itself: nothing here
// draws the HUD a second time. The whole screen is shown smaller; only the crosshair keeps its real size.
import { gunSlot, perkFlag } from "./hud_icons";
import { prefs } from "./player_prefs";

const KEPT = ["xhair", "hit-marker", "center-hud", "minimap-canvas", "bottom-hud", "kill-feed", "perk-row"];
const GUNS: [string, string][] = [["rifle", "1"], ["shotgun", "2"], ["sniper", "3"], ["pistol", "4"], ["smg", "5"]];
const PICTURES = "../assets/textures/menu/hud-";

export function createHudPicture() {
  const root = document.createElement("div");
  root.className = "hud-picture";
  root.innerHTML = `<div class="hp-view"><img alt="" decoding="async"><div class="hp-screen" aria-hidden="true"></div></div>`
    + `<div class="hp-foot"><span class="set-choice"><button type="button" data-light="day">By day</button><button type="button" data-light="night">At night</button></span>`
    + `<button type="button" class="mp-btn" data-do="shoot">Fire a shot</button></div>`
    + `<p class="hp-note">The HUD is everything printed over the game. This is your whole screen, made smaller. The crosshair is shown at its real size.</p>`;
  const view = root.querySelector<HTMLElement>(".hp-view")!, photo = root.querySelector("img")!, screen = root.querySelector<HTMLElement>(".hp-screen")!;
  const chart = new Image();
  let hud: HTMLElement | null = null, timers: number[] = [], shots = 0;
  const part = <T extends HTMLElement>(id: string) => hud?.querySelector<T>(`#${id}`) ?? null;

  function light(name: string) {
    photo.src = `${PICTURES}${name}.webp`;
    for (const button of root.querySelectorAll<HTMLElement>("[data-light]")) button.classList.toggle("on", button.dataset.light === name);
  }

  function drawChart() {
    const canvas = part<HTMLCanvasElement>("minimap-canvas");
    if (canvas && chart.naturalWidth) { canvas.width = chart.naturalWidth; canvas.height = chart.naturalHeight; canvas.getContext("2d")!.drawImage(chart, 0, 0); }
  }

  /** The same moment for everybody: week 12, some damage taken, five guns, two perks. */
  function fill() {
    const text = (id: string, value: string) => { const el = part(id); if (el) el.textContent = value; };
    text("wave-badge", "Wave 12 of 52"); text("score-val", "8450"); text("objective", "Clear the site"); text("encounter-summary", "9 left");
    text("hp-val", "82"); text("xp-val", "640"); text("equipment-readout", ""); text("health-condition", "");
    text("weapon-val", "Hornet SMG"); text("ammo-mag", "27"); text("ammo-reserve", "192"); part("kill-feed")?.replaceChildren();
    const progress = part("encounter-progress-fill"), boat = hud!.querySelector<HTMLElement>(".boat");
    if (progress) progress.style.width = "58%";
    if (boat) boat.style.left = "52%";
    const stamina = part("stamina-bar"); if (stamina) stamina.style.width = "100%";
    const gun = hud!.querySelector<HTMLElement>(".weapon-readout");
    if (gun) { gun.dataset.ammoState = "ready"; gun.dataset.unlimited = gun.dataset.flame = "false"; }
    hud!.querySelectorAll<HTMLElement>(".weapon-meter i").forEach((cell, i) => { cell.hidden = false; cell.classList.toggle("filled", i < 20); });

    let rack = part("weapon-slots");
    if (!rack) { rack = document.createElement("div"); rack.id = "weapon-slots"; gun?.append(rack); }
    rack.replaceChildren(...GUNS.map(([slot, key]) => {
      const chip = gunSlot(slot, ""); chip.style.display = "inline-flex"; chip.lastElementChild!.textContent = key;
      chip.setAttribute("aria-current", String(slot === "smg")); return chip;
    }));
    let perks = part("perk-row");
    if (!perks) { perks = document.createElement("div"); perks.id = "perk-row"; (document.body.classList.contains("touch-device") ? hud : hud!.querySelector(".health-readout"))?.append(perks); }
    delete perks.dataset.many; delete perks.dataset.spent; perks.removeAttribute("style");
    perks.replaceChildren(...[["livewire", "Live wire"], ["secondwind", "Second wind"]].map(([id, name]) => {
      const flag = document.createElement("div"); flag.innerHTML = perkFlag(id, name); return flag;
    }));
  }

  /** A phone's own controls belong to what you see, so they are copied too. */
  function copyTouch() {
    const controls = document.getElementById("touch-controls");
    if (!controls || !document.body.classList.contains("touch-device")) return;
    const copy = controls.cloneNode(true) as HTMLElement;
    copy.className = "hud-sample"; copy.style.cssText = "display:block;position:absolute;inset:0;z-index:1;pointer-events:none";
    for (const el of copy.querySelectorAll<HTMLElement>("#th-rack, #th-use, .th-edit")) el.remove();
    const now = copy.querySelector<HTMLElement>("#th-now"), other = copy.querySelector<HTMLElement>("#th-other"), money = copy.querySelector("#th-money");
    const art = (slot: string) => gunSlot(slot, "").firstElementChild!;
    if (now) { now.querySelector("i")?.remove(); now.prepend(art("smg")); now.dataset.ammo = "ready"; const n = now.querySelector(".n"); if (n) n.innerHTML = "<span>27</span><small>192</small>"; }
    if (other) { other.hidden = false; other.querySelector("i")?.remove(); other.prepend(art("rifle")); const n = other.querySelector("small"); if (n) n.textContent = "30"; }
    if (money) money.innerHTML = "640 <small>XP</small>";
    screen.append(copy);
  }

  function size() {
    if (!hud || !view.clientWidth) return;
    const scale = view.clientWidth / innerWidth;
    view.style.aspectRatio = `${innerWidth} / ${innerHeight}`;
    screen.style.cssText = `width:${innerWidth}px;height:${innerHeight}px;transform:scale(${scale});--real:${1 / scale}`;
  }

  function hide() {
    for (const timer of timers.splice(0)) clearTimeout(timer);
    hud = null; screen.replaceChildren();
  }

  function show() {
    hide();
    const source = document.getElementById("hud");
    if (!source) return;
    hud = source.cloneNode(true) as HTMLElement;
    hud.removeAttribute("style"); hud.classList.add("hud-sample");
    for (const name of Object.keys(hud.dataset)) delete hud.dataset[name];
    hud.dataset.health = "stable";
    for (const child of [...hud.children] as HTMLElement[]) if (!KEPT.includes(child.id)) child.remove(); else child.removeAttribute("style");
    const cross = part("xhair"); if (cross) cross.style.transform = "translate(-50%,-50%)"; // the game writes this each frame
    part("hit-marker")?.classList.remove("active", "head", "kill");
    screen.append(hud);
    fill(); copyTouch(); drawChart(); size();
  }

  /** One round into the zombie, answered by whatever the settings leave on. */
  function shoot() {
    if (!hud) return;
    const marker = part("hit-marker"), kills = ++shots % 3 === 0, still = prefs.reduceMotion;
    const later = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };
    if (marker) {
      marker.classList.remove("kill"); marker.classList.add("active"); if (kills) marker.classList.add("kill");
      later(420, () => marker.classList.remove("active", "kill")); // longer than in play: here it is being looked at
    }
    if (prefs.damageNumbers) {
      const number = document.createElement("b");
      number.className = "hp-number"; number.textContent = kills ? "61" : "24"; screen.append(number);
      if (!still) number.animate([{ transform: "translate(0,0)" }, { transform: "translate(12px,-64px)", opacity: 1, offset: .7 }, { transform: "translate(14px,-78px)", opacity: 0 }], { duration: 900, easing: "ease-out" });
      later(880, () => number.remove());
    }
    if (kills && prefs.killFeed) {
      const line = document.createElement("div"); line.className = "kill-entry"; line.textContent = "+250 FAST CLEAR";
      part("kill-feed")?.append(line); later(2200, () => line.remove());
    }
    if (!still) part("xhair")?.animate([{ transform: "translate(-50%,-50%) scale(1.35)" }, { transform: "translate(-50%,-50%) scale(1)" }], { duration: 160, easing: "ease-out" });
  }

  root.addEventListener("click", e => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (button?.dataset.light) light(button.dataset.light);
    else if (button?.dataset.do === "shoot" || (e.target as HTMLElement).closest(".hp-view")) shoot();
  });
  chart.onload = drawChart;
  new ResizeObserver(size).observe(view); window.addEventListener("resize", () => { if (hud) show(); });
  return {
    root, shoot,
    show() { if (!photo.src) { light("day"); chart.src = `${PICTURES}chart.webp`; } show(); },
    hide,
    /** Shows a setting that only appears when something is hit. */
    react(key: string) {
      if (!hud) return;
      if (key === "killFeed") shots = 2;
      if (["hitMarkers", "damageNumbers", "killFeed"].includes(key) && prefs[key]) shoot();
    },
  };
}
