import { setTextIfChanged } from './dom_ui';

import { SLOW_SECONDS } from './slow_time';
import { RELAY_UPLOAD_SECONDS } from './gameplay_pacing';
import { BOAT } from './ferry_ui';
import { HEART, HUD_ICON_CSS } from './hud_icons';
import { createRelayGlitch, RELAY_GLITCH_CSS } from './relay_glitch';

const RELAY_RADIUS = 3.5; // metres; the same circle the upload itself uses

export interface GameHudState {
  hp: number; maxHp: number; unlimitedHealth: boolean;
  killed: number; total: number;
  /** The ability on G; absent until it is earned. Seconds. */
  slow?: { left: number; recharge: number }; slowKey?: string;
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
  doc.getElementById('hp-val')?.insertAdjacentHTML('beforebegin', HEART);
  const equipment = make('equipment-readout'); health?.append(equipment);
  const slowLine = make('slow-line'); slowLine.hidden = true; root.append(slowLine);
  const wallet = make('wallet-readout', 'XP');
  const xp = doc.getElementById('xp-val'); if (xp) wallet.append(xp);
  health?.append(wallet);
  // Move useful counters to their context, then remove the floating third panel.
  const pack = doc.getElementById('pack-val'); if (pack) { pack.hidden = true; health?.append(pack); }
  doc.querySelector('#bottom-hud .hud-block.center')?.remove();
  const tracker = make('tracker-caption', 'RADAR'); root.append(tracker);
  // The wave's progress is a crossing: the boat reaches the far pier when it is done.
  progress.insertAdjacentHTML('beforeend', BOAT);
  const boat = progress.querySelector<SVGElement>('.boat')!;
  const style = doc.createElement('style');
  style.textContent = `
    /* No plates, no cards: everything is lettered straight onto the view and kept to the edges.
       Shapes that stay: the sea chart cut to the ship's bow, the ticket stubs, and what hud_icons.ts draws. */
    #hud.combat-hud { --x:max(30px,env(safe-area-inset-left)); --y:max(24px,env(safe-area-inset-bottom)); --lift:0 0 2px rgba(5,18,15,.95),0 1px 3px rgba(5,18,15,.85),0 0 14px rgba(5,18,15,.45);
      font-family:var(--grot); font-variant-numeric:tabular-nums; color:#fff; text-shadow:var(--lift); }
    #hud.combat-hud::before { display:none; }

    /* Top left: where you are in the run and what to do. */
    #hud.combat-hud #center-hud { position:absolute; left:var(--x); right:auto; top:max(22px,env(safe-area-inset-top)); transform:none; width:min(320px,calc(100vw - 230px)); min-width:0; display:block; padding:0; margin:0; color:#fff; background:none; border:0; filter:none; box-shadow:none; }
    #hud.combat-hud #center-hud::before,#hud.combat-hud #center-hud::after { display:none; }
    #mission-header { display:flex; align-items:baseline; gap:16px; }
    #hud.combat-hud #wave-badge,#hud.combat-hud #score-badge { clip-path:none; border:0; padding:0; margin:0; background:none; box-shadow:none; backdrop-filter:none; color:inherit; letter-spacing:0; text-shadow:inherit; }
    #hud.combat-hud #wave-badge { font:900 38px/1 var(--slab); letter-spacing:-.03em; text-transform:lowercase; white-space:nowrap; }
    #hud.combat-hud #wave-badge::first-letter { text-transform:uppercase; }
    #hud.combat-hud #wave-val { font:inherit; color:inherit; margin:0; letter-spacing:inherit; text-shadow:inherit; }
    #hud.combat-hud #score-badge { font-size:0; opacity:.85; }
    #hud.combat-hud #score-badge::before { content:'Score '; text-transform:none; font:600 16px/1 var(--grot); font-stretch:85%; }
    #hud.combat-hud #score-val { font:700 20px/1 var(--grot); font-stretch:75%; color:inherit; margin:0; letter-spacing:0; text-shadow:inherit; }
    #hud.combat-hud .score-best,#mission-caption,#enemies-cleared { display:none; }
    #hud.combat-hud #objective { font:600 18px/1.25 var(--grot); letter-spacing:0; text-transform:lowercase; text-align:left; min-width:0; margin:5px 0 0; padding:0; border:0; background:none; box-shadow:none; clip-path:none; backdrop-filter:none; color:inherit; text-shadow:inherit; overflow-wrap:anywhere; }
    #hud.combat-hud #objective::first-letter { text-transform:uppercase; }
    #hud.combat-hud #objective::before,#hud.combat-hud #objective::after { display:none; }
    #hud.combat-hud[data-contested="true"] #objective { color:var(--buoy); }
    #hud.combat-hud[data-blackout="true"] #wave-badge { color:var(--orange); }
    /* The crossing: the ferry reaches the far side when the wave is done. */
    #encounter-progress { position:relative; width:200px; height:20px; margin-top:6px; }
    #encounter-progress::before,#encounter-progress-fill { content:''; position:absolute; left:0; bottom:0; height:2px; background:#fff; box-shadow:0 1px 3px rgba(5,18,15,.9); }
    #encounter-progress::before { width:100%; opacity:.45; }
    #encounter-progress-fill { width:0; }
    #encounter-progress .boat { position:absolute; left:0; bottom:1px; width:36px; height:16px; margin-left:-3px; transition:left .35s ease-out; filter:drop-shadow(0 1px 1px rgba(5,18,15,.8)); }
    #encounter-progress .boat-hull,#encounter-progress .boat-top { fill:#fff; } #encounter-progress .boat-funnel { fill:var(--lead); }
    #encounter-summary { position:absolute; left:212px; margin-top:-13px; font:700 17px/1.1 var(--grot); font-stretch:80%; white-space:nowrap; }
    #hud.combat-hud[data-pvp="true"] #objective,#hud.combat-hud[data-pvp="true"] #wave-badge,#hud.combat-hud[data-pvp="true"] #encounter-summary { display:none; }

    #hud.combat-hud .xhair-seg { background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }
    #hud.combat-hud #xhair-dot { background:#fff; border-color:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }
    #hud.combat-hud #hit-marker::before,#hud.combat-hud #hit-marker::after { background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.6); }
    #hud.combat-hud #hit-marker.head::before,#hud.combat-hud #hit-marker.head::after { background:var(--buoy); }
    #hud.combat-hud #hit-marker.kill::before,#hud.combat-hud #hit-marker.kill::after { background:var(--lead); }

    /* Top right: the chart runs off the corner of the screen; its shape is drawn in the canvas. */
    #hud.combat-hud #minimap-canvas { top:0; right:0; width:224px; height:200px; transform:none!important; box-shadow:none!important; border-radius:0; border:0; background:none; }
    #tracker-caption { display:none; position:absolute; top:206px; right:var(--x); font:700 17px/1.2 var(--grot); font-stretch:85%; }
    #hud.combat-hud[data-blackout="true"] #tracker-caption { display:block; }
    #hud.combat-hud #kill-feed { position:fixed; top:236px; bottom:auto; right:var(--x); left:auto; width:260px; max-width:calc(100vw - 48px); align-items:flex-end; gap:3px; margin:0; }
    #hud.combat-hud .kill-entry { max-width:100%; padding:0; white-space:normal; overflow-wrap:anywhere; text-align:right; font:600 16px/1.2 var(--grot); font-stretch:85%; letter-spacing:0; text-transform:lowercase; color:#fff; background:none; border:0; text-shadow:inherit; }
    #hud.combat-hud .kill-entry::first-letter { text-transform:uppercase; }

    #hud.combat-hud #bottom-hud { display:flex; justify-content:space-between; align-items:flex-end; gap:16px; padding:0 var(--x) var(--y); background:none!important; transform:none; }
    #hud.combat-hud .hud-block { border:0!important; border-radius:0!important; background:none!important; box-shadow:none!important; clip-path:none!important; backdrop-filter:none; min-width:0; padding:0; box-sizing:border-box; }
    #hud.combat-hud .hud-block::before,#hud.combat-hud .hud-block::after { display:none; }

    /* Bottom left: health, then the two things you can spend. */
    #hud.combat-hud .health-readout { width:auto; display:grid; grid-template-columns:auto auto auto; justify-content:start; align-items:end; column-gap:12px; text-align:left; }
    #hud.combat-hud .health-readout .hud-label,#hud.combat-hud #sprint-status,#hud.combat-hud #hp-bar-wrap { display:none; }
    #hud.combat-hud #hp-val { grid-area:3 / 2 / 5 / 3; font:800 88px/.74 var(--grot); font-stretch:64%; color:#fff; letter-spacing:-.015em; text-shadow:var(--lift)!important; }
    #hp-heart { grid-area:3 / 1 / 5 / 2; align-self:center; }
    #health-condition { grid-area:2 / 1 / 3 / 4; margin-bottom:12px; font:700 18px/1.2 var(--grot); white-space:nowrap; }
    #hud.combat-hud:is([data-health="stable"],[data-health="wounded"]) #health-condition { display:none; }
    #hud.combat-hud[data-health="critical"] :is(#hp-val,#health-condition) { color:var(--buoy); }
    #hud.combat-hud #stamina-bar-wrap { grid-area:5 / 1 / 6 / 3; width:100%; height:3px; margin:9px 0 0; border:0; transform:none; background:rgba(255,255,255,.35); }
    #hud.combat-hud #stamina-bar { background:#fff; box-shadow:none; }
    #hud.combat-hud #stamina-bar-wrap:has(> [style*="width: 100%"]),#hud.combat-hud #stamina-bar-wrap:has(> :not([style*="width"])) { visibility:hidden; }
    #wallet-readout { grid-area:3 / 3; display:flex; flex-direction:row-reverse; justify-content:flex-end; align-items:baseline; gap:5px; font:700 17px/1 var(--grot); font-stretch:80%; color:var(--buoy); }
    #hud.combat-hud #xp-val { font:800 24px/1 var(--grot); font-stretch:72%; color:inherit; letter-spacing:0; text-shadow:inherit; }
    #equipment-readout { grid-area:4 / 3; margin-top:7px; font:600 17px/1 var(--grot); font-stretch:85%; white-space:pre; }
    #equipment-readout[data-slow="charging"] { opacity:.6; }
    #equipment-readout[data-slow="on"] { color:var(--buoy); }
    #slow-line { position:fixed; left:50%; top:calc(50% + 46px); width:120px; height:3px; margin-left:-60px; background:#fff; box-shadow:0 0 0 1px rgba(5,18,15,.6); }
    #slow-line[hidden] { display:none; }
    #hud.combat-hud #perk-row { grid-area:1 / 1 / 2 / 4; }

    #hud.combat-hud #streak-block { position:fixed; top:25%; left:50%; transform:translateX(-50%) rotate(-3deg); margin:0; padding:0; font:900 40px/1 var(--slab); letter-spacing:-.035em; text-transform:lowercase; color:var(--buoy); background:none; border:0; border-radius:0; text-shadow:var(--lift); }
    #hud.combat-hud #streak-val { display:inline-block; }
    #hud.combat-hud #streak-val::first-letter { text-transform:uppercase; }
    #hud.combat-hud #pack-prompt { position:fixed; top:63%; left:50%; gap:12px; max-width:min(460px,85vw); transform:translate(-50%,0); margin:0; padding:0; color:#fff; background:none; border:0; border-radius:0; box-shadow:none; text-shadow:var(--lift); }
    #hud.combat-hud #pack-prompt-key { width:34px; height:34px; font:800 20px/1 var(--grot); color:var(--ink); background:#fff; border:0; border-radius:0; box-shadow:0 1px 4px rgba(5,18,15,.7); text-shadow:none; }
    #pack-prompt-action { display:inline-block; font:800 21px/1.1 var(--slab); letter-spacing:-.015em; text-transform:lowercase; color:#fff; }
    #pack-prompt-action::first-letter { text-transform:uppercase; }
    #hud.combat-hud #pack-prompt-cost { font:600 17px/1.25 var(--grot); letter-spacing:0; text-transform:none; color:var(--buoy); opacity:1; }
    #hud.combat-hud #pack-prompt-key,#hud.combat-hud #pack-prompt.pop,#hud.combat-hud #streak-block.active { animation:none; }

    /* Channel buoys for the relay and the mystery box. */
    .waypoint { position:fixed; left:0; top:0; display:none; flex-direction:column; align-items:center; gap:1px; z-index:6; pointer-events:none; will-change:transform; --mark:var(--buoy); }
    .waypoint[data-state="contested"] { --mark:#f0603f; }
    .waypoint[data-state="live"] { --mark:#7fd487; }
    #box-waypoint { --mark:#fff; }
    .waypoint svg { display:block; width:23px; height:29px; fill:var(--mark); stroke:var(--ink); stroke-width:3; stroke-linejoin:round; paint-order:stroke; }
    .waypoint .wp-arrow { width:26px; height:26px; }
    .waypoint span { font:700 16px/1.2 var(--grot); font-stretch:82%; white-space:nowrap; text-shadow:var(--lift); }

    @media(max-width:600px) {
      #hud.combat-hud { --x:14px; --y:max(14px,env(safe-area-inset-bottom)); }
      #hud.combat-hud #center-hud { top:14px; width:calc(100vw - 170px); }
      #hud.combat-hud #wave-badge { font-size:27px; } #hud.combat-hud #objective { font-size:15px; }
      #encounter-progress { width:130px; } #encounter-summary { left:140px; font-size:14px; }
      #hud.combat-hud #minimap-canvas { width:146px; height:130px; }
      #tracker-caption { top:134px; } #hud.combat-hud #kill-feed { top:160px; width:160px; }
      #hud.combat-hud #hp-val { font-size:58px; }
      #hud.combat-hud #pack-prompt { top:55%; }
    }
    body.touch-device #hud.combat-hud #bottom-hud { bottom:170px; }
    @media(max-height:500px) {
      #hud.combat-hud #center-hud { top:10px; }
      #hud.combat-hud #wave-badge { font-size:26px; }
      #hud.combat-hud #minimap-canvas { width:146px; height:130px; }
      #tracker-caption { top:132px; } #hud.combat-hud #kill-feed { top:156px; }
      #hud.combat-hud #hp-val { font-size:52px; }
      /* A phone held sideways: health left, ammo just left of the buttons, the chart small enough to clear them. */
      body.touch-device #hud.combat-hud #bottom-hud { bottom:0; left:0; right:292px; }
      body.touch-device #hud.combat-hud #minimap-canvas { width:119px; height:106px; }
      body.touch-device #hud.combat-hud #kill-feed { display:none; }
    }
  ` + HUD_ICON_CSS + RELAY_GLITCH_CSS;
  doc.head.append(style);
  const glitch = createRelayGlitch(root);
  return (state: GameHudState) => {
    const pvp = String(state.pvp); if (root.dataset.pvp !== pvp) root.dataset.pvp = pvp;
    const ratio = state.hp / Math.max(1, state.maxHp);
    const conditionName = state.unlimitedHealth || (state.spawnShieldSeconds || 0) > 0 ? 'protected' : state.hp <= 0 ? 'down' : ratio <= .3 ? 'critical' : ratio <= .6 ? 'wounded' : 'stable';
    if (root.dataset.health !== conditionName) root.dataset.health = conditionName;
    setTextIfChanged(condition, conditionName === 'protected' && (state.spawnShieldSeconds || 0) > 0
      ? `Wave shield ${Math.ceil(state.spawnShieldSeconds!)}s`
      : { protected:'Invulnerable', down:'Downed', critical:'Find cover', wounded:'Hurt', stable:'Steady' }[conditionName]);
    const slow = state.slow, slowing = !!slow && slow.left > 0;
    const slowState = !slow ? 'none' : slowing ? 'on' : slow.recharge > 0 ? 'charging' : 'ready';
    if (equipment.dataset.slow !== slowState) equipment.dataset.slow = slowState;
    const slowKey = doc.body.classList.contains('touch-device') ? '' : `${state.slowKey || 'G'}  `;
    setTextIfChanged(equipment, slowState === 'charging' ? `Slow time in ${Math.ceil(slow!.recharge)}s` : slowState === 'none' ? '' : `${slowKey}Slow time`);
    // What is left of it: a line under the crosshair, closing in from both ends.
    if (slowing) slowLine.style.transform = `scaleX(${(slow!.left / SLOW_SECONDS).toFixed(3)})`;
    if (slowLine.hidden === slowing) slowLine.hidden = !slowing;
    const relay = state.relayProgress !== undefined;
    setTextIfChanged(tracker, relay && Number.isFinite(state.objectiveDistance)
      ? `Objective ${Math.round(state.objectiveDistance!)} m`
      : state.nearestHostile !== undefined ? `Nearest ${Math.round(state.nearestHostile)} m` : 'Chart');
    root.dataset.relay = String(relay);
    const inRelay = relay && !state.pvp && state.hp > 0 && (state.objectiveDistance ?? Infinity) <= RELAY_RADIUS;
    glitch(inRelay ? { progress: state.relayProgress! / RELAY_UPLOAD_SECONDS, contested: !!state.contested } : null);
    root.dataset.blackout = String(!!state.blackout);
    setTextIfChanged(eyebrow, state.pvp ? 'MULTIPLAYER' : relay ? state.contested ? 'RELAY CONTESTED' : 'SECURE THE RELAY' : state.blackout ? 'BLACKOUT' : 'SITE STATUS');
    setTextIfChanged(remaining, relay ? `${Math.floor(state.relayProgress!)} of ${RELAY_UPLOAD_SECONDS} s` : `${Math.max(0, state.total - state.killed)} left`);
    const value = Math.round(Math.max(0, Math.min(1, relay ? state.relayProgress! / RELAY_UPLOAD_SECONDS : state.total > 0 ? state.killed / state.total : 0)) * 100);
    const width = `${value}%`; if (fill.style.width !== width) { fill.style.width = width; boat.style.left = width; }
    if (progress.getAttribute('aria-valuenow') !== String(value)) progress.setAttribute('aria-valuenow', String(value));
    progress.hidden = state.pvp;
    const contested = String(!!state.contested); if (root.dataset.contested !== contested) root.dataset.contested = contested;
  };
}
