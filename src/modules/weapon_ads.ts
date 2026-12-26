import type { GunType } from './gun_config';

type AimProfile = {
  sight: 'post' | 'dot' | 'ring' | 'scope' | 'chevron' | 'bracket';
  label: string;
  /** Camera place over the shoulder when fully aimed: metres right of, above and behind the head. */
  view: [x: number, y: number, z: number];
  pose: { x: number; y: number; z: number; ry: number; rz: number };
};
export const AIM_PROFILES: Record<GunType, AimProfile> = {
  pistol: { sight:'post', label:'IRON SIGHTS', view:[.46, .06, .78], pose:{x:-.015,y:.058,z:.24,ry:-.015,rz:-.006} },
  rifle: { sight:'dot', label:'REFLEX', view:[.56, .03, .74], pose:{x:-.055,y:.045,z:.14,ry:-.055,rz:-.015} },
  shotgun: { sight:'ring', label:'GHOST RING', view:[.58, .03, .80], pose:{x:-.045,y:.04,z:.12,ry:-.045,rz:-.015} },
  sniper: { sight:'scope', label:'PRECISION OPTIC', view:[.52, .05, .74], pose:{x:0,y:0,z:0,ry:0,rz:0} },
  smg: { sight:'dot', label:'COMPACT REFLEX', view:[.54, .04, .76], pose:{x:-.035,y:.052,z:.19,ry:-.028,rz:-.008} },
  lmg: { sight:'bracket', label:'SUPPORT SIGHT', view:[.60, .02, .80], pose:{x:-.065,y:.036,z:.1,ry:-.06,rz:-.02} },
  dmr: { sight:'chevron', label:'MARKSMAN OPTIC', view:[.54, .04, .70], pose:{x:-.05,y:.048,z:.17,ry:-.04,rz:-.01} },
  akimbo: { sight:'bracket', label:'FOCUSED FIRE', view:[.50, .10, .92], pose:{x:-.02,y:.03,z:.16,ry:-.02,rz:-.004} },
  flak: { sight:'ring', label:'WIDE APERTURE', view:[.60, .03, .82], pose:{x:-.04,y:.032,z:.11,ry:-.035,rz:-.018} },
};

// ADS specs were authored against the 90-degree FP camera. Preserve their
// optical magnification in the narrower 63-degree shoulder view as well.
export function getWeaponAdsFov(specFov: number, thirdPerson: boolean) {
  const radians = Math.PI / 180;
  return thirdPerson
    ? 2 * Math.atan(Math.tan(63 * radians / 2) * Math.tan(specFov * radians / 2)) / radians
    : specFov;
}

type AimExtra = {
  /** Looking through the gun itself, rather than from over the shoulder. */
  sights?: boolean;
  /** 0..1, how far the last shots have opened the pattern. */
  spread?: number;
  /** Metres to the target, for the magnified optics; 0 hides it. */
  range?: number;
  /** -1..1, how far the eye sits off the middle of a scope. */
  eyeX?: number; eyeY?: number;
};

/** Marks down one side of a scope's hairline, every fifth one longer. */
const ticks = (from: number, to: number, step: number, vertical: boolean) => {
  let d = '';
  for (let n = 1, at = from; at <= to; at += step, n++) {
    const half = n % 5 ? 1.1 : 2.2;
    d += vertical ? `M${-half} ${at}h${half * 2}` : `M${at} ${-half}v${half * 2}M${-at} ${-half}v${half * 2}`;
  }
  return d;
};

/**
 * Only what is lit or etched in the glass is drawn here; the sight around it is the gun's own model
 * (weapon_sights.ts). The drawing sits exactly where the shot goes, as a real reflex dot does. Sizes
 * are in hundredths of the picture height, so they stay matched to the glass at any resolution.
 */
export function createAimSight(doc = document) {
  const el = doc.createElement('div'); el.id = 'weapon-aim-sight';
  el.setAttribute('aria-hidden', 'true'); el.hidden = true;
  const art: Record<string, string> = {
    pistol: `<circle r=".35" class="lit"/>`,
    // Holographic ring and dot.
    rifle: `<circle r="4.2" class="line"/><path class="line" d="M0-5.2v2M0 5.2v-2M-5.2 0h2M5.2 0h-2"/><circle r=".55" class="lit"/>`,
    smg: `<circle r=".7" class="lit"/><path class="line" d="M-4.2 2.4A4.8 4.8 0 0 1-4.2-2.4M4.2-2.4A4.8 4.8 0 0 1 4.2 2.4"/>`,
    shotgun: `<circle r=".4" class="lit"/>`,
    // Room for the pattern to land in.
    flak: `<g class="open"><path class="line" d="M-4.6-5.5A7.2 7.2 0 0 0-4.6 5.5M4.6-5.5A7.2 7.2 0 0 1 4.6 5.5"/></g><path class="line" d="M-1.2 0h2.4M0-1.2v2.4"/>`,
    // Chevron with holds below it, for long bursts further off.
    lmg: `<path class="line heavy" d="M-1.6 1.5 0 0l1.6 1.5"/><path class="line" d="M0 3.2v5.2M-1.5 4.6h3M-1.1 6.4h2.2M-.7 8.2h1.4M-8.5 0h3M8.5 0h-3"/>`,
    dmr: `<path class="etch" d="M-17 0h11M17 0H6M0 17V5.5${ticks(8, 15, 1.75, false)}"/><path class="etch" d="M-2 8h4M-1.5 11h3M-1 14h2"/><path class="lit-line" d="M-1.7 2 0 0l1.7 2"/>`,
    akimbo: `<circle r=".45" class="lit"/><g class="left"><path class="line" d="M-5.5-3.6h-1.8v7.2h1.8"/></g><g class="right"><path class="line" d="M5.5-3.6h1.8v7.2h-1.8"/></g>`,
    sniper: `<path class="etch bold" d="M-60 0h37M60 0H23M0 60V23"/><path class="etch" d="M-23 0h21.5M23 0H1.5M0-23v21.5M0 23V1.5${ticks(3, 21, 2, false)}${ticks(3, 21, 2, true)}"/><circle r=".32" class="lit"/>`,
  };
  el.innerHTML = `<div class="scope"><i class="rim"></i><i class="eye"></i></div>
    <svg viewBox="-50 -50 100 100">${Object.entries(art).map(([gun, drawing]) => `<g data-gun="${gun}">${drawing}</g>`).join('')}</svg><span class="range"></span>`;
  const style = doc.createElement('style');
  style.textContent = `
    #weapon-aim-sight { position:fixed; inset:0; pointer-events:none; z-index:1; }
    #hud #bottom-hud,#hud #center-hud,#hud #minimap-canvas,#hud #tracker-caption,#hud #kill-feed,#hud #pack-prompt { z-index:2; }
    #hud #hit-marker { z-index:3; }
    #weapon-aim-sight[hidden],#weapon-aim-sight .scope,#weapon-aim-sight .range,#weapon-aim-sight g[data-gun] { display:none; }
    #weapon-aim-sight svg { position:absolute; width:100vh; height:100vh; left:50%; top:50%; transform:translate(-50%,-50%); overflow:visible; filter:drop-shadow(0 0 1px #000a); }
    #weapon-aim-sight path,#weapon-aim-sight circle { fill:none; vector-effect:non-scaling-stroke; }
    #weapon-aim-sight .line { stroke:var(--lit); stroke-width:1.7px; stroke-linecap:round; stroke-linejoin:round; }
    #weapon-aim-sight .heavy { stroke-width:2.6px; }
    #weapon-aim-sight .lit { fill:var(--lit); stroke:#fff3; stroke-width:1px; }
    #weapon-aim-sight .lit-line { stroke:var(--lit); stroke-width:2.4px; stroke-linejoin:round; }
    #weapon-aim-sight .etch { stroke:#0b0f10; stroke-width:1.3px; }
    #weapon-aim-sight .bold { stroke-width:4px; }
    #weapon-aim-sight { --lit:#ff4a33; }
    #weapon-aim-sight[data-weapon="smg"],#weapon-aim-sight[data-weapon="flak"] { --lit:#ffae3b; }
    #weapon-aim-sight[data-weapon="lmg"] { --lit:#7dff8c; }
    #weapon-aim-sight[data-weapon="pistol"],#weapon-aim-sight[data-weapon="shotgun"],#weapon-aim-sight[data-weapon="akimbo"] { --lit:#fff0d6; }
    ${Object.keys(art).map(gun => `#weapon-aim-sight[data-weapon="${gun}"] g[data-gun="${gun}"]`).join(',')} { display:block; }
    #weapon-aim-sight[data-weapon="sniper"] .scope { display:block; position:absolute; left:50%; top:50%; width:88vmin; height:88vmin; transform:translate(-50%,-50%); border-radius:50%; overflow:hidden; box-shadow:0 0 0 1.2vmin #0a0d0e,0 0 0 1.5vmin #23292a,0 0 0 3.6vmin #0c0f10,0 0 0 150vmax #040506; }
    #weapon-aim-sight .scope i { position:absolute; inset:0; border-radius:50%; }
    #weapon-aim-sight .rim { background:radial-gradient(closest-side,#0000 78%,#000a 91%,#020304 99%),radial-gradient(circle at 34% 20%,#a9c8ff14,#0000 46%); }
    #weapon-aim-sight .scope .eye { inset:-30%; background:radial-gradient(closest-side,#0000 63%,#000c 71%,#000 78%); }
    #weapon-aim-sight:is([data-weapon="sniper"],[data-weapon="dmr"]) .range { display:block; position:absolute; left:calc(50% + 7vh); top:calc(50% + 9vh); color:var(--lit); font:600 max(13px,2vh)/1 var(--grot); font-variant-numeric:tabular-nums; text-shadow:0 0 2px #000,0 1px 1px #000; }
    #weapon-aim-sight[data-weapon="sniper"] .range { left:calc(50% + 13vh); top:calc(50% + 24vh); }
  `;
  doc.head.append(style); doc.getElementById('hud')?.append(el);
  const range = el.querySelector<HTMLElement>('.range')!, eye = el.querySelector<HTMLElement>('.eye')!;
  const open = el.querySelector<SVGElement>('.open')!, left = el.querySelector<SVGElement>('.left')!, right = el.querySelector<SVGElement>('.right')!;
  const scope = el.querySelector<HTMLElement>('.scope')!, svg = el.querySelector<SVGElement>('svg')!;
  let shownRange = '';
  return (type: GunType, ads: number, visible: boolean, x = 0, y = 0, extra: AimExtra = {}) => {
    const profile = AIM_PROFILES[type];
    el.hidden = !visible || ads < .55;
    if (el.hidden) return;
    if (el.dataset.weapon !== type) { el.dataset.weapon = type; el.dataset.sight = profile.sight; }
    // Through the glass the dot only lines up once the eye has arrived.
    const from = extra.sights ? (type === 'sniper' ? .84 : .74) : .55;
    el.style.opacity = String(Math.max(0, Math.min(1, (ads - from) / .1)));
    // The mark is where the shot goes; the scope around it stays with the eye.
    const at = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    svg.style.transform = `translate(-50%,-50%) ${at}`;
    const spread = extra.spread ?? 0;
    if (type === 'flak') open.style.transform = `scale(${(1 + spread * .5).toFixed(3)})`;
    else if (type === 'akimbo') {
      left.style.transform = `translate(${(-spread * 2.4).toFixed(2)}px,0)`;
      right.style.transform = `translate(${(spread * 2.4).toFixed(2)}px,0)`;
    } else if (type === 'sniper') {
      // Coming up to the eye, the black edge closes in from outside.
      scope.style.scale = String(1 + Math.max(0, .96 - ads) * 2.2);
      eye.style.transform = `translate(${((extra.eyeX ?? 0) * 7).toFixed(2)}%,${((extra.eyeY ?? 0) * 7).toFixed(2)}%)`;
    }
    const metres = extra.range ? `${Math.round(extra.range)} m` : '';
    if (metres !== shownRange) range.textContent = shownRange = metres;
  };
}
