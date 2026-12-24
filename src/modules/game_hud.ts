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
  // Health is the waterline: it climbs up the bottom of the screen as you are hurt, so you
  // feel it at the edge of your eye. Only its transform moves.
  const water = make('waterline'); water.setAttribute('aria-hidden', 'true');
  const swell = (cls: string) => `<svg class="${cls}" viewBox="0 0 1600 20" preserveAspectRatio="none"><path d="M0 20V10${'q50 -14 100 0t100 0'.repeat(8)}V20Z"/><path class="crest" d="M0 10${'q50 -14 100 0t100 0'.repeat(8)}"/></svg>`;
  water.innerHTML = swell('far') + swell('near');
  root.prepend(water);
  // The wave's progress is a crossing: the boat reaches the far pier when it is done.
  progress.insertAdjacentHTML('beforeend', BOAT);
  const boat = progress.querySelector<SVGElement>('.boat')!;
  const style = doc.createElement('style');
  style.textContent = `
    /* No plates, no cards: everything is lettered straight onto the view and kept to the edges.
       Shapes that stay: the waterline, the sea chart cut to the ship's bow, the ticket stubs. */
    #hud.combat-hud { --x:max(30px,env(safe-area-inset-left)); --y:max(24px,env(safe-area-inset-bottom)); --lift:0 0 2px rgba(5,18,15,.95),0 1px 3px rgba(5,18,15,.85),0 0 14px rgba(5,18,15,.45);
      font-family:var(--grot); font-variant-numeric:tabular-nums; color:#fff; text-shadow:var(--lift); }
    #hud.combat-hud::before { display:none; }

    #waterline { position:fixed; left:0; right:0; bottom:0; height:25vh; z-index:0; pointer-events:none; background:linear-gradient(rgba(33,120,140,.36),rgba(8,58,74,.66)); transform:translateY(calc((1 - var(--flood,0)) * 100% + 24px * (1 - min(1,var(--flood,0) * 40)))); transition:transform .7s cubic-bezier(.3,.1,.2,1); }
    #waterline svg { position:absolute; left:0; bottom:calc(100% - 1px); width:calc(100% + 200px); height:16px; fill:rgba(33,120,140,.36); animation:swell 6s linear infinite; }
    #waterline .far { height:26px; opacity:.55; animation-duration:11s; animation-direction:reverse; }
    #waterline .crest { fill:none; stroke:#e4f4f3; stroke-width:2; vector-effect:non-scaling-stroke; }
    @keyframes swell { to { transform:translateX(-200px); } }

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
    #hud.combat-hud .health-readout { width:auto; display:grid; grid-template-columns:auto auto; justify-content:start; align-items:end; column-gap:16px; text-align:left; }
    #hud.combat-hud .health-readout .hud-label,#hud.combat-hud #sprint-status,#hud.combat-hud #hp-bar-wrap { display:none; }
    #hud.combat-hud #hp-val { grid-area:3 / 1 / 5 / 2; font:800 88px/.74 var(--grot); font-stretch:64%; color:#fff; letter-spacing:-.015em; text-shadow:var(--lift)!important; }
    #health-condition { grid-area:2 / 1 / 3 / 3; margin-bottom:12px; font:700 18px/1.2 var(--grot); white-space:nowrap; }
    #hud.combat-hud:is([data-health="stable"],[data-health="wounded"]) #health-condition { display:none; }
    #hud.combat-hud[data-health="critical"] :is(#hp-val,#health-condition) { color:var(--buoy); }
    #hud.combat-hud #stamina-bar-wrap { grid-area:5 / 1; width:100%; height:3px; margin:9px 0 0; border:0; transform:none; background:rgba(255,255,255,.35); }
    #hud.combat-hud #stamina-bar { background:#fff; box-shadow:none; }
    #hud.combat-hud #stamina-bar-wrap:has(> [style*="width: 100%"]),#hud.combat-hud #stamina-bar-wrap:has(> :not([style*="width"])) { visibility:hidden; }
    #wallet-readout { grid-area:3 / 2; display:flex; flex-direction:row-reverse; justify-content:flex-end; align-items:baseline; gap:5px; font:700 17px/1 var(--grot); font-stretch:80%; color:var(--buoy); }
    #hud.combat-hud #xp-val { font:800 24px/1 var(--grot); font-stretch:72%; color:inherit; letter-spacing:0; text-shadow:inherit; }
    #equipment-readout { grid-area:4 / 2; margin-top:7px; font:600 17px/1 var(--grot); font-stretch:85%; white-space:pre; }
    #equipment-readout[data-ready="false"] { opacity:.6; }
    #hud.combat-hud #perk-row { grid-area:1 / 1 / 2 / 3; display:flex; flex-wrap:wrap; gap:4px 14px; margin:0 0 12px; padding:0; border:0; }
    #perk-row > div { font:700 16px/1.1 var(--grot); font-stretch:85%; border-bottom:3px solid var(--perk,var(--lead)); padding-bottom:2px; }

    #hud.combat-hud #streak-block { position:fixed; top:25%; left:50%; transform:translateX(-50%) rotate(-3deg); margin:0; padding:0; font:900 40px/1 var(--slab); letter-spacing:-.035em; text-transform:lowercase; color:var(--buoy); background:none; border:0; border-radius:0; text-shadow:var(--lift); }
    #hud.combat-hud #streak-val { display:inline-block; }
    #hud.combat-hud #streak-val::first-letter { text-transform:uppercase; }
    #hud.combat-hud #pack-prompt { position:fixed; top:63%; left:50%; gap:12px; max-width:min(460px,85vw); transform:translate(-50%,0); margin:0; padding:0; color:#fff; background:none; border:0; border-radius:0; box-shadow:none; text-shadow:var(--lift); }
    #hud.combat-hud #pack-prompt-key { width:34px; height:34px; font:800 20px/1 var(--grot); color:var(--ink); background:#fff; border:0; border-radius:0; box-shadow:0 1px 4px rgba(5,18,15,.7); text-shadow:none; }
    #pack-prompt-action { display:inline-block; font:800 21px/1.1 var(--slab); letter-spacing:-.015em; text-transform:lowercase; color:#fff; }
    #pack-prompt-action::first-letter { text-transform:uppercase; }
    #hud.combat-hud #pack-prompt-cost { font:600 17px/1.25 var(--grot); letter-spacing:0; color:var(--buoy); opacity:1; }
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
      body.touch-device #hud.combat-hud #bottom-hud { bottom:0; left:100px; right:100px; }
    }
  `;
  doc.head.append(style);
  return (state: GameHudState) => {
    const pvp = String(state.pvp); if (root.dataset.pvp !== pvp) root.dataset.pvp = pvp;
    const ratio = state.hp / Math.max(1, state.maxHp);
    const flood = String(state.unlimitedHealth ? 0 : Math.round((1 - Math.max(0, Math.min(1, ratio))) * 100) / 100);
    if (water.dataset.flood !== flood) { water.dataset.flood = flood; water.style.setProperty('--flood', flood); }
    const conditionName = state.unlimitedHealth || (state.spawnShieldSeconds || 0) > 0 ? 'protected' : state.hp <= 0 ? 'down' : ratio <= .3 ? 'critical' : ratio <= .6 ? 'wounded' : 'stable';
    if (root.dataset.health !== conditionName) root.dataset.health = conditionName;
    setTextIfChanged(condition, conditionName === 'protected' && (state.spawnShieldSeconds || 0) > 0
      ? `Wave shield ${Math.ceil(state.spawnShieldSeconds!)}s`
      : { protected:'Invulnerable', down:'Downed', critical:'Find cover', wounded:'Hurt', stable:'Steady' }[conditionName]);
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
    setTextIfChanged(remaining, relay ? `${Math.floor(state.relayProgress!)} of ${RELAY_UPLOAD_SECONDS} s` : `${Math.max(0, state.total - state.killed)} left`);
    const value = Math.round(Math.max(0, Math.min(1, relay ? state.relayProgress! / RELAY_UPLOAD_SECONDS : state.total > 0 ? state.killed / state.total : 0)) * 100);
    const width = `${value}%`; if (fill.style.width !== width) { fill.style.width = width; boat.style.left = width; }
    if (progress.getAttribute('aria-valuenow') !== String(value)) progress.setAttribute('aria-valuenow', String(value));
    progress.hidden = state.pvp;
    const contested = String(!!state.contested); if (root.dataset.contested !== contested) root.dataset.contested = contested;
  };
}
