import { GUN_SPECS, type GunType, type GunState } from './gun_config';
import { setTextIfChanged } from './dom_ui';
import { AIM_PROFILES } from './weapon_ads';

/** Augments existing ammo IDs, preserving both entry pages and existing HUD consumers. */
export function createWeaponHud(doc = document) {
  const panel = doc.querySelector<HTMLElement>('#bottom-hud .hud-block.end');
  if (!panel) return () => {};
  const style = doc.createElement('style');
  style.textContent = `
    /* The magazine is a strip off a roll of tickets: one stub a round, torn off as you fire. */
    #bottom-hud .weapon-readout { display:grid; grid-template-columns:auto 1fr; align-items:end; width:264px; min-width:0; padding:0; box-sizing:border-box; color:var(--paint,#edf1e8); }
    #bottom-hud .weapon-readout > * { grid-column:1 / -1; }
    #bottom-hud .weapon-readout #weapon-val { grid-area:1 / 1; margin:0; padding:9px 0 0 14px; font:700 17px/1.1 var(--grot); letter-spacing:0; text-transform:none; text-align:left; color:var(--paint,#edf1e8); text-shadow:none!important; white-space:nowrap; }
    .weapon-heading { grid-area:1 / 2!important; justify-self:end; padding-right:14px; font:800 16px/1.1 var(--grot); font-stretch:80%; color:var(--buoy); }
    .weapon-heading span:first-child,.weapon-labels { display:none; }
    #bottom-hud .weapon-readout #ammo-val { display:flex; align-items:baseline; gap:10px; margin:0; padding:3px 14px 7px; font:800 74px/.84 var(--grot); font-stretch:68%; font-variant-numeric:tabular-nums; color:var(--paint,#edf1e8); letter-spacing:-.01em; }
    #bottom-hud .weapon-readout .ammo-reserve { font:600 26px/1 var(--grot); font-stretch:75%; color:var(--shallow); opacity:1; letter-spacing:0; }
    .weapon-readout .weapon-meter { display:flex; gap:2px; height:20px; margin:0 14px 10px; }
    .weapon-readout .weapon-meter i { flex:0 1 20px; min-width:0; background:var(--hull-deep); }
    .weapon-readout .weapon-meter i.filled { background:var(--yellow); }
    .weapon-readout .weapon-status { padding:5px 14px; font:700 15px/1.25 var(--grot); font-stretch:85%; color:var(--ink); background:var(--shallow); }
    /* The sight name is only news while aiming from empty hands; ammo trouble always shows. */
    .weapon-readout[data-ammo-state="ready"]:not([data-flame="true"]) .weapon-status { display:none; }
    .weapon-readout[data-ammo-state="low"] .weapon-status { background:var(--buoy); }
    .weapon-readout[data-ammo-state="empty"] .weapon-status { color:#fff; background:var(--lead); }
    #bottom-hud .weapon-readout[data-ammo-state="low"] #ammo-val,#bottom-hud .weapon-readout[data-ammo-state="empty"] #ammo-val { color:var(--buoy); }
    #bottom-hud .weapon-readout #reload-bar-wrap { width:auto; height:5px; margin:0; border:0; display:none; background:var(--hull-deep); }
    #bottom-hud .weapon-readout[data-ammo-state="reloading"] #reload-bar-wrap { display:block; opacity:1; }
    .weapon-readout #reload-bar { background:var(--yellow); }
    .weapon-readout[data-flame="true"] .weapon-meter i.filled { background:var(--orange); }
    .weapon-readout[data-unlimited="true"] .ammo-reserve,.weapon-readout[data-unlimited="true"] .weapon-meter { display:none!important; }
    .weapon-readout[data-flame="true"] .ammo-reserve { display:none!important; }
    #weapon-slots { display:flex; flex-wrap:wrap; gap:1px; pointer-events:none; background:var(--hull-deep); }
    #weapon-slots span { flex:1; display:inline-flex; align-items:center; justify-content:center; min-width:34px; height:26px; padding:0 7px; font:700 14px/1 var(--grot); font-stretch:80%; color:var(--paint,#edf1e8); background:var(--hull-seam); }
    #weapon-slots span[aria-current="true"] { color:var(--ink); background:var(--yellow); }
    @media(max-width:600px) {
      #bottom-hud .weapon-readout #ammo-val { font-size:46px; }
      #bottom-hud .weapon-readout .ammo-reserve { font-size:20px; }
      #bottom-hud .weapon-readout #weapon-val { font-size:14px; white-space:normal; }
      .weapon-readout .weapon-status { font-size:13px; }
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
