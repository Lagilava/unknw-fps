// The small drawings on the in-game HUD: the health heart, the perk flags and the gun rack.

/** Column order of assets/textures/hud/guns.webp, drawn from the weapon models by
 *  scripts/render-weapon-icons.cjs and scripts/ink-weapon-icons.py. */
const GUN_ICON_ORDER = ['rifle', 'shotgun', 'sniper', 'pistol', 'smg', 'lmg', 'dmr', 'akimbo', 'flak', 'flame'];

export const HEART = '<svg id="hp-heart" viewBox="0 0 40 38" aria-hidden="true"><path d="M20 35C9 27 3 20 3 12.5 3 7 7 3 12 3c3.5 0 6.3 1.8 8 5 1.7-3.2 4.5-5 8-5 5 0 9 4 9 9.500C37 20 31 27 20 35Z"/></svg>';

/** One gun on the rack: its picture, and the key that draws it. */
export function gunSlot(slot: string, title: string) {
  const chip = document.createElement('span');
  chip.dataset.slot = slot;
  chip.title = title;
  const art = document.createElement('i');
  art.style.setProperty('--gun', String(Math.max(0, GUN_ICON_ORDER.indexOf(slot))));
  chip.append(art, document.createElement('b'));
  return chip;
}

// Perks fly as signal flags on one halyard: a colour and a mark each, so they read at a glance.
const PERK_FLAGS: Record<string, { paint: string; mark: string }> = {
  overcharge: { paint: '#f5bc1e', mark: '<path d="M25 4 14 17h6l-3 11 12-15h-7Z"/>' },
  vitality: { paint: '#5fb768', mark: '<path d="M18 6h7v6.500h6.500v7H25V26h-7v-6.500h-6.500v-7H18Z"/>' },
  aegis: { paint: '#5aa9d6', mark: '<path d="M21.5 4 31 7.500V15c0 6-4 10-9.5 13C16 25 12 21 12 15V7.500Z"/>' },
  adrenaline: { paint: '#f0603f', mark: '<path d="M10 7h6l7 9-7 9h-6l7-9Zm11 0h6l7 9-7 9h-6l7-9Z"/>' },
  stim: { paint: '#e79bbd', mark: '<path d="M21.5 4c5 7 8 10.5 8 15a8 8 0 0 1-16 0c0-4.5 3-8 8-15Z"/>' },
};

export function perkFlag(id: string, name: string) {
  const { paint, mark } = PERK_FLAGS[id] || PERK_FLAGS.overcharge;
  return `<svg viewBox="0 0 50 32" aria-hidden="true"><path class="cloth" fill="${paint}" d="M2 3q12-4 23 0t23 0l-6 13 6 13q-12 4-23 0T2 29Z"/><g class="mark">${mark}</g></svg><span>${name.toLowerCase()}</span>`;
}

export const HUD_ICON_CSS = `
  /* Health: a heart, and the number. */
  #hp-heart { width:46px; height:44px; fill:#ee4b3a; stroke:var(--ink); stroke-width:3; stroke-linejoin:round; paint-order:stroke; overflow:visible; }
  #hud.combat-hud[data-health="critical"] #hp-heart { animation:hpBeat .8s ease-out infinite; }
  @keyframes hpBeat { 0%,60%,100% { transform:scale(1); } 15% { transform:scale(1.2); } 30% { transform:scale(1.02); } 42% { transform:scale(1.12); } }

  /* Perks: signal flags on a halyard above the health. */
  #hud.combat-hud #perk-row { position:relative; display:flex; flex-direction:column; align-items:flex-start; gap:5px; margin:0 0 20px; padding:0 0 0 3px; border:0; }
  #hud.combat-hud #perk-row::before { content:''; position:absolute; left:2px; top:-7px; bottom:-7px; width:3px; background:#fff; box-shadow:0 0 0 1px rgba(5,18,15,.75); }
  #perk-row > div { align-items:center; gap:9px; transform-origin:0 50%; font:700 17px/1 var(--grot); font-stretch:85%; }
  #perk-row svg { width:47px; height:30px; overflow:visible; }
  #perk-row .cloth { stroke:var(--ink); stroke-width:2.5; stroke-linejoin:round; paint-order:stroke; }
  #perk-row .mark { fill:var(--ink); }
  #perk-row span::first-letter { text-transform:uppercase; }
  #perk-row span { display:inline-block; }

  /* Everything you carry, racked up the right-hand edge. The one in your hands is painted yellow. */
  #weapon-slots { position:absolute; right:var(--x); bottom:calc(var(--y) + 178px); display:flex; flex-direction:column; align-items:flex-end; gap:5px; pointer-events:none; --w:101px; }
  #weapon-slots span { align-items:center; gap:9px; transition:transform .22s cubic-bezier(.2,.8,.3,1); }
  #weapon-slots i { display:block; width:var(--w); height:calc(var(--w) * 92 / 264); background:url(../assets/textures/hud/guns.webp) calc(var(--gun) * var(--w) * -1) 0 / calc(var(--w) * 10) auto no-repeat; }
  #weapon-slots b { min-width:11px; font:700 18px/1 var(--grot); font-stretch:80%; color:#fff; text-align:center; }
  #weapon-slots span[aria-current="true"] { transform:translateX(-14px); }
  #weapon-slots span[aria-current="true"] i { background-position-y:calc(var(--w) * -92 / 264); }
  #weapon-slots span[aria-current="true"] b { color:var(--buoy); }
  @media(max-height:800px) { #weapon-slots { --w:76px; gap:1px; } }
  @media(min-width:601px) and (max-height:960px) { #hud.combat-hud #kill-feed { right:calc(var(--x) + 130px); } }
  @media(max-width:600px),(max-height:500px) {
    #hp-heart { width:30px; height:29px; }
    #perk-row span { display:none; }
    #hud.combat-hud #perk-row { gap:3px; margin-bottom:14px; } #perk-row svg { width:35px; height:22px; }
    #weapon-slots { bottom:calc(var(--y) + 124px); --w:60px; gap:2px; } #weapon-slots b { font-size:14px; }
  }
  /* Phones on their side have no height for a stack, and pick guns from their own buttons. */
  @media(max-height:500px) { #hud.combat-hud #perk-row { flex-direction:row; padding:0; } #hud.combat-hud #perk-row::before,#weapon-slots { display:none; } }

  /* The relay's signal bleeds into the HUD while you hold the upload: the lettering splits red
     and green, and every couple of seconds a block slips sideways for a few frames. */
  #hud.combat-hud[data-uploading="true"] { --lift:-2px 0 rgba(255,64,48,.8),2px 0 rgba(48,240,214,.8),0 1px 3px rgba(5,18,15,.95),0 0 12px rgba(5,18,15,.5); }
  #hud.combat-hud[data-uploading="true"] :is(#center-hud,#hp-val,#hp-heart,#wallet-readout,#equipment-readout,#perk-row,#weapon-val,.weapon-meter,#ammo-val,#weapon-slots,#minimap-canvas) { animation:hudSlip 2.3s steps(1) infinite; }
  #hud.combat-hud[data-uploading="true"] :is(#hp-val,#weapon-slots,.weapon-meter) { animation-duration:3.1s; animation-delay:-1.2s; }
  #hud.combat-hud[data-uploading="true"] :is(#ammo-val,#perk-row,#wallet-readout,#minimap-canvas) { animation-duration:2.7s; animation-delay:-.5s; }
  @keyframes hudSlip {
    0%,100% { translate:0 0; clip-path:none; }
    61% { translate:-5px 0; clip-path:polygon(-20% -20%,120% -20%,120% 34%,-20% 34%,-20% 42%,120% 42%,120% 120%,-20% 120%); }
    63% { translate:4px 1px; clip-path:none; }
    65% { translate:0 0; }
    82% { translate:3px 0; clip-path:polygon(-20% -20%,120% -20%,120% 66%,-20% 66%,-20% 73%,120% 73%,120% 120%,-20% 120%); }
    84% { translate:0 0; clip-path:none; }
  }
  .rb-reduce-motion #hud.combat-hud :is(#hp-heart,#center-hud,#hp-val,#wallet-readout,#equipment-readout,#perk-row,#weapon-val,.weapon-meter,#ammo-val,#weapon-slots,#minimap-canvas) { animation:none!important; }
  @media (prefers-reduced-motion:reduce) { #hud.combat-hud :is(#hp-heart,#center-hud,#hp-val,#wallet-readout,#equipment-readout,#perk-row,#weapon-val,.weapon-meter,#ammo-val,#weapon-slots,#minimap-canvas) { animation:none!important; } }
`;
