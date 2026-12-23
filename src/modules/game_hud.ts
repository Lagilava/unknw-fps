import { setTextIfChanged } from './dom_ui';

import { RELAY_UPLOAD_SECONDS } from './gameplay_pacing';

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
  const style = doc.createElement('style');
  style.textContent = `
    /* No boxes: type sits on the world, with soft shade only in the corners it needs.
       The fonts ship with the OS (nothing is downloaded): Bahnschrift on Windows. */
    #hud.combat-hud { --ui:#f4f8fc; --ui-dim:#c3d2e0; --ui-accent:#8fd0ff; --ui-font:Bahnschrift,'DIN Alternate','Roboto Condensed','Segoe UI',system-ui,sans-serif; --edge-x:max(32px,env(safe-area-inset-left)); --edge-y:max(26px,env(safe-area-inset-bottom)); font-family:var(--ui-font); font-variant-numeric:tabular-nums; color:var(--ui); }
    #hud.combat-hud[data-relay="true"] { --ui-accent:#79e3d6; }
    #hud.combat-hud[data-blackout="true"] { --ui-accent:#c9d2e6; }
    #hud.combat-hud[data-contested="true"] { --ui-accent:#ffb767; }
    #hud.combat-hud::before { content:''; display:block; position:absolute; inset:0; pointer-events:none; background:
      radial-gradient(34% 30% at 0 100%,rgba(3,7,12,.62),transparent 100%),
      radial-gradient(34% 30% at 100% 100%,rgba(3,7,12,.62),transparent 100%),
      radial-gradient(44% 20% at 50% -2%,rgba(3,7,12,.42),transparent 100%); }
    #hud.combat-hud > * { text-shadow:0 1px 2px rgba(0,0,0,.85),0 0 10px rgba(0,0,0,.5); }

    #hud.combat-hud #center-hud { position:absolute; left:50%; top:max(18px,env(safe-area-inset-top)); transform:translateX(-50%); width:min(440px,calc(100vw - 32px)); min-width:0; display:flex; flex-direction:column; align-items:center; gap:0; padding:0; margin:0; background:none; border:0; filter:none; }
    #hud.combat-hud #center-hud::before,#hud.combat-hud #center-hud::after { display:none; }
    #mission-header { display:flex; align-items:baseline; justify-content:center; gap:22px; }
    #hud.combat-hud #wave-badge,#hud.combat-hud #score-badge { clip-path:none; border:0; padding:0; margin:0; background:none; box-shadow:none; backdrop-filter:none; font:600 12px/1 var(--ui-font); letter-spacing:.24em; color:var(--ui-dim); }
    #hud.combat-hud #wave-badge { color:var(--ui-accent); }
    #hud.combat-hud #wave-val,#hud.combat-hud #score-val { font:700 22px/1 var(--ui-font); letter-spacing:.02em; color:#fff; margin-left:2px; }
    #hud.combat-hud .score-best,#mission-caption { display:none; }
    #hud.combat-hud #objective { font:700 17px/1.3 var(--ui-font); letter-spacing:.14em; text-transform:uppercase; text-align:center; min-width:0; margin:8px 0 0; padding:0; border:0; background:none; box-shadow:none; clip-path:none; backdrop-filter:none; color:var(--ui); overflow-wrap:anywhere; }
    #hud.combat-hud #objective::before,#hud.combat-hud #objective::after { display:none; }
    #encounter-progress { width:240px; max-width:70%; height:3px; margin-top:8px; background:rgba(255,255,255,.22); box-shadow:0 1px 3px rgba(0,0,0,.5); }
    #encounter-progress-fill { height:100%; width:0; background:var(--ui-accent); box-shadow:0 0 8px var(--ui-accent); transition:width .2s linear; }
    #encounter-summary { display:flex; justify-content:center; gap:14px; margin-top:6px; color:var(--ui-dim); font:600 12px/1.2 var(--ui-font); letter-spacing:.08em; }
    #enemies-remaining { color:#fff; }
    #hud.combat-hud #kills-val { display:inline; font:inherit; color:inherit; text-shadow:none; }
    #hud.combat-hud[data-relay="true"] #enemies-cleared { display:none; }
    #hud.combat-hud[data-pvp="true"] #objective,#hud.combat-hud[data-pvp="true"] #wave-badge,#hud.combat-hud[data-pvp="true"] #encounter-summary { display:none; }

    #hud.combat-hud .xhair-seg { background:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }
    #hud.combat-hud #xhair-dot { background:#fff; border-color:#fff; box-shadow:0 0 0 1px rgba(0,0,0,.75); }

    #hud.combat-hud #minimap-canvas { top:max(22px,env(safe-area-inset-top)); right:max(26px,env(safe-area-inset-right)); width:184px; height:184px; transform:none!important; box-shadow:0 8px 28px rgba(0,0,0,.4)!important; border-radius:50%; opacity:.94; }
    /* Only a blackout needs the radar caption: it reads the nearest hostile's distance. */
    #tracker-caption { display:none; position:absolute; top:calc(max(22px,env(safe-area-inset-top)) + 192px); right:max(26px,env(safe-area-inset-right)); width:184px; text-align:center; font:700 11px/1.2 var(--ui-font); letter-spacing:.14em; color:var(--ui-dim); }
    #hud.combat-hud[data-blackout="true"] #tracker-caption { display:block; }

    #hud.combat-hud #bottom-hud { display:flex; justify-content:space-between; align-items:flex-end; gap:16px; padding:0 var(--edge-x) var(--edge-y); background:none!important; transform:none; }
    #hud.combat-hud .hud-block { border:0!important; border-radius:0!important; background:none!important; box-shadow:none!important; clip-path:none!important; backdrop-filter:none; min-width:0; padding:0; box-sizing:border-box; }
    #hud.combat-hud .hud-block::before,#hud.combat-hud .hud-block::after { display:none; }
    #hud.combat-hud .health-readout { width:290px; display:grid; grid-template-columns:auto 1fr auto; column-gap:10px; row-gap:7px; align-items:end; text-align:left; }
    #hud.combat-hud .health-readout .hud-label { display:none; }
    #hud.combat-hud #hp-val { grid-area:1 / 1; font:700 56px/.82 var(--ui-font); color:#fff; letter-spacing:0; }
    #health-condition { grid-area:1 / 2; justify-self:start; padding-bottom:1px; font:600 12px/1.2 var(--ui-font); letter-spacing:.2em; text-transform:uppercase; color:var(--ui-dim); }
    #hud.combat-hud[data-health="stable"] #health-condition { visibility:hidden; }
    #hud.combat-hud #hp-bar-wrap { grid-column:1 / -1; width:100%; height:10px; margin:0; border:0; background:rgba(255,255,255,.18); transform:none; -webkit-mask:repeating-linear-gradient(90deg,#000 0 27px,transparent 27px 29px); mask:repeating-linear-gradient(90deg,#000 0 27px,transparent 27px 29px); }
    #hud.combat-hud #hp-bar { height:100%; background:#eef7ff; }
    #hud.combat-hud[data-health="wounded"] #hp-bar { background:#ffd48a; }
    #hud.combat-hud[data-health="critical"] #hp-val,#hud.combat-hud[data-health="critical"] #health-condition { color:#ff8b7e; }
    #hud.combat-hud[data-health="critical"] #hp-bar { background:#ff6f61; }
    #hud.combat-hud #sprint-status { display:none; }
    #hud.combat-hud #stamina-bar-wrap { grid-column:1 / -1; width:100%; height:2px; margin:-4px 0 0; transform:none; }
    #equipment-readout { grid-column:1 / 3; margin-top:4px; font:600 12px/1.4 var(--ui-font); letter-spacing:.14em; color:var(--ui); }
    #equipment-readout[data-ready="false"] { color:#8fa3b5; }
    #wallet-readout { grid-column:3; justify-self:end; display:flex; align-items:baseline; gap:6px; margin-top:4px; font:600 11px/1.4 var(--ui-font); letter-spacing:.14em; color:#f3cf74; }
    #hud.combat-hud #xp-val { font:700 17px/1 var(--ui-font); color:#f3cf74; letter-spacing:.02em; }
    #hud.combat-hud #perk-row { grid-column:1 / -1; flex-wrap:wrap; }
    #hud.combat-hud #bottom-hud .weapon-readout { width:290px; background:none!important; }

    #hud.combat-hud #kill-feed { position:fixed; top:auto; bottom:190px; right:var(--edge-x); left:auto; width:250px; max-width:calc(100vw - 48px); text-align:right; align-items:flex-end; margin:0; font-size:12px; }
    #hud.combat-hud #streak-block { position:fixed; top:26%; left:50%; transform:translateX(-50%); margin:0; font-size:13px; }
    #hud.combat-hud #pack-prompt { position:fixed; top:64%; left:50%; max-width:min(440px,85vw); transform:translate(-50%,0); margin:0; font-size:13px; }
    #hud.combat-hud #pack-prompt-key,#hud.combat-hud #pack-prompt.pop,#hud.combat-hud #streak-block.active { animation:none; }
    #hud.combat-hud .kill-entry { white-space:normal; overflow-wrap:anywhere; max-width:100%; }

    @media(max-width:600px) {
      #hud.combat-hud { --edge-x:12px; --edge-y:max(12px,env(safe-area-inset-bottom)); }
      #hud.combat-hud #center-hud { left:12px; top:14px; transform:none; width:calc(100vw - 164px); align-items:flex-start; }
      #mission-header { justify-content:flex-start; gap:12px; }
      #hud.combat-hud #objective { font-size:13px; text-align:left; letter-spacing:.08em; }
      #encounter-summary { flex-wrap:wrap; justify-content:flex-start; font-size:11px; }
      #hud.combat-hud #minimap-canvas { right:12px; top:12px; width:128px; height:128px; }
      #tracker-caption { top:146px; right:12px; width:128px; font-size:10px; }
      #hud.combat-hud .health-readout { width:46%; flex:0 1 46%; }
      #hud.combat-hud #bottom-hud .weapon-readout { width:48%; flex:0 1 48%; }
      #hud.combat-hud #hp-val { font-size:40px; }
      #wallet-readout { grid-column:1 / -1; justify-self:start; }
      #equipment-readout { grid-column:1 / -1; font-size:10px; }
      #hud.combat-hud #kill-feed { bottom:160px; width:180px; }
      #hud.combat-hud #pack-prompt { top:55%; }
    }
    body.touch-device #hud.combat-hud #bottom-hud { bottom:170px; }
    @media(max-height:500px) {
      #hud.combat-hud #center-hud { top:8px; }
      #hud.combat-hud #minimap-canvas { width:120px; height:120px; top:10px; }
      #tracker-caption { top:134px; width:120px; }
      #hud.combat-hud #hp-val { font-size:36px; }
      #hud.combat-hud #kill-feed { bottom:120px; }
      body.touch-device #hud.combat-hud #bottom-hud { bottom:0; left:100px; right:100px; }
    }
  `;
  doc.head.append(style);
  return (state: GameHudState) => {
    const pvp = String(state.pvp); if (root.dataset.pvp !== pvp) root.dataset.pvp = pvp;
    const ratio = state.hp / Math.max(1, state.maxHp);
    const conditionName = state.unlimitedHealth || (state.spawnShieldSeconds || 0) > 0 ? 'protected' : state.hp <= 0 ? 'down' : ratio <= .3 ? 'critical' : ratio <= .6 ? 'wounded' : 'stable';
    if (root.dataset.health !== conditionName) root.dataset.health = conditionName;
    setTextIfChanged(condition, conditionName === 'protected' && (state.spawnShieldSeconds || 0) > 0
      ? `Wave shield ${Math.ceil(state.spawnShieldSeconds!)}s`
      : { protected:'Invulnerable', down:'Downed', critical:'Find cover', wounded:'Wounded', stable:'Stable' }[conditionName]);
    const grenadeKey = doc.body.classList.contains('touch-device') ? '' : `[${state.grenadeKey || 'G'}]  `;
    const ready = String(state.grenadeCooldown <= 0); if (equipment.dataset.ready !== ready) equipment.dataset.ready = ready;
    setTextIfChanged(equipment, state.grenadeCooldown > 0 ? `${grenadeKey}GRENADE  ${Math.ceil(state.grenadeCooldown)}s` : `${grenadeKey}GRENADE`);
    const relay = state.relayProgress !== undefined;
    setTextIfChanged(tracker, relay && Number.isFinite(state.objectiveDistance)
      ? `OBJECTIVE  ${Math.round(state.objectiveDistance!)}m`
      : state.nearestHostile !== undefined ? `NEAREST HOSTILE  ${Math.round(state.nearestHostile)}m` : 'TACTICAL MAP');
    root.dataset.relay = String(relay);
    root.dataset.blackout = String(!!state.blackout);
    setTextIfChanged(eyebrow, state.pvp ? 'MULTIPLAYER' : relay ? state.contested ? 'RELAY CONTESTED' : 'SECURE THE RELAY' : state.blackout ? 'BLACKOUT' : 'SITE STATUS');
    setTextIfChanged(remaining, relay ? `${Math.floor(state.relayProgress!)} / ${RELAY_UPLOAD_SECONDS}s secured` : `${Math.max(0, state.total - state.killed)} HOSTILES`);
    const value = Math.round(Math.max(0, Math.min(1, relay ? state.relayProgress! / RELAY_UPLOAD_SECONDS : state.total > 0 ? state.killed / state.total : 0)) * 100);
    const width = `${value}%`; if (fill.style.width !== width) fill.style.width = width;
    if (progress.getAttribute('aria-valuenow') !== String(value)) progress.setAttribute('aria-valuenow', String(value));
    progress.hidden = state.pvp;
    const contested = String(!!state.contested); if (root.dataset.contested !== contested) root.dataset.contested = contested;
  };
}
