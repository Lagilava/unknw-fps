import { GUN_SPECS, type GunType, type GunState } from './gun_config';
import { setTextIfChanged } from './dom_ui';
import { AIM_PROFILES } from './weapon_ads';

/** Augments existing ammo IDs, preserving both entry pages and existing HUD consumers. */
export function createWeaponHud(doc = document) {
  const panel = doc.querySelector<HTMLElement>('#bottom-hud .hud-block.end');
  if (!panel) return () => {};
  const style = doc.createElement('style');
  style.textContent = `
    /* The magazine is a run of ticket stubs, torn off from the left as you fire. No plate behind it. */
    #bottom-hud .weapon-readout { display:flex; flex-direction:column; align-items:flex-end; width:auto; padding:0; color:#fff; text-align:right; }
    #bottom-hud .weapon-readout #weapon-val { order:1; margin:0; font:800 21px/1.1 var(--slab); letter-spacing:-.015em; text-transform:none; color:#fff; text-shadow:var(--lift)!important; white-space:nowrap; }
    .weapon-heading { order:0; font:800 17px/1.2 var(--grot); font-stretch:80%; color:var(--buoy); }
    .weapon-heading span:first-child,.weapon-labels { display:none; }
    .weapon-readout .weapon-meter { order:2; display:flex; justify-content:flex-end; gap:3px; height:19px; margin:9px 0 15px; }
    .weapon-readout .weapon-meter i { width:7px; background:rgba(5,18,15,.4); }
    .weapon-readout .weapon-meter i.filled { background:var(--yellow); box-shadow:0 0 0 1px rgba(5,18,15,.75); }
    .weapon-readout .weapon-meter i:nth-child(3n+1) { transform:rotate(3deg); }
    .weapon-readout .weapon-meter i:nth-child(4n+2) { transform:translateY(-1px) rotate(-3deg); }
    #bottom-hud .weapon-readout #ammo-val { order:3; display:flex; align-items:baseline; gap:12px; margin:0; font:800 88px/.74 var(--grot); font-stretch:64%; font-variant-numeric:tabular-nums; letter-spacing:-.015em; color:#fff; text-shadow:var(--lift)!important; }
    #bottom-hud .weapon-readout .ammo-reserve { font:700 32px/1 var(--grot); font-stretch:70%; color:#fff; opacity:.8; letter-spacing:0; font-size:0; }
    #bottom-hud .weapon-readout .ammo-reserve span { font-size:32px; }
    .weapon-readout .weapon-status { display:none; }
    /* Ammo trouble is said where you are looking. */
    .weapon-readout:is([data-ammo-state="empty"],[data-ammo-state="low"]) .weapon-status { display:block; position:fixed; left:50%; top:57%; transform:translateX(-50%); font:800 20px/1.2 var(--slab); letter-spacing:-.015em; white-space:nowrap; color:#fff; text-shadow:var(--lift); }
    .weapon-readout[data-ammo-state="empty"] .weapon-status { color:var(--buoy); }
    #bottom-hud .weapon-readout:is([data-ammo-state="low"],[data-ammo-state="empty"]) #ammo-mag { color:var(--buoy); }
    #bottom-hud .weapon-readout #reload-bar-wrap { order:4; width:100%; min-width:120px; height:3px; margin:9px 0 0; border:0; visibility:hidden; background:rgba(255,255,255,.35); }
    #bottom-hud .weapon-readout[data-ammo-state="reloading"] #reload-bar-wrap { visibility:visible; opacity:1; }
    .weapon-readout #reload-bar { background:var(--yellow); }
    .weapon-readout[data-flame="true"] .weapon-meter i.filled { background:var(--orange); }
    .weapon-readout[data-unlimited="true"] .ammo-reserve,.weapon-readout[data-unlimited="true"] .weapon-meter,.weapon-readout[data-flame="true"] .ammo-reserve { display:none!important; }
    /* What you carry shows for a moment when it changes, then gets out of the way. */
    #weapon-slots { position:absolute; right:var(--x); bottom:calc(var(--y) + 154px); display:flex; gap:16px; pointer-events:none; opacity:0; }
    #weapon-slots.changed { animation:slotsShow 2.8s linear; }
    @keyframes slotsShow { 0%,80% { opacity:1; } }
    #weapon-slots span { font:700 17px/1 var(--grot); font-stretch:82%; color:#fff; opacity:.8; }
    #weapon-slots span[aria-current="true"] { color:var(--buoy); opacity:1; }
    @media(max-width:600px),(max-height:500px) {
      #bottom-hud .weapon-readout #ammo-val { font-size:58px; }
      #bottom-hud .weapon-readout .ammo-reserve span { font-size:22px; }
      #bottom-hud .weapon-readout #weapon-val { font-size:16px; }
      .weapon-readout .weapon-meter { height:13px; gap:2px; margin:6px 0 11px; } .weapon-readout .weapon-meter i { width:4px; }
      #weapon-slots { bottom:calc(var(--y) + 112px); }
    }
  `;
  doc.head.appendChild(style);
  panel.classList.add('weapon-readout');
  panel.setAttribute('aria-label', 'Equipped weapon');
  const make = (className: string) => { const el = doc.createElement('div'); el.className = className; return el; };
  const heading = make('weapon-heading');
  const code = doc.createElement('span'), tier = doc.createElement('span');
  heading.append(code, tier); panel.prepend(heading);
  const oldLabel = panel.querySelector('.hud-label');
  if (oldLabel) oldLabel.remove();
  const labels = make('weapon-labels');
  const capacity = doc.createElement('span');
  const reserveLabel = doc.createElement('span'); reserveLabel.textContent = 'RESERVE'; reserveLabel.className = 'reserve-label';
  labels.append(capacity, reserveLabel);
  panel.querySelector('#ammo-val')?.before(labels);
  const meter = make('weapon-meter'); meter.setAttribute('aria-hidden', 'true');
  const cells = Array.from({ length: 24 }, () => doc.createElement('i')); meter.append(...cells);
  const status = make('weapon-status');
  panel.querySelector('#ammo-val')?.after(meter);
  meter.after(status);
  let previousGun: GunType | null = null;
  let previousMeter = "";
  // The flamethrower has a fuel tank instead of a magazine; null fuel is unlimited (blackout).
  const showFlame = (fuel: number | null, level: number) => {
    const unlimited = fuel === null, ratio = fuel ?? 1;
    panel.dataset.weapon = 'flamethrower';
    setTextIfChanged(code, 'INCINERATOR');
    setTextIfChanged(tier, level > 0 ? `MK ${level + 1}` : '');
    setTextIfChanged(panel.querySelector('#weapon-val'), 'Flamethrower');
    if (panel.dataset.unlimited !== String(unlimited)) panel.dataset.unlimited = String(unlimited);
    setTextIfChanged(panel.querySelector('#ammo-mag'), unlimited ? '\u221e' : `${Math.ceil(ratio * 100)}%`);
    const state = ratio <= .25 ? 'low' : 'ready';
    if (panel.dataset.ammoState !== state) panel.dataset.ammoState = state;
    const filled = Math.ceil(ratio * cells.length);
    if (previousMeter !== `flame/${filled}`) {
      previousMeter = `flame/${filled}`;
      cells.forEach((cell, i) => { cell.hidden = false; cell.classList.toggle('filled', i < filled); });
    }
    setTextIfChanged(status, unlimited ? 'Unlimited fuel' : 'Fuel refills next wave');
  };
  return (type: GunType, gun: GunState, unlimited: boolean, level: number, flame: { fuel: number | null; level?: number } | null = null) => {
    if (String(!!flame) !== panel.dataset.flame) { panel.dataset.flame = String(!!flame); previousGun = null; previousMeter = ''; }
    if (flame) { showFlame(flame.fuel, flame.level || 0); return; }
    if (previousGun !== type) {
      previousGun = type; panel.dataset.weapon = type;
      setTextIfChanged(code, type === 'akimbo' ? 'MACHINE PISTOL' : type.toUpperCase());
    }
    setTextIfChanged(tier, level > 0 ? `MK ${level + 1}` : "");
    const displayName = type === 'pistol' ? 'Sidearm' : GUN_SPECS[type].name;
    setTextIfChanged(panel.querySelector("#weapon-val"), displayName);
    if (panel.dataset.unlimited !== String(unlimited)) panel.dataset.unlimited = String(unlimited);
    setTextIfChanged(panel.querySelector("#ammo-mag"), unlimited ? "\u221e" : gun.mag);
    setTextIfChanged(panel.querySelector("#ammo-reserve"), gun.ammo);
    setTextIfChanged(capacity, unlimited ? "AMMUNITION" : `MAG / ${gun.magSize}`);
    const ratio = unlimited ? 1 : Math.max(0, Math.min(1, gun.mag / Math.max(1, gun.magSize)));
    const state = gun.reloadTimer > 0 ? 'reloading' : unlimited ? 'ready' : gun.mag <= 0 ? 'empty' : ratio <= .25 ? 'low' : 'ready';
    if (panel.dataset.ammoState !== state) panel.dataset.ammoState = state;
    const count = Math.min(24, Math.max(1, gun.magSize));
    const filled = Math.ceil(ratio * count);
    if (previousMeter !== `${count}/${filled}/${unlimited}`) {
      previousMeter = `${count}/${filled}/${unlimited}`;
      cells.forEach((cell, i) => { cell.hidden = i >= count; cell.classList.toggle('filled', i < filled); });
    }
    setTextIfChanged(status, state === 'reloading' ? `Reloading, ${gun.reloadTimer.toFixed(1)}s` : unlimited ? 'Unlimited ammo' : state === 'empty' ? gun.ammo > 0 ? 'Empty, reload' : 'Out of ammo, switch weapon' : state === 'low' ? gun.ammo > 0 ? 'Low, reload soon' : 'Last rounds' : gun.ammo <= 0 ? 'No spare ammo' : AIM_PROFILES[type].label);
  };
}
