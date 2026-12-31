export function getHudElements(doc = document) {
  return {
    hpVal: doc.getElementById("hp-val"),
    hpBar: doc.getElementById("hp-bar"),
    ammoVal: doc.getElementById("ammo-val"),
    ammoMag: doc.getElementById("ammo-mag"),
    ammoReserve: doc.getElementById("ammo-reserve"),
    killsVal: doc.getElementById("kills-val"),
    reloadWrap: doc.getElementById("reload-bar-wrap"),
    reloadBar: doc.getElementById("reload-bar"),
    objective: doc.getElementById("objective"),
    hitMarker: doc.getElementById("hit-marker"),
    damageVig: doc.getElementById("damage-vignette"),
    adsVig: doc.getElementById("ads-vignette"),
    killFeed: doc.getElementById("kill-feed"),
    sprintInd: doc.getElementById("sprint-ind"),
    staminaWrap: doc.getElementById("stamina-bar-wrap"),
    staminaBar: doc.getElementById("stamina-bar"),
    waveVal: doc.getElementById("wave-val"),
    weaponVal: doc.getElementById("weapon-val"),
    xpVal: doc.getElementById("xp-val"),
    packVal: doc.getElementById("pack-val"),
    packPrompt: doc.getElementById("pack-prompt"),
    streakVal: doc.getElementById("streak-val"),
    streakBlock: doc.getElementById("streak-block"),
    scoreVal: doc.getElementById("score-val"),
    bestScoreVal: doc.getElementById("best-score-val"),
    sensSlider: doc.getElementById("sens-slider"),
    sensVal: doc.getElementById("sens-val"),
    cinematicToggle: doc.getElementById("cinematic-toggle"),
    cinematicVal: doc.getElementById("cinematic-val"),
  };
}

export function getMenuElements(doc = document) {
  return {
    overlay: doc.getElementById("overlay"),
    stateOverlay: doc.getElementById("state-overlay"),
    stateTitle: doc.getElementById("state-title"),
    stateSub: doc.getElementById("state-sub"),
    statsPanel: doc.getElementById("stats-panel"),
    stateActions: doc.getElementById("state-actions"),
    stateRestartBtn: doc.getElementById("stateRestartBtn"),
    stateQuitBtn: doc.getElementById("stateQuitBtn"),
    startBtn: doc.getElementById("startBtn"),
    resumeBtn: doc.getElementById("resumeBtn"),
    continueBtn: doc.getElementById("continueBtn"),
    savesBtn: doc.getElementById("savesBtn"),
    restartBtn: doc.getElementById("restartBtn"),
    loadoutBtn: doc.getElementById("loadoutBtn"),
    briefingBtn: doc.getElementById("briefingBtn"),
    settingsBtn: doc.getElementById("settingsBtn"),
    intelBtn: doc.getElementById("intelBtn"),
    multiplayerBtn: doc.getElementById("multiplayerBtn"),
    quitBtn: doc.getElementById("quitBtn"),
    briefingPanel: doc.getElementById("briefingPanel"),
    loadoutPanel: doc.getElementById("loadoutPanel"),
    intelPanel: doc.getElementById("intelPanel"),
    quitPanel: doc.getElementById("quitPanel"),
    menuPanels: Array.from(doc.querySelectorAll("[data-menu-panel]")),
    loadoutCards: Array.from(doc.querySelectorAll("[data-loadout]")),
    selectedLoadoutVal: doc.getElementById("selected-loadout-val"),
    launchLoadoutBtn: doc.getElementById("launchLoadoutBtn"),
    quitConfirmBtn: doc.getElementById("quitConfirmBtn"),
    quitCancelBtn: doc.getElementById("quitCancelBtn"),
    quitStatus: doc.getElementById("quit-status"),
    menuTitle: doc.getElementById("menu-title"),
    menuTagline: doc.getElementById("menu-tagline"),
    menuCopy: doc.getElementById("menu-copy"),
  };
}

/** The loading screen's four pictures (menu_halo.css, assets/textures/loading). */
const LOADING_SHOTS = [
  { from: 0, shot: "site" },
  { from: .2, shot: "window" },
  { from: .5, shot: "bench" },
  { from: .8, shot: "warden" },
];
const SHOT_MS = 2600; // long enough to look at the picture, however fast the loading goes

/** Turns of the loading clock (70 ms) without progress before the player is told: about 40 seconds. */
const SLOW_TURNS = 570;

export function createLoadingController(doc = document) {
  const screen = doc.getElementById("loading-screen");
  const status = doc.getElementById("loading-status");
  const pct = doc.getElementById("loading-pct");
  let progressValue = 0, shot = 0, cutAt = performance.now(), still = 0;

  if (screen) screen.dataset.shot = LOADING_SHOTS[0].shot;
  /** Words in place of "Loading", and a button to start the page again. Empty words put "Loading" back. */
  function setNote(words: string, again = false) {
    setTextIfChanged(status, words || "Loading");
    let button = doc.getElementById("loading-again");
    if (!again) { button?.remove(); return; }
    if (button || !status) return;
    button = doc.createElement("button");
    button.id = "loading-again"; (button as HTMLButtonElement).type = "button"; button.textContent = "Try again";
    button.addEventListener("click", () => window.location.reload());
    status.parentElement!.append(button);
  }
  const clock = window.setInterval(() => {
    // Counted in turns of this clock, so a freeze while the graphics chip works does not read as a slow connection.
    if (!doc.hidden && ++still === SLOW_TURNS) setNote("Still loading. Your connection is slow.", true);
    const next = LOADING_SHOTS[shot + 1];
    if (!screen || !next || progressValue < next.from || performance.now() - cutAt < SHOT_MS) return;
    shot++; cutAt = performance.now();
    screen.dataset.shot = next.shot;
  }, 70);

  function setProgress(label, progress) {
    if (progress > progressValue && still) { if (still >= SLOW_TURNS) setNote(""); still = 0; }
    // Monotonic: never let the percentage jump backwards on out-of-order calls.
    progressValue = Math.max(progressValue, Math.max(0, Math.min(1, progress)));
    if (screen && typeof label === "string") screen.dataset.step = label; // for whoever is debugging a slow start
    setTextIfChanged(pct, Math.round(progressValue * 100) + "%");
  }

  function hide() {
    window.clearInterval(clock);
    setTextIfChanged(pct, "100%");
    if (!screen) return;
    screen.dataset.ready = "true";
    screen.classList.add("hidden");
    // Faded out is not gone: its film loops would keep the browser busy for the whole game.
    window.setTimeout(() => { screen.style.display = "none"; }, 900);
  }

  return { screen, status, setProgress, setNote, hide };
}

export function setTextIfChanged(el, value) {
  if (el && el.textContent !== String(value)) el.textContent = value;
}

export function setClassIfChanged(el, value) {
  if (el && el.className !== value) el.className = value;
}

export function setStyleIfChanged(style, prop, value) {
  if (style && style[prop] !== value) style[prop] = value;
}
