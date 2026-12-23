import { GUNS, GUN_SPECS, type GunType, type GunState } from './gun_config';
import { setTextIfChanged } from './dom_ui';
import { AIM_PROFILES } from './weapon_ads';

const ACCENTS: Record<GunType, string> = {
  pistol:'#9fdcff', rifle:'#62e4c5', shotgun:'#ffbc70', sniper:'#b8b4ff',
  smg:'#7ce9ff', lmg:'#e8cf88', dmr:'#a8c9ff', akimbo:'#f3a6dc', flak:'#ff977c',
};

/** Augments existing ammo IDs, preserving both entry pages and existing HUD consumers. */
export function createWeaponHud(doc = document) {
  const panel = doc.querySelector<HTMLElement>('#bottom-hud .hud-block.end');
  if (!panel) return () => {};
  const style = doc.createElement('style');
  style.textContent = `
    #bottom-hud .weapon-readout { --weapon-accent:#ed9b34; --wf:Bahnschrift,'DIN Alternate','Roboto Condensed','Segoe UI',system-ui,sans-serif; display:flex; flex-direction:column; align-items:flex-end; width:290px; min-width:0; gap:6px; padding:0; background:transparent; box-sizing:border-box; }
    .weapon-heading { display:flex; justify-content:flex-end; gap:8px; width:100%; font:700 11px/1 var(--wf); letter-spacing:.2em; color:var(--weapon-accent); }
    .weapon-heading span:first-child { display:none; }
    #bottom-hud .weapon-readout #weapon-val { font:600 14px/1.1 var(--wf); letter-spacing:.2em; text-transform:uppercase; margin:0; max-width:100%; text-align:right; color:#c3d2e0; }
    .weapon-labels { display:none; }
    #bottom-hud .weapon-readout #ammo-val { width:100%; display:flex; align-items:baseline; justify-content:flex-end; gap:10px; font:700 68px/.85 var(--wf); font-variant-numeric:tabular-nums; color:#fff; letter-spacing:0; }
    #bottom-hud .weapon-readout .ammo-reserve { font:400 24px/1 var(--wf); color:#c3d2e0; opacity:1; letter-spacing:0; }
    .weapon-readout .weapon-meter { display:flex; gap:2px; width:100%; height:6px; }
    .weapon-readout .weapon-meter i { flex:1; background:rgba(255,255,255,.18); }
    .weapon-readout .weapon-meter i.filled { background:var(--weapon-accent); }
    .weapon-readout .weapon-status { width:100%; min-height:14px; text-align:right; font:700 12px/1.2 var(--wf); letter-spacing:.14em; text-transform:uppercase; color:#c3d2e0; }
    /* The sight name is only news while aiming from empty hands; ammo trouble always shows. */
    .weapon-readout[data-ammo-state="ready"]:not([data-flame="true"]) .weapon-status { visibility:hidden; }
    #bottom-hud .weapon-readout[data-ammo-state="low"] #ammo-val,.weapon-readout[data-ammo-state="low"] .weapon-status { color:#ffc477; }
    #bottom-hud .weapon-readout[data-ammo-state="empty"] #ammo-val,.weapon-readout[data-ammo-state="empty"] .weapon-status { color:#ff8a86; }
    #bottom-hud .weapon-readout #reload-bar-wrap { width:100%; height:3px; margin:0; display:none; }
    #bottom-hud .weapon-readout[data-ammo-state="reloading"] #reload-bar-wrap { display:block; opacity:1; }
    .weapon-readout #reload-bar { background:var(--weapon-accent); }
    .weapon-readout[data-unlimited="true"] .ammo-reserve,.weapon-readout[data-unlimited="true"] .weapon-meter { display:none!important; }
    .weapon-readout[data-flame="true"] .ammo-reserve { display:none!important; }
    .weapon-readout #weapon-slots { max-width:100%; margin-top:2px!important; gap:4px!important; }
    .weapon-readout #weapon-slots span { box-shadow:none!important; font:700 11px/1.2 var(--wf)!important; height:19px!important; border-radius:2px; }
    @media(max-width:600px) {
      #bottom-hud .weapon-readout #ammo-val { font-size:46px; }
      #bottom-hud .weapon-readout #weapon-val { font-size:11px; }
      .weapon-readout .weapon-status { font-size:10px; }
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
    panel.style.setProperty('--weapon-accent', '#ff8a35');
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
    setTextIfChanged(status, unlimited ? 'UNLIMITED FUEL' : 'FUEL · REFILLS NEXT WAVE');
  };
  return (type: GunType, gun: GunState, unlimited: boolean, level: number, flame: { fuel: number | null; level?: number } | null = null) => {
    if (String(!!flame) !== panel.dataset.flame) { panel.dataset.flame = String(!!flame); previousGun = null; previousMeter = ''; }
    if (flame) { showFlame(flame.fuel, flame.level || 0); return; }
    const accent = ACCENTS[type] || ACCENTS[GUNS.RIFLE];
    if (previousGun !== type) {
      previousGun = type; panel.dataset.weapon = type;
      panel.style.setProperty('--weapon-accent', accent);
      setTextIfChanged(code, type === 'akimbo' ? 'MACHINE PISTOL' : type.toUpperCase());
    }
    setTextIfChanged(tier, level > 0 ? `MK ${level + 1}` : "");
    const displayName = type === 'pistol' ? 'SIDEARM' : GUN_SPECS[type].name;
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
    setTextIfChanged(status, state === 'reloading' ? `RELOADING · ${gun.reloadTimer.toFixed(1)}s` : unlimited ? 'UNLIMITED AMMO' : state === 'empty' ? gun.ammo > 0 ? 'EMPTY · RELOAD' : 'OUT OF AMMO · SWITCH WEAPON' : state === 'low' ? gun.ammo > 0 ? 'LOW MAGAZINE · RELOAD' : 'LAST ROUNDS · NO RESERVE' : gun.ammo <= 0 ? 'NO RESERVE · CONSERVE AMMO' : AIM_PROFILES[type].label);
  };
}
