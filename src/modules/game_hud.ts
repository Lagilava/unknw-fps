import { setTextIfChanged } from './dom_ui';

import { RELAY_UPLOAD_SECONDS } from './gameplay_pacing';
import { BOAT } from './ferry_ui';

export interface GameHudState {
  hp: number; maxHp: number; unlimitedHealth: boolean;
  killed: number; total: number; grenadeCooldown: number;
  grenadeKey?: string;
  relayProgress?: number; contested?: boolean; blackout?: boolean; objectiveDistance?: number; nearestHostile?: number; spawnShieldSeconds?: number; pvp: boolean;
}

export function createGameHud(doc = document) {
  const root = doc.getElementById('hud');
  if (!root) return (_state: GameHudState) => {};
  root.classList.add('combat-hud');
  const make = (id: string, text = '') => { const el = doc.createElement('div'); el.id = id; el.textContent = text; return el; };
  const mission = doc.getElementById('center-hud');
  const header = make('mission-header');
  for (const id of ['wave-badge', 'score-badge']) { const el = doc.getElementById(id); if (el) header.append(el); }
  mission?.prepend(header);
  const eyebrow = make('mission-caption', 'SITE STATUS');
  doc.getElementById('objective')?.before(eyebrow);
  const progress = make('encounter-progress');
  const fill = make('encounter-progress-fill'); progress.append(fill);
  progress.setAttribute('role', 'progressbar'); progress.setAttribute('aria-label', 'Encounter progress');
  progress.setAttribute('aria-valuemin', '0'); progress.setAttribute('aria-valuemax', '100');
  const summary = make('encounter-summary');
  const remaining = make('enemies-remaining');
  const cleared = make('enemies-cleared');
  const kills = doc.getElementById('kills-val');
  if (kills) cleared.append(kills, ' cleared');
  summary.append(remaining, cleared); mission?.append(progress, summary);
  for (const id of ['pack-prompt', 'kill-feed', 'streak-block']) { const el = doc.getElementById(id); if (el) root.append(el); }
  const health = doc.getElementById('hp-val')?.closest<HTMLElement>('.hud-block');
  health?.classList.add('health-readout');
  const healthLabel = health?.querySelector('.hud-label'); if (healthLabel) healthLabel.textContent = 'HEALTH';
  const condition = make('health-condition'); doc.getElementById('hp-val')?.after(condition);
  const equipment = make('equipment-readout'); health?.append(equipment);
  const wallet = make('wallet-readout', 'XP');
  const xp = doc.getElementById('xp-val'); if (xp) wallet.append(xp);
  health?.append(wallet);
  // Move useful counters to their context, then remove the floating third panel.
  const pack = doc.getElementById('pack-val'); if (pack) { pack.hidden = true; health?.append(pack); }
  doc.querySelector('#bottom-hud .hud-block.center')?.remove();
  const tracker = make('tracker-caption', 'RADAR'); root.append(tracker);
  // The hull gauge: she sits high when you are well and fills as you are hurt.
  const gauge = make('hull-gauge'); gauge.setAttribute('aria-hidden', 'true');
  gauge.innerHTML = '<span class="marks"><i>6</i><i>4</i><i>2</i></span><span class="water"><svg class="swell" viewBox="0 0 160 8" preserveAspectRatio="none"><path d="M0 8V4Q10 0 20 4T40 4T60 4T80 4T100 4T120 4T140 4T160 4V8Z"/></svg></span>';
  health?.prepend(gauge);
  // The wave's progress is a crossing: the boat reaches the far pier when it is done.
  progress.insertAdjacentHTML('beforeend', BOAT);
  const boat = progress.querySelector<SVGElement>('.boat')!;
  const style = doc.createElement('style');
  style.textContent = `
    /* Painted plate and card in the corners, nothing glowing. Colours come from menu_halo.css. */
    #hud.combat-hud { --edge-x:max(24px,env(safe-area-inset-left)); --edge-y:max(22px,env(safe-area-inset-bottom)); font-family:var(--grot); font-variant-numeric:tabular-nums; color:var(--paint); }
    #hud.combat-hud::before { display:none; }

    #hud.combat-hud #center-hud { position:absolute; left:50%; top:max(16px,env(safe-area-inset-top)); transform:translateX(-50%); width:min(400px,calc(100vw - 32px)); min-width:0; display:block; padding:9px 16px 11px; margin:0; color:var(--ink); background:var(--yellow); border:0; filter:none; box-shadow:0 4px 0 rgba(19,38,33,.6); box-sizing:border-box; }
    #hud.combat-hud[data-contested="true"] #center-hud { background:var(--orange); }
    #hud.combat-hud[data-blackout="true"] #center-hud { color:var(--yellow); background:var(--ink); }
    #hud.combat-hud #center-hud::before,#hud.combat-hud #center-hud::after { display:none; }
    #mission-header { display:flex; align-items:baseline; justify-content:space-between; gap:16px; }
    #hud.combat-hud #wave-badge,#hud.combat-hud #score-badge { clip-path:none; border:0; padding:0; margin:0; background:none; box-shadow:none; backdrop-filter:none; color:inherit; letter-spacing:0; text-shadow:none; }
    #hud.combat-hud #wave-badge { font:800 24px/1 var(--slab); letter-spacing:-.02em; text-transform:lowercase; }
    #hud.combat-hud #wave-badge::first-letter { text-transform:uppercase; }
    #hud.combat-hud #wave-val { font:inherit; color:inherit; margin:0; letter-spacing:inherit; text-shadow:none; }
    #hud.combat-hud #score-badge { font-size:0; }
    #hud.combat-hud #score-badge::before { content:'Score '; text-transform:none; font:600 15px/1 var(--grot); font-stretch:85%; }
    #hud.combat-hud #score-val { font:700 20px/1 var(--grot); font-stretch:75%; color:inherit; margin:0; letter-spacing:0; text-shadow:none; }
    #hud.combat-hud .score-best,#mission-caption,#enemies-cleared { display:none; }
    #hud.combat-hud #objective { font:600 16px/1.25 var(--grot); letter-spacing:0; text-transform:lowercase; text-align:left; min-width:0; margin:3px 0 0; padding:0; border:0; background:none; box-shadow:none; clip-path:none; backdrop-filter:none; color:inherit; text-shadow:none; overflow-wrap:anywhere; }
    #hud.combat-hud #objective::first-letter { text-transform:uppercase; }
    #hud.combat-hud #objective::before,#hud.combat-hud #objective::after { display:none; }
    #encounter-progress { position:relative; height:16px; margin-top:4px; margin-right:34px; background:repeating-linear-gradient(90deg,currentColor 0 6px,transparent 6px 12px) 0 100% / 100% 2px no-repeat; }
    #encounter-progress-fill { position:absolute; left:0; bottom:0; height:2px; width:0; background:currentColor; }
    #encounter-progress .boat { position:absolute; left:0; bottom:2px; width:34px; height:15px; transition:left .35s ease-out; }
    .boat-hull { fill:var(--hull); } .boat-top { fill:currentColor; } .boat-funnel { fill:var(--lead); }
    #hud.combat-hud[data-blackout="true"] .boat-hull { fill:var(--lead); }
    #encounter-summary { margin-top:6px; font:700 15px/1.2 var(--grot); font-stretch:85%; color:inherit; }
    #hud.combat-hud[data-pvp="true"] #objective,#hud.combat-hud[data-pvp="true"] #wave-badge,#hud.combat-hud[data-pvp="true"] #encounter-summary { display:none; }

    #hud.combat-hud .xhair-seg { background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }
    #hud.combat-hud #xhair-dot { background:#fff; border-color:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }
    #hud.combat-hud #hit-marker::before,#hud.combat-hud #hit-marker::after { background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.6); }
    #hud.combat-hud #hit-marker.head::before,#hud.combat-hud #hit-marker.head::after { background:var(--buoy); }
    #hud.combat-hud #hit-marker.kill::before,#hud.combat-hud #hit-marker.kill::after { background:var(--lead); }

    #hud.combat-hud #minimap-canvas { top:max(16px,env(safe-area-inset-top)); right:max(24px,env(safe-area-inset-right)); width:188px; height:188px; transform:none!important; box-shadow:0 4px 0 rgba(19,38,33,.6)!important; border-radius:0; border:0; background:none; }
    /* Only a blackout needs the chart's caption: it reads the nearest hostile's distance. */
    #tracker-caption { display:none; position:absolute; top:calc(max(16px,env(safe-area-inset-top)) + 188px); right:max(24px,env(safe-area-inset-right)); width:188px; box-sizing:border-box; padding:6px 8px; text-align:center; font:700 15px/1.2 var(--grot); font-stretch:85%; color:var(--yellow); background:var(--ink); }
    #hud.combat-hud[data-blackout="true"] #tracker-caption { display:block; }

    #hud.combat-hud #bottom-hud { display:flex; justify-content:space-between; align-items:flex-end; gap:16px; padding:0 var(--edge-x) var(--edge-y); background:none!important; transform:none; }
    #hud.combat-hud .hud-block { border:0!important; border-radius:0!important; background:none!important; box-shadow:none!important; clip-path:none!important; backdrop-filter:none; min-width:0; padding:0; box-sizing:border-box; }
    #hud.combat-hud .hud-block::before,#hud.combat-hud .hud-block::after { display:none; }
    #hud.combat-hud .hud-block .hud-value { text-shadow:none!important; }
    #hud.combat-hud .health-readout { width:auto; display:grid; grid-template-columns:62px minmax(132px,auto); grid-auto-rows:auto; align-items:end; column-gap:0; text-align:left; background:var(--hull)!important; }
    #hud.combat-hud .health-readout .hud-label,#hud.combat-hud #sprint-status,#hud.combat-hud #hp-bar-wrap { display:none; }
    #hull-gauge { position:relative; grid-area:1 / 1 / 5 / 2; align-self:stretch; width:62px; min-height:142px; overflow:hidden; background:linear-gradient(var(--hull-seam) 0 64%,var(--paint) 64% 67.5%,var(--lead) 67.5%); }
    #hull-gauge .marks { position:absolute; inset:12px 0 8px; display:flex; flex-direction:column; justify-content:space-between; text-align:center; }
    #hull-gauge .marks i { position:static; transform:none; font:800 22px/1 var(--grot); color:var(--paint); }
    #hull-gauge .water { position:absolute; left:0; right:0; top:0; height:100%; background:rgba(42,132,150,.95); transform:translateY(calc(100% - var(--flood,0) * 92%)); transition:transform .5s cubic-bezier(.3,.1,.2,1); }
    #hull-gauge .swell { position:absolute; left:0; bottom:calc(100% - 1px); width:248px; height:8px; fill:rgba(42,132,150,.95); animation:hullSwell 5s linear infinite; }
    @keyframes hullSwell { to { transform:translateX(-62px); } }
    #hud.combat-hud[data-health="critical"] #hull-gauge .water { background:rgba(15,67,80,.9); }
    #hud.combat-hud #hp-val { grid-area:1 / 2; align-self:end; padding:14px 14px 0; font:800 66px/.86 var(--grot); font-stretch:68%; color:var(--paint); letter-spacing:-.01em; }
    #health-condition { grid-area:2 / 2; padding:2px 14px 0; font:600 15px/1.25 var(--grot); font-stretch:85%; color:var(--shallow); white-space:nowrap; }
    #hud.combat-hud[data-health="critical"] #hp-val,#hud.combat-hud[data-health="critical"] #health-condition { color:var(--buoy); }
    #hud.combat-hud #stamina-bar-wrap { grid-area:3 / 2; width:auto; height:3px; margin:5px 14px 0; border:0; transform:none; background:var(--hull-deep); }
    #hud.combat-hud #stamina-bar { background:var(--shallow); box-shadow:none; }
    #equipment-readout { grid-area:4 / 2; padding:5px 14px 9px; font:600 15px/1.25 var(--grot); font-stretch:85%; color:var(--paint); }
    #equipment-readout[data-ready="false"] { color:var(--shallow); opacity:.75; }
    #wallet-readout { grid-area:5 / 1 / 6 / 3; display:flex; align-items:baseline; justify-content:space-between; padding:5px 14px; font:700 16px/1.2 var(--grot); color:var(--ink); background:var(--yellow); }
    #hud.combat-hud #xp-val { font:800 20px/1 var(--grot); font-stretch:75%; color:inherit; letter-spacing:0; }
    #hud.combat-hud #perk-row { grid-column:1 / -1; flex-wrap:wrap; gap:0; margin:0; padding:0; border:0; }
    #perk-row > div { align-items:center; flex:1; padding:6px 10px; font:700 14px/1.1 var(--grot); font-stretch:80%; color:var(--ink); background:var(--white); border-left:7px solid var(--perk,var(--lead)); }
    #hud.combat-hud #bottom-hud .weapon-readout { background:var(--hull)!important; }

    #hud.combat-hud #kill-feed { position:fixed; top:auto; bottom:250px; right:var(--edge-x); left:auto; width:260px; max-width:calc(100vw - 48px); align-items:flex-end; gap:4px; margin:0; }
    #hud.combat-hud .kill-entry { max-width:100%; padding:4px 9px; white-space:normal; overflow-wrap:anywhere; font:600 15px/1.2 var(--grot); font-stretch:85%; letter-spacing:0; text-transform:lowercase; color:var(--paint); background:var(--hull); text-shadow:none; }
    #hud.combat-hud .kill-entry::first-letter { text-transform:uppercase; }
    #hud.combat-hud #streak-block { position:fixed; top:26%; left:50%; transform:translateX(-50%) rotate(-2deg); margin:0; padding:6px 16px; font:900 24px/1 var(--slab); letter-spacing:-.02em; text-transform:lowercase; color:#fff; background:var(--lead); border:0; border-radius:0; text-shadow:none; }
    #hud.combat-hud #streak-block span::first-letter { text-transform:uppercase; }
    #hud.combat-hud #streak-val { display:inline-block; }
    #hud.combat-hud #pack-prompt { position:fixed; top:64%; left:50%; gap:12px; max-width:min(460px,85vw); transform:translate(-50%,0); margin:0; padding:9px 18px 9px 9px; color:var(--ink); background:var(--white); border:0; border-radius:0; box-shadow:0 4px 0 rgba(19,38,33,.6); }
    #hud.combat-hud #pack-prompt:not(.has-key) { padding-left:18px; }
    #hud.combat-hud #pack-prompt-key { width:36px; height:36px; font:800 20px/1 var(--grot); color:var(--paint); background:var(--ink); border-radius:0; box-shadow:none; }
    #pack-prompt-action { display:inline-block; font:700 18px/1.15 var(--grot); letter-spacing:0; text-transform:lowercase; color:var(--ink); }
    #pack-prompt-action::first-letter { text-transform:uppercase; }
    #hud.combat-hud #pack-prompt-cost { font:600 15px/1.2 var(--grot); letter-spacing:0; color:var(--ink-soft); opacity:1; }
    #hud.combat-hud #pack-prompt-key,#hud.combat-hud #pack-prompt.pop,#hud.combat-hud #streak-block.active { animation:none; }

    /* Channel markers for the relay and the mystery box: a buoy and its board. */
    .waypoint { position:fixed; left:0; top:0; display:none; flex-direction:column; align-items:center; gap:2px; z-index:6; pointer-events:none; will-change:transform; --mark:var(--buoy); }
    .waypoint[data-state="contested"] { --mark:var(--lead); }
    .waypoint[data-state="live"] { --mark:#4fae5a; }
    #box-waypoint { --mark:var(--shallow); }
    .waypoint svg { display:block; width:30px; height:38px; fill:var(--mark); stroke:var(--ink); stroke-width:2.5; stroke-linejoin:round; }
    .waypoint .wp-arrow { width:28px; height:28px; }
    .waypoint span { padding:3px 8px; font:700 15px/1.2 var(--grot); font-stretch:85%; white-space:nowrap; color:var(--ink); background:var(--mark); }
    .waypoint[data-state="contested"] span { color:#fff; }

    @media(max-width:600px) {
      #hud.combat-hud { --edge-x:12px; --edge-y:max(12px,env(safe-area-inset-bottom)); }
      #hud.combat-hud #center-hud { left:12px; top:12px; transform:none; width:calc(100vw - 164px); }
      #hud.combat-hud #wave-badge { font-size:20px; }
      #hud.combat-hud #objective { font-size:14px; }
      #hud.combat-hud #minimap-canvas { right:12px; top:12px; width:128px; height:128px; }
      #tracker-caption { top:140px; right:12px; width:128px; font-size:13px; }
      #hud.combat-hud .health-readout { grid-template-columns:44px minmax(0,1fr); flex:0 1 46%; }
      #hull-gauge { width:44px; min-height:112px; }
      #hud.combat-hud #bottom-hud .weapon-readout { flex:0 1 48%; width:48%; }
      #hud.combat-hud #hp-val { font-size:42px; }
      #hud.combat-hud #kill-feed { bottom:200px; width:180px; }
      #hud.combat-hud #pack-prompt { top:55%; }
    }
    body.touch-device #hud.combat-hud #bottom-hud { bottom:170px; }
    @media(max-height:500px) {
      #hud.combat-hud #center-hud { top:8px; }
      #hud.combat-hud #minimap-canvas { width:120px; height:120px; top:10px; }
      #tracker-caption { top:130px; width:120px; }
      #hull-gauge { min-height:104px; }
      #hud.combat-hud #hp-val { font-size:38px; }
      #hud.combat-hud #kill-feed { bottom:150px; }
      body.touch-device #hud.combat-hud #bottom-hud { bottom:0; left:100px; right:100px; }
    }
  `;
  doc.head.append(style);
  return (state: GameHudState) => {
    const pvp = String(state.pvp); if (root.dataset.pvp !== pvp) root.dataset.pvp = pvp;
    const ratio = state.hp / Math.max(1, state.maxHp);
    const flood = String(state.unlimitedHealth ? 0 : Math.round((1 - Math.max(0, Math.min(1, ratio))) * 100) / 100);
    if (gauge.dataset.flood !== flood) { gauge.dataset.flood = flood; gauge.style.setProperty('--flood', flood); }
    const conditionName = state.unlimitedHealth || (state.spawnShieldSeconds || 0) > 0 ? 'protected' : state.hp <= 0 ? 'down' : ratio <= .3 ? 'critical' : ratio <= .6 ? 'wounded' : 'stable';
    if (root.dataset.health !== conditionName) root.dataset.health = conditionName;
    setTextIfChanged(condition, conditionName === 'protected' && (state.spawnShieldSeconds || 0) > 0
      ? `Wave shield ${Math.ceil(state.spawnShieldSeconds!)}s`
      : { protected:'Invulnerable', down:'Downed', critical:'Find cover', wounded:'Taking on water', stable:'Steady' }[conditionName]);
    const grenadeKey = doc.body.classList.contains('touch-device') ? '' : `${state.grenadeKey || 'G'}  `;
    const ready = String(state.grenadeCooldown <= 0); if (equipment.dataset.ready !== ready) equipment.dataset.ready = ready;
    setTextIfChanged(equipment, state.grenadeCooldown > 0 ? `Grenade in ${Math.ceil(state.grenadeCooldown)}s` : `${grenadeKey}Grenade`);
    const relay = state.relayProgress !== undefined;
    setTextIfChanged(tracker, relay && Number.isFinite(state.objectiveDistance)
      ? `Objective ${Math.round(state.objectiveDistance!)} m`
      : state.nearestHostile !== undefined ? `Nearest ${Math.round(state.nearestHostile)} m` : 'Chart');
    root.dataset.relay = String(relay);
    root.dataset.blackout = String(!!state.blackout);
    setTextIfChanged(eyebrow, state.pvp ? 'MULTIPLAYER' : relay ? state.contested ? 'RELAY CONTESTED' : 'SECURE THE RELAY' : state.blackout ? 'BLACKOUT' : 'SITE STATUS');
    setTextIfChanged(remaining, relay ? `${Math.floor(state.relayProgress!)} of ${RELAY_UPLOAD_SECONDS} s held` : `${Math.max(0, state.total - state.killed)} left`);
    const value = Math.round(Math.max(0, Math.min(1, relay ? state.relayProgress! / RELAY_UPLOAD_SECONDS : state.total > 0 ? state.killed / state.total : 0)) * 100);
    const width = `${value}%`; if (fill.style.width !== width) { fill.style.width = width; boat.style.left = width; }
    if (progress.getAttribute('aria-valuenow') !== String(value)) progress.setAttribute('aria-valuenow', String(value));
    progress.hidden = state.pvp;
    const contested = String(!!state.contested); if (root.dataset.contested !== contested) root.dataset.contested = contested;
  };
}
