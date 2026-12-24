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
    restartBtn: doc.getElementById("restartBtn"),
    loadoutBtn: doc.getElementById("loadoutBtn"),
    briefingBtn: doc.getElementById("briefingBtn"),
    settingsBtn: doc.getElementById("settingsBtn"),
    intelBtn: doc.getElementById("intelBtn"),
    multiplayerBtn: doc.getElementById("multiplayerBtn"),
    modelEditorBtn: doc.getElementById("modelEditorBtn"),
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

/** The loading screen's four pictures (menu_halo.css, assets/textures/loading) and the line under each. */
const LOADING_SHOTS = [
  { from: 0, shot: "shaft", line: "You are 21, and eight months behind with the rent." },
  { from: .2, shot: "kitchen", line: "You told your little sister, Juno, that you had a job on a ferry." },
  { from: .5, shot: "lamps", line: "You signed up for a TV show instead." },
  { from: .8, shot: "grid", line: "For every wave you survive, the show pays her." },
];
const SHOT_MS = 2600; // long enough to read the line, however fast the loading goes
const COUNT_FROM = 60;

export function createLoadingController(doc = document) {
  const screen = doc.getElementById("loading-screen");
  const status = doc.getElementById("loading-status");
  const pct = doc.getElementById("loading-pct");
  const count = doc.getElementById("loading-count");
  const line = doc.getElementById("loading-line");
  let progressValue = 0, shown = COUNT_FROM, shot = 0, cutAt = performance.now();

  if (screen) screen.dataset.shot = LOADING_SHOTS[0].shot;
  // The count runs down to where the loading has got to, one number at a time.
  const clock = window.setInterval(() => {
    if (shown > Math.ceil((1 - progressValue) * COUNT_FROM)) setTextIfChanged(count, --shown);
    const next = LOADING_SHOTS[shot + 1];
    if (!screen || !next || progressValue < next.from || performance.now() - cutAt < SHOT_MS) return;
    shot++; cutAt = performance.now();
    screen.dataset.shot = next.shot;
    setTextIfChanged(line, next.line);
  }, 70);

  function setProgress(label, progress) {
    // Monotonic: never let the count jump backwards on out-of-order calls.
    progressValue = Math.max(progressValue, Math.max(0, Math.min(1, progress)));
    if (screen && typeof label === "string") screen.dataset.step = label; // for whoever is debugging a slow start
    setTextIfChanged(pct, Math.round(progressValue * 100) + "%");
  }

  function hide() {
    window.clearInterval(clock);
    setTextIfChanged(pct, "100%");
    setTextIfChanged(count, 0);
    if (!screen) return;
    screen.dataset.ready = "true";
    screen.classList.add("hidden");
    // Faded out is not gone: its film loops would keep the browser busy for the whole game.
    window.setTimeout(() => { screen.style.display = "none"; }, 900);
  }

  return { screen, status, setProgress, hide };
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
