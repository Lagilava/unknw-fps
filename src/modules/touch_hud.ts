// Playing on a phone: where every control sits and what it looks like. The places are COD Mobile's, because that is
// what thumbs already know: chart top left, stick lower left with a run lock above it, a second trigger over the
// stick, guns bottom middle, trigger, aim, jump and crouch on the right. The looks are the ferry's own safety signs:
// green boards with a white figure for what the body does, a blue disc for aiming, a lifebuoy for the trigger.
// It only draws and listens; the game decides what each control does (TouchActions).
import { gunSlot } from "./hud_icons";
import { onPrefs, prefs } from "./player_prefs";

export interface TouchActions {
  /** A finger moved over the view: pixels at the reference size, and how fast it goes (pixels a millisecond). */
  look: (dx: number, dy: number, speed: number) => void;
  /** The stick, -1 to 1, or null when it is let go. `run` is pushed past the ring, or locked. */
  move: (stick: { x: number; y: number } | null, run: boolean) => void;
  fire: (on: boolean) => void;
  aim: (on: boolean) => void;
  jump: (on: boolean) => void;
  lookBack: (on: boolean) => void;
  crouch: () => void; roll: () => void; reload: () => void; slow: () => void; use: () => void; pause: () => void;
  gun: (slot: string) => void;
}

export interface TouchState {
  /** Every gun carried, in order, and the one in hand. */
  guns: string[]; gun: string; names: Record<string, string>;
  mag: string; reserve: string; otherAmmo: (slot: string) => string;
  ammo: "ready" | "low" | "empty" | "reloading"; reload: number;
  aiming: boolean; crouched: boolean;
  /** Seconds until slow time is ready and how many it takes; absent until it is earned. */
  slow?: { left: number; recharge: number; total: number };
}

/** Where a control sits: metres of thumb, in pixels of a screen 384 high, from the side it belongs to and the bottom. */
interface Place { x: number; y: number; size: number }
type Side = "left" | "right";
interface Control { id: string; name: string; side: Side; place: Place; art: string; kind: "sign" | "disc" | "buoy" | "slow" }

const figure = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true"><g class="fig">${body}</g></svg>`;
/** The trigger: a lifebuoy you can see the fight through, with a round in the middle. */
const BUOY = (() => {
  const arc = (from: number) => {
    const p = (r: number, deg: number) => `${(50 + r * Math.cos(deg * Math.PI / 180)).toFixed(1)} ${(50 + r * Math.sin(deg * Math.PI / 180)).toFixed(1)}`;
    return `<path class="red" d="M${p(45, from)}A45 45 0 0 1 ${p(45, from + 42)}L${p(27, from + 42)}A27 27 0 0 0 ${p(27, from)}Z"/>`;
  };
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="well" cx="50" cy="50" r="27"/><path class="ring" fill-rule="evenodd" d="M50 5a45 45 0 1 0 0 90 45 45 0 0 0 0-90Zm0 18a27 27 0 1 1 0 54 27 27 0 0 1 0-54Z"/>`
    + [24, 114, 204, 294].map(arc).join("") + `<path class="round" d="M50 33c5 4 7 9 7 15v17H43V48c0-6 2-11 7-15ZM43 67.500h14V71H43Z"/></svg>`;
})();

const ART = {
  jump: figure('<circle cx="25" cy="8" r="4.800" class="solid"/><path d="M24 16 22 27M24 17l10-8M24 17 12 20M22 27l11 1 1 9M22 27l-6 7-9-1"/><path class="thin" d="M8 46h9M31 46h9"/><path class="solid nostroke" d="M24 38l5.500 8h-11Z"/>'),
  crouch: figure('<circle cx="27" cy="13" r="4.600" class="solid"/><path d="M24 21 18 32M24 22l6 5 7-2M18 32l12-1 1 11M18 32l-4 9 9 1"/><path class="thin" d="M9 46h30"/>'),
  roll: figure('<circle cx="17" cy="31" r="4.800" class="solid"/><path d="M19 23c8-6 19 0 18 11M37 34l-10 4 2-10"/><path class="thin" d="M6 23A19 19 0 0 1 33 9M10 46h30"/><path class="solid nostroke" d="M31 2l11 9-14 4Z"/>'),
  reload: figure('<path class="solid nostroke" d="M14 6h13l-2 19 5 15-12 4-6-18Z"/><path d="M38 40V16"/><path class="solid nostroke" d="M38 6l7.500 12h-15Z"/>'),
  aim: figure('<circle cx="24" cy="24" r="12.500"/><path d="M24 4v12M24 32v12M4 24h12M32 24h12"/><circle cx="24" cy="24" r="2.200" class="solid nostroke"/>'),
  slow: figure('<path class="solid nostroke" d="M11 5h26v5L28.500 24 37 38v5H11v-5l8.500-14L11 10Z"/>'),
  back: figure('<path d="M34 42V21a11 11 0 0 0-22 0v8"/><path class="solid nostroke" d="M3.500 26h17L12 39Z"/>'),
  run: figure('<circle cx="31" cy="8" r="4.600" class="solid"/><path d="M27 15 22 27M27 16l8 7 6-3M26 16l-10 1-4 6M22 27l9 6-2 11M22 27l-5 9H7"/>'),
  pause: figure('<path class="solid nostroke" d="M13 8h8v32h-8ZM27 8h8v32h-8Z"/>'),
};

const CONTROLS: Control[] = [
  { id: "fire", name: "Fire", side: "right", kind: "buoy", art: BUOY, place: { x: 122, y: 118, size: 92 } },
  { id: "fire2", name: "Left fire", side: "left", kind: "buoy", art: BUOY, place: { x: 62, y: 216, size: 62 } },
  { id: "aim", name: "Aim", side: "right", kind: "disc", art: ART.aim, place: { x: 48, y: 178, size: 62 } },
  { id: "jump", name: "Jump", side: "right", kind: "sign", art: ART.jump, place: { x: 42, y: 104, size: 54 } },
  { id: "crouch", name: "Crouch", side: "right", kind: "sign", art: ART.crouch, place: { x: 56, y: 38, size: 54 } },
  { id: "roll", name: "Roll", side: "right", kind: "sign", art: ART.roll, place: { x: 122, y: 38, size: 54 } },
  { id: "reload", name: "Reload", side: "right", kind: "sign", art: ART.reload, place: { x: 196, y: 52, size: 50 } },
  { id: "slow", name: "Slow time", side: "right", kind: "slow", art: ART.slow, place: { x: 198, y: 130, size: 54 } },
];
const STICK: Place = { x: 126, y: 104, size: 112 };
const REFERENCE = 384, KEPT = "rb-touch-places-v1", SIZES: [number, number] = [36, 140];

/** How big everything is drawn on this screen: a tablet's thumbs are no larger than a phone's. */
export const touchScale = (height: number, width: number) => Math.max(.8, Math.min(1.3, height / REFERENCE, width / 740));

/** A place somebody chose, kept sane: still on the screen, still big enough to hit. */
export function soundPlace(raw: any, fallback: Place): Place {
  const number = (v: any, lo: number, hi: number, or: number) => Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or;
  return { x: number(raw?.x, 16, 900, fallback.x), y: number(raw?.y, 16, 370, fallback.y), size: number(raw?.size, ...SIZES, fallback.size) };
}

const STYLE = `
  #touch-controls { display:none; }
  body.touch-device.gameplay-view #touch-controls,body.touch-device #touch-controls.editing { display:block; position:fixed; inset:0; z-index:60; pointer-events:none; touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent;
    --lift:0 0 2px rgba(5,18,15,.95),0 1px 3px rgba(5,18,15,.85),0 0 14px rgba(5,18,15,.45); font-family:var(--grot); color:#fff; }
  #touch-controls :is(button,.th-zone) { pointer-events:auto; touch-action:none; }
  #touch-controls button { box-sizing:border-box; margin:0; padding:0; border:0; border-radius:0; background:none; color:inherit; font:inherit; outline:0; }
  .th-zone { position:absolute; top:0; bottom:0; } #th-look { left:40%; right:0; } #th-move { left:0; width:40%; }

  /* The signs. The board is see-through, the figure is not. */
  .th-c { position:absolute; left:0; top:0; width:var(--s); height:var(--s); }
  .th-c::after { content:""; position:absolute; inset:-7px; }
  .th-c .face { position:absolute; inset:0; opacity:var(--th-seen,.8); transition:transform .07s; }
  .th-c.held .face,.th-c[aria-pressed="true"] .face { opacity:1; } .th-c.held .face { transform:scale(.92); }
  .th-c svg,.th-pip svg,.th-top svg { display:block; width:100%; height:100%; overflow:visible; }
  .fig { fill:none; stroke:#fff; stroke-width:5.200; stroke-linecap:round; stroke-linejoin:round; } .fig .solid { fill:#fff; } .fig .nostroke { stroke:none; } .fig .thin { stroke-width:3; }
  .th-c[data-kind="sign"] .face,.th-c[data-kind="slow"] .face { padding:14%; box-sizing:border-box; background:#17705c; border:2px solid #fff; border-radius:4px; box-shadow:0 0 0 1.500px rgba(5,18,15,.6); }
  .th-c[data-kind="disc"] .face { padding:17%; box-sizing:border-box; background:#2a6ea3; border:2px solid #fff; border-radius:50%; box-shadow:0 0 0 1.500px rgba(5,18,15,.6); }
  .th-c:is([data-kind="sign"],[data-kind="disc"])[aria-pressed="true"] .face,.th-c:is([data-kind="sign"],[data-kind="disc"]).held .face { background:#fff; }
  .th-c:is([data-kind="sign"],[data-kind="disc"])[aria-pressed="true"] .fig,.th-c:is([data-kind="sign"],[data-kind="disc"]).held .fig { stroke:var(--ink); } .th-c:is([data-kind="sign"],[data-kind="disc"])[aria-pressed="true"] .fig .solid,.th-c:is([data-kind="sign"],[data-kind="disc"]).held .fig .solid { fill:var(--ink); }
  .th-c[data-id="reload"][data-want="true"] .face { background:var(--buoy); opacity:1; } .th-c[data-id="reload"][data-want="true"] .fig { stroke:var(--ink); } .th-c[data-id="reload"][data-want="true"] .fig .solid { fill:var(--ink); }
  .ring { fill:#f3efe0; stroke:rgba(5,18,15,.75); stroke-width:2; } .red { fill:#d8432b; } .well { fill:rgba(5,18,15,.28); } .round { fill:#fff; stroke:rgba(5,18,15,.7); stroke-width:2.500; paint-order:stroke; }
  .th-c.held .well { fill:#d8432b; }
  /* Slow time: the sand runs back in while it recharges. */
  .th-c[data-kind="slow"] .face { background:var(--buoy); overflow:hidden; } .th-c[data-kind="slow"] .fig .solid { fill:var(--ink); }
  .th-c[data-kind="slow"] .wait { position:absolute; inset:0; background:#0b2d27; transform-origin:0 0; transform:scaleY(0); }
  .th-c[data-kind="slow"] b { position:absolute; inset:0; display:grid; place-items:center; font:800 calc(var(--s) * .46)/1 var(--grot); font-stretch:72%; text-shadow:var(--lift); }
  .th-c[data-kind="slow"][data-wait="true"] svg { opacity:0; }
  .th-c[hidden] { display:none; }

  /* The stick is the engine telegraph: push past the ring and it runs, slide up to the runner and let go and it stays running. */
  #th-base { position:absolute; left:0; top:0; width:0; height:0; }
  #th-base .dial { position:absolute; left:calc(var(--s) / -2); top:calc(var(--s) / -2); width:var(--s); height:var(--s); opacity:calc(var(--th-seen,.8) * .75); overflow:visible; }
  .dial .rim { fill:rgba(5,18,15,.22); stroke:#fff; stroke-width:2.200; } .dial .under { fill:none; stroke:rgba(5,18,15,.55); stroke-width:4.600; } .dial .tick { stroke:#fff; stroke-width:2.200; } .dial .ahead { fill:none; stroke:#fff; stroke-width:7; }
  #th-base.run .ahead { stroke:var(--buoy); }
  #th-knob { position:absolute; left:calc(var(--s) * -.21); top:calc(var(--s) * -.21); width:calc(var(--s) * .42); height:calc(var(--s) * .42); box-sizing:border-box; border-radius:50%; background:#f3efe0; border:calc(var(--s) * .065) solid #d8432b; box-shadow:0 0 0 2px rgba(5,18,15,.6),inset 0 0 0 1.500px rgba(5,18,15,.35); opacity:var(--th-seen,.8); will-change:transform; }
  #th-base.on :is(.dial,#th-knob) { opacity:1; }
  .th-pip { position:absolute; left:-19px; top:calc(var(--s) * -.5 - 58px); width:38px; height:38px; padding:5px; box-sizing:border-box; border-radius:4px; opacity:0; transition:opacity .12s; background:#17705c; border:2px solid #fff; }
  #th-base:is(.run,.locked) .th-pip { opacity:1; } #th-base:is(.near,.locked) .th-pip { background:var(--buoy); } #th-base:is(.near,.locked) .fig { stroke:var(--ink); } #th-base:is(.near,.locked) .fig .solid { fill:var(--ink); }

  .th-top { position:absolute; top:max(4px,env(safe-area-inset-top)); width:48px; height:48px; } .th-top svg { box-sizing:border-box; padding:11px; filter:drop-shadow(0 0 1px #05120f) drop-shadow(0 1px 2px rgba(5,18,15,.8)); }
  #th-pause { right:max(10px,env(safe-area-inset-right)); } #th-back { right:calc(max(10px,env(safe-area-inset-right)) + 48px); }
  .th-top.held { transform:scale(.9); }

  /* What you can do where you stand, in words. */
  #touch-controls #th-use { position:absolute; left:50%; top:60%; transform:translateX(-50%); min-width:120px; min-height:46px; padding:8px 18px; color:var(--ink); background:var(--buoy); box-shadow:0 0 0 2px var(--ink); font:800 18px/1.1 var(--slab); letter-spacing:-.01em; text-align:center; }
  #th-use span { display:block; } #th-use span::first-letter { text-transform:uppercase; } #th-use small { display:block; margin-top:3px; font:700 14px/1.1 var(--grot); } #th-use small:empty { display:none; }
  #touch-controls #th-use.held { background:#fff; } #th-use[hidden] { display:none!important; }

  /* The two guns: the one in your hands in yellow with its rounds, the other one a tap away. Tap the yellow one for all of them. */
  #th-guns { position:absolute; left:calc(50% - 34px * var(--th-k,1)); bottom:max(8px,env(safe-area-inset-bottom)); display:flex; align-items:flex-end; gap:12px; transform-origin:0 100%; transform:scale(var(--th-k,1)); text-shadow:var(--lift); }
  #th-guns button { display:block; text-align:left; } #th-guns button[hidden] { display:none; }
  #th-guns i,#th-rack i { display:block; width:var(--w); height:calc(var(--w) * 92 / 264); background:url(../assets/textures/hud/guns.webp) calc(var(--gun) * var(--w) * -1) 0 / calc(var(--w) * 10) auto no-repeat; }
  #th-guns b { display:none; }
  #th-now { --w:104px; } #touch-controls #th-now i { background-position-y:calc(var(--w) * -92 / 264); }
  #th-now .n { display:flex; align-items:baseline; justify-content:flex-end; gap:7px; margin-top:3px; font:800 34px/.8 var(--grot); font-stretch:66%; font-variant-numeric:tabular-nums; } #th-now .n small { font:700 19px/1 var(--grot); font-stretch:72%; opacity:.85; }
  #th-now[data-ammo="low"] .n,#th-now[data-ammo="empty"] .n { color:var(--buoy); }
  #th-now .l { display:block; width:88px; margin-left:auto; height:3px; margin-top:6px; background:rgba(255,255,255,.35); visibility:hidden; } #th-now .l u { display:block; height:100%; background:var(--buoy); transform-origin:0 0; } #th-now[data-ammo="reloading"] .l { visibility:visible; }
  #th-other { --w:74px; padding:10px 6px 9px; margin:-10px 0 0; } #th-other small { display:block; margin-top:5px; text-align:right; font:700 16px/1 var(--grot); font-stretch:75%; }
  #th-guns .held { transform:scale(.94); }
  #th-rack { position:absolute; left:50%; bottom:calc(max(8px,env(safe-area-inset-bottom)) + 80px); transform:translateX(-50%); display:grid; grid-template-columns:repeat(var(--cols,3),auto); background:var(--hull); box-shadow:0 0 0 2px #fff,0 0 0 4px rgba(5,18,15,.6); }
  #th-rack[hidden] { display:none; } #th-rack button { --w:84px; display:grid; place-items:center; width:104px; height:50px; box-shadow:0 0 0 1px var(--hull-seam); } #th-rack b { display:none; } #touch-controls #th-rack [aria-current="true"] i { background-position-y:calc(var(--w) * -92 / 264); } #touch-controls #th-rack .held { background:var(--hull-deep); }

  /* Moving the buttons about, from the settings. */
  #touch-controls.editing { z-index:200!important; background:var(--hull); pointer-events:auto!important; }
  #touch-controls.editing :is(.th-zone,#th-guns,#th-rack,.th-top,#th-use) { display:none!important; }
  #touch-controls.editing .th-c .face { opacity:1; } #touch-controls.editing .picked { outline:3px dashed var(--buoy); outline-offset:6px; }
  #touch-controls.editing #th-base { pointer-events:auto; } #touch-controls.editing #th-base .dial { pointer-events:all; }
  #touch-controls.editing .th-money { display:none; } .th-edit { display:none; } #touch-controls.editing .th-edit { position:absolute; left:50%; top:max(14px,env(safe-area-inset-top)); transform:translateX(-50%); display:grid; justify-items:center; gap:10px; width:max-content; max-width:52vw; text-align:center; }
  .th-edit p { margin:0; font:800 20px/1.15 var(--slab); } .th-edit div { display:flex; gap:8px; } #touch-controls .th-edit button { min-width:46px; height:46px; padding:0 14px; font:700 16px/1 var(--grot); color:var(--ink); background:var(--white); } #touch-controls .th-edit button[data-do="done"] { background:var(--yellow); }

  /* The rest of the HUD makes room: chart top left, the week top middle, what you have won top right, health beside the guns. */
  body.touch-device #click-to-play { display:none!important; }
  body.touch-device #hud.combat-hud #minimap-canvas { left:0; right:auto; top:0; width:calc(150px * var(--th-k,1)); height:calc(134px * var(--th-k,1)); transform:none!important; }
  body.touch-device #hud.combat-hud #tracker-caption { left:max(12px,env(safe-area-inset-left)); right:auto; top:calc(136px * var(--th-k,1)); font-size:14px; }
  body.touch-device #hud.combat-hud #center-hud { left:50%; right:auto; top:max(8px,env(safe-area-inset-top)); width:max-content; max-width:44vw; transform:translateX(-50%); transform-origin:50% 0; text-align:center; }
  body.touch-device #mission-header { justify-content:center; } body.touch-device #hud.combat-hud #wave-badge { font-size:23px; }
  body.touch-device #hud.combat-hud #score-badge::before { font-size:14px; } body.touch-device #hud.combat-hud #score-val { font-size:17px; }
  body.touch-device #hud.combat-hud #objective { text-align:center; font-size:15px; margin:3px 0 0; }
  body.touch-device #encounter-progress { width:150px; height:17px; margin:1px auto 0; transform:translateX(-26px); } body.touch-device #encounter-progress .boat { width:30px; height:13px; }
  body.touch-device #encounter-summary { left:calc(50% + 58px); margin-top:-12px; font-size:14px; }
  body.touch-device #hud.combat-hud #kill-feed { display:flex; max-height:none; overflow:visible; top:62px; right:max(14px,env(safe-area-inset-right)); width:190px; } body.touch-device #hud.combat-hud .kill-entry { font-size:13px; } body.touch-device #hud.combat-hud .kill-entry:nth-child(n+3) { display:none; }
  body.touch-device #hud.combat-hud #bottom-hud { left:0; right:calc(50% + 52px * var(--th-k,1)); bottom:max(8px,env(safe-area-inset-bottom)); padding:0; justify-content:flex-end; transform:scale(var(--th-k,1)); transform-origin:100% 100%; }
  body.touch-device #hud.combat-hud .health-readout { grid-template-columns:auto auto; column-gap:8px; justify-items:end; }
  body.touch-device #hud.combat-hud #hp-val { grid-area:3 / 2; font-size:46px; } body.touch-device #hp-heart { grid-area:3 / 1; width:30px; height:29px; }
  body.touch-device #health-condition { grid-area:2 / 1 / 3 / 3; margin-bottom:8px; font-size:15px; } body.touch-device #hud.combat-hud #stamina-bar-wrap { grid-area:4 / 1 / 5 / 3; margin-top:7px; }
  body.touch-device :is(#hud.combat-hud #equipment-readout,#weapon-slots,#hud.combat-hud .weapon-readout > :not(.weapon-status)) { display:none!important; }
  body.touch-device #hud.combat-hud .hud-block.weapon-readout { position:static; width:0; }
  /* Spending money, and the flags it bought, up by the chart and the pause sign. */
  body.touch-device #hud.combat-hud #wallet-readout { position:fixed; z-index:1; }
  body.touch-device #th-money { position:absolute; right:calc(max(10px,env(safe-area-inset-right)) + 104px); top:max(17px,env(safe-area-inset-top)); font:800 21px/1 var(--grot); font-stretch:72%; color:var(--buoy); text-shadow:var(--lift); } #th-money small { font:700 14px/1 var(--grot); }
  body.touch-device #hud.combat-hud #wallet-readout { display:none; }
  @media (max-width:700px) { #th-guns { left:calc(50% - 74px * var(--th-k,1)); } body.touch-device #hud.combat-hud #health-block.ch-vital { right:calc(50% + 86px * var(--th-k,1)) !important; } }
  body.touch-device #hud.combat-hud #perk-row,body.touch-device #hud.combat-hud #perk-row[data-many="true"] { position:absolute; left:calc(154px * var(--th-k,1)); top:max(12px,env(safe-area-inset-top)); width:auto; margin:0; padding:0; display:grid; grid-template:none / repeat(3,30px); grid-auto-flow:row; gap:6px 5px; }
  body.touch-device #hud.combat-hud #perk-row svg { width:30px; height:19px; } body.touch-device #perk-row span,body.touch-device #hud.combat-hud #perk-row::before,body.touch-device #hud.combat-hud #perk-row::after { display:none!important; }
  body.touch-device #hud.combat-hud .weapon-status { top:64%!important; font-size:16px!important; }
  body.touch-device #hud.combat-hud #pack-prompt { top:56%; } body.touch-device #hud.combat-hud #pack-prompt.has-key { display:none!important; }
  body.touch-device #hud.combat-hud #streak-block { top:27%; font-size:28px; }
  body.touch-device .waypoint span { font-size:14px; } body.touch-device .waypoint svg { width:18px; height:23px; }
  body.touch-device #story-note { left:50%; bottom:auto; top:88px; width:min(430px,46vw); transform:translateX(-50%); font-size:15px; }
  body.touch-device .coach { left:50%; top:92px; width:max-content; max-width:46vw; transform:translateX(-50%); text-align:center; animation:none; } body.touch-device .coach b { font-size:19px; } body.touch-device .coach small { margin-bottom:0; font-size:15px; } body.touch-device .coach ul { display:none; }
  body.touch-device .beta-notice { bottom:96px!important; max-width:42vw!important; font-size:16px!important; } body.touch-device #host-paused-notice { bottom:150px!important; }

  #turn-phone { display:none; }
  @media(orientation:portrait) { body.touch-device[data-rb-ready] #turn-phone { position:fixed; inset:0; z-index:300; display:grid; align-content:center; justify-items:center; gap:22px; padding:32px; text-align:center; color:var(--paint); background:var(--hull); } }
  #turn-phone svg { width:150px; } #turn-phone .phone { fill:var(--yellow); stroke:var(--ink); stroke-width:3; transform-origin:60px 60px; animation:th-turn 2.6s cubic-bezier(.6,0,.3,1) infinite; }
  #turn-phone b { font:900 32px/1.05 var(--slab); letter-spacing:-.02em; } #turn-phone p { margin:0; max-width:26ch; font:500 18px/1.4 var(--grot); }
  @keyframes th-turn { 0%,18% { transform:rotate(0); } 55%,90% { transform:rotate(-90deg); } 100% { transform:rotate(0); } }
  .rb-reduce-motion #turn-phone .phone { animation:none; transform:rotate(-90deg); }
`;

export function createTouchHud(actions: TouchActions, doc = document) {
  const old = doc.getElementById("touch-controls"), host = old || doc.createElement("div");
  host.id = "touch-controls"; host.removeAttribute("aria-hidden"); host.replaceChildren();
  if (!old) doc.body.append(host);
  const style = doc.createElement("style"); style.textContent = STYLE; doc.head.append(style);
  doc.body.classList.add("touch-device");
  const make = (tag: string, id: string, html = "", parent: HTMLElement = host) => {
    const el = doc.createElement(tag); if (id) el.id = id; el.innerHTML = html;
    if (tag === "button") (el as HTMLButtonElement).type = "button";
    parent.append(el); return el;
  };
  // A browser turns a touch into a mouse click as well: that click would let go of a trigger another finger holds.
  host.addEventListener("touchstart", e => { if (!host.classList.contains("editing")) e.preventDefault(); }, { passive: false });
  host.addEventListener("contextmenu", e => e.preventDefault());

  const turn = doc.createElement("div"); turn.id = "turn-phone"; turn.setAttribute("role", "alert");
  turn.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><g class="phone"><rect x="33" y="8" width="54" height="104" rx="7"/><path d="M52 102h16"/></g></svg><b>Turn your phone sideways</b><p>The game needs the whole width for your thumbs.</p>`;
  doc.body.append(turn);

  const lookZone = make("div", "th-look"), moveZone = make("div", "th-move");
  lookZone.className = moveZone.className = "th-zone";

  // ── Looking: any finger that is not on the stick, also one that rests on a trigger ──
  let scale = 1;
  const last = new Map<number, { x: number; y: number; t: number }>();
  const startLook = (e: PointerEvent) => last.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  const moveLook = (e: PointerEvent) => {
    const at = last.get(e.pointerId); if (!at) return;
    const dx = (e.clientX - at.x) / scale, dy = (e.clientY - at.y) / scale, ms = Math.max(4, e.timeStamp - at.t);
    at.x = e.clientX; at.y = e.clientY; at.t = e.timeStamp;
    if (dx || dy) actions.look(dx, dy, Math.hypot(dx, dy) / ms);
  };
  const endLook = (e: PointerEvent) => { last.delete(e.pointerId); };
  const hold = (el: HTMLElement, e: PointerEvent) => { try { el.setPointerCapture(e.pointerId); } catch (_) { /* the finger is already gone */ } };
  lookZone.addEventListener("pointerdown", e => { hold(lookZone, e); startLook(e); rack.hidden = true; });
  lookZone.addEventListener("pointermove", moveLook);
  for (const type of ["pointerup", "pointercancel"] as const) lookZone.addEventListener(type, endLook);

  const buzz = () => { if (prefs.touchBuzz) try { navigator.vibrate?.(8); } catch (_) { /* not on this phone */ } };
  /** Wires a control. `look`: dragging on it turns the view too. */
  const press = (el: HTMLElement, down: (() => void) | null, up: ((cancelled: boolean) => void) | null, look = false) => {
    let finger: number | null = null;
    el.addEventListener("pointerdown", e => {
      if (finger !== null || host.classList.contains("editing")) return;
      finger = e.pointerId; hold(el, e); el.classList.add("held"); buzz();
      if (look) startLook(e);
      down?.();
    });
    if (look) el.addEventListener("pointermove", moveLook);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) el.addEventListener(type, e => {
      if (e.pointerId !== finger) return;
      finger = null; el.classList.remove("held"); endLook(e); up?.(type !== "pointerup");
    });
  };

  // ── The stick ──
  const ticks = Array.from({ length: 12 }, (_, i) => i).filter(i => i !== 0 && i !== 1 && i !== 11).map(i => `<path class="tick" d="M50 5v7" transform="rotate(${i * 30} 50 50)"/>`).join("");
  const base = make("div", "th-base", `<svg class="dial" viewBox="0 0 100 100" aria-hidden="true"><circle class="under" cx="50" cy="50" r="48"/><circle class="rim" cx="50" cy="50" r="48"/>${ticks}<path class="ahead" d="M28.600 10.500A45 45 0 0 1 71.400 10.500"/></svg><span class="th-pip">${ART.run}</span><div id="th-knob"></div>`);
  const knob = base.querySelector<HTMLElement>("#th-knob")!;
  let stickId: number | null = null, ox = 0, oy = 0, rest = { x: 0, y: 0 }, radius = 50, locked = false;
  const set = (x: number, y: number) => { base.style.transform = `translate(${x}px,${y}px)`; };
  const releaseStick = (keepRunning = false) => {
    stickId = null; locked = keepRunning;
    base.classList.remove("on", "near"); base.classList.toggle("run", locked); base.classList.toggle("locked", locked);
    set(rest.x, rest.y); knob.style.transform = locked ? `translateY(${-radius}px)` : "";
    actions.move(locked ? { x: 0, y: -1 } : null, locked);
  };
  moveZone.addEventListener("pointerdown", e => {
    if (stickId !== null) return;
    stickId = e.pointerId; hold(moveZone, e); locked = false;
    ox = e.clientX; oy = e.clientY; set(ox, oy);
    base.classList.add("on"); base.classList.remove("locked", "run"); knob.style.transform = "";
    actions.move({ x: 0, y: 0 }, false);
  });
  moveZone.addEventListener("pointermove", e => {
    if (e.pointerId !== stickId) return;
    const dx = e.clientX - ox, dy = e.clientY - oy, far = Math.hypot(dx, dy), k = far > radius ? radius / far : 1;
    const x = dx * k / radius, y = dy * k / radius;
    const run = far > radius * 1.18 && y < -.55, near = run && -dy > radius * 1.75 && Math.abs(dx) < radius;
    base.classList.toggle("run", run); base.classList.toggle("near", near);
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    // A small dead spot in the middle, then the full range.
    const size = Math.hypot(x, y), live = Math.max(0, (size - .12) / .88) / Math.max(size, .001);
    actions.move({ x: x * live, y: y * live }, run);
  });
  for (const type of ["pointerup", "pointercancel"] as const) moveZone.addEventListener(type, e => { if (e.pointerId === stickId) releaseStick(type === "pointerup" && base.classList.contains("near")); });

  // ── The signs ──
  const signs = new Map<string, HTMLElement>();
  for (const control of CONTROLS) {
    const el = make("button", "", `<span class="face">${control.kind === "slow" ? '<span class="wait"></span>' : ""}${control.art}${control.kind === "slow" ? "<b></b>" : ""}</span>`);
    el.className = "th-c"; el.dataset.id = control.id; el.dataset.kind = control.kind; el.setAttribute("aria-label", control.name);
    signs.set(control.id, el);
  }
  const sign = (id: string) => signs.get(id)!;
  const triggers = new Set<string>();
  for (const id of ["fire", "fire2"]) press(sign(id), () => { triggers.add(id); actions.fire(true); }, () => { triggers.delete(id); if (!triggers.size) actions.fire(false); }, true);
  let aiming = false;
  press(sign("aim"), () => actions.aim(prefs.touchAim === "hold" ? true : !aiming), () => { if (prefs.touchAim === "hold") actions.aim(false); }, true);
  press(sign("jump"), () => actions.jump(true), () => actions.jump(false));
  press(sign("crouch"), () => { releaseLock(); actions.crouch(); }, null);
  press(sign("roll"), () => actions.roll(), null);
  press(sign("reload"), () => actions.reload(), null);
  press(sign("slow"), () => actions.slow(), null);
  /** Crouching while the run is locked slides, and the run is over. */
  const releaseLock = () => { if (locked) setTimeout(() => { if (locked && stickId === null) releaseStick(); }, 250); };

  const pause = make("button", "th-pause", ART.pause), back = make("button", "th-back", ART.back);
  pause.className = back.className = "th-top"; pause.setAttribute("aria-label", "Pause"); back.setAttribute("aria-label", "Look behind you");
  press(pause, null, cancelled => { if (!cancelled) actions.pause(); });
  press(back, () => actions.lookBack(true), () => actions.lookBack(false));
  const money = make("div", "th-money");
  const use = make("button", "th-use", "<span></span><small></small>"); use.hidden = true;
  press(use, () => actions.use(), null);

  // ── The guns ──
  const guns = make("div", "th-guns"), now = make("button", "th-now", "", guns), other = make("button", "th-other", "", guns), rack = make("div", "th-rack");
  rack.hidden = true; other.hidden = true;
  const art = (slot: string, name: string) => { const chip = gunSlot(slot, name); chip.removeAttribute("title"); return chip.firstElementChild as HTMLElement; };
  let nowArt: HTMLElement | null = null, otherArt: HTMLElement | null = null, second = "", drawn = "", previous = "", state: TouchState | null = null;
  const numbers = doc.createElement("span"), line = doc.createElement("span"), fill = doc.createElement("u"), otherAmmo = doc.createElement("small");
  numbers.className = "n"; line.className = "l"; line.append(fill);
  const mag = doc.createElement("span"), reserve = doc.createElement("small"); numbers.append(mag, reserve); now.append(numbers, line); other.append(otherAmmo);
  press(now, null, cancelled => {
    if (cancelled || !state || state.guns.length < 2) return;
    rack.hidden = !rack.hidden;
  });
  press(other, () => { if (second) { rack.hidden = true; actions.gun(second); } }, null);
  const drawGuns = (s: TouchState) => {
    const was = drawn.split("|")[0];
    if (was && was !== s.gun) previous = was;
    const key = `${s.gun}|${previous}|${s.guns.join()}`;
    if (key === drawn) return;
    drawn = key;
    second = s.guns.includes(previous) && previous !== s.gun ? previous : s.guns.find(g => g !== s.gun) || "";
    nowArt?.remove(); now.prepend(nowArt = art(s.gun, "")); now.setAttribute("aria-label", `${s.names[s.gun] || s.gun}. All guns`);
    otherArt?.remove(); other.hidden = !second;
    if (second) { other.prepend(otherArt = art(second, "")); other.setAttribute("aria-label", `Switch to ${s.names[second] || second}`); }
    rack.replaceChildren(); rack.style.setProperty("--cols", String(Math.min(s.guns.length, s.guns.length > 6 ? 5 : 3)));
    for (const slot of s.guns) {
      const button = make("button", "", "", rack); button.append(art(slot, ""));
      button.setAttribute("aria-label", s.names[slot] || slot); if (slot === s.gun) button.setAttribute("aria-current", "true");
      press(button, null, cancelled => { if (cancelled) return; rack.hidden = true; if (slot !== state?.gun) actions.gun(slot); });
    }
  };

  // ── Where everything goes ──
  let places: Record<string, Place> = {};
  const defaults: Record<string, Place> = { stick: STICK, ...Object.fromEntries(CONTROLS.map(c => [c.id, c.place])) };
  const readPlaces = () => {
    let kept: any = {}; try { kept = JSON.parse(localStorage.getItem(KEPT) || "{}") || {}; } catch (_) { /* start from ours */ }
    places = Object.fromEntries(Object.entries(defaults).map(([id, place]) => [id, soundPlace(kept[id], place)]));
  };
  const probe = doc.createElement("div"); probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)"; doc.body.append(probe);
  const inset = () => { const s = getComputedStyle(probe); return { left: parseFloat(s.paddingLeft) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0 }; };
  function layout() {
    const w = innerWidth, h = innerHeight, size = prefs.touchSize / 100, safe = inset();
    scale = touchScale(h, w);
    doc.documentElement.style.setProperty("--th-k", scale.toFixed(3)); doc.documentElement.style.setProperty("--th-seen", String(prefs.touchOpacity / 100));
    const spot = (place: Place, side: Side) => ({ x: side === "left" ? safe.left + place.x * scale : w - safe.right - place.x * scale, y: h - safe.bottom * .5 - place.y * scale });
    for (const control of CONTROLS) {
      const el = sign(control.id), place = places[control.id], at = spot(place, control.side), px = Math.round(place.size * scale * size);
      el.style.setProperty("--s", `${px}px`); el.style.transform = `translate(${Math.round(at.x - px / 2)}px,${Math.round(at.y - px / 2)}px)`;
    }
    const stick = spot(places.stick, "left"), px = Math.round(places.stick.size * scale * size);
    base.style.setProperty("--s", `${px}px`); radius = px / 2; rest = stick;
    if (stickId === null) set(rest.x, rest.y);
    sign("fire2").hidden = !prefs.touchLeftFire && !host.classList.contains("editing");
  }
  readPlaces(); layout();
  window.addEventListener("resize", layout);
  onPrefs(key => { if (key.startsWith("touch")) layout(); });

  // ── Moving the buttons ──
  const edit = make("div", "", `<p>Drag a button to where your thumb wants it.</p><div><button type="button" data-do="less" aria-label="Smaller">−</button><button type="button" data-do="more" aria-label="Bigger">+</button><button type="button" data-do="reset">Put them back</button><button type="button" data-do="done">Done</button></div>`);
  edit.className = "th-edit";
  let picked = "";
  const pick = (id: string) => { picked = id; for (const [key, el] of signs) el.classList.toggle("picked", key === id); base.classList.toggle("picked", id === "stick"); };
  const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify(places)); } catch (_) { /* this visit only */ } };
  const drag = (el: HTMLElement, id: string, side: Side) => {
    let finger: number | null = null, from = { x: 0, y: 0 }, was: Place = defaults[id];
    el.addEventListener("pointerdown", e => { if (!host.classList.contains("editing")) return; finger = e.pointerId; hold(el, e); from = { x: e.clientX, y: e.clientY }; was = { ...places[id] }; pick(id); });
    el.addEventListener("pointermove", e => {
      if (e.pointerId !== finger) return;
      const dx = (e.clientX - from.x) / scale, dy = (e.clientY - from.y) / scale;
      places[id] = soundPlace({ x: was.x + (side === "left" ? dx : -dx), y: was.y - dy, size: was.size }, was); layout();
    });
    for (const type of ["pointerup", "pointercancel"] as const) el.addEventListener(type, e => { if (e.pointerId === finger) { finger = null; keep(); } });
  };
  for (const control of CONTROLS) drag(sign(control.id), control.id, control.side);
  drag(base, "stick", "left");
  edit.addEventListener("click", e => {
    const act = (e.target as HTMLElement).closest<HTMLElement>("button")?.dataset.do;
    if ((act === "less" || act === "more") && picked) places[picked] = soundPlace({ ...places[picked], size: places[picked].size + (act === "more" ? 6 : -6) }, places[picked]);
    if (act === "reset") places = structuredClone(defaults);
    if (act === "done") { host.classList.remove("editing"); pick(""); }
    if (act) { keep(); layout(); }
  });

  const text = (el: HTMLElement, value: string) => { if (el.textContent !== value) el.textContent = value; };
  const flag = (el: HTMLElement, name: string, value: string) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
  const wait = sign("slow").querySelector<HTMLElement>(".wait")!, seconds = sign("slow").querySelector<HTMLElement>("b")!;
  let waited = "", reloaded = "", earned = "";
  return {
    update(s: TouchState, xp: number) {
      state = s; aiming = s.aiming;
      drawGuns(s);
      text(mag, s.mag); text(reserve, s.reserve); if (second) text(otherAmmo, s.otherAmmo(second));
      flag(now, "data-ammo", s.ammo);
      const part = s.ammo === "reloading" ? s.reload.toFixed(2) : "0"; if (part !== reloaded) fill.style.transform = `scaleX(${reloaded = part})`;
      flag(sign("reload"), "data-want", String(s.ammo === "low" || s.ammo === "empty"));
      flag(sign("aim"), "aria-pressed", String(s.aiming)); flag(sign("crouch"), "aria-pressed", String(s.crouched));
      const slow = sign("slow"), editing = host.classList.contains("editing"); if (slow.hidden !== (!s.slow && !editing)) slow.hidden = !s.slow && !editing;
      const on = (s.slow?.left || 0) > 0, left = s.slow && !on ? Math.max(0, s.slow.recharge) : 0;
      flag(slow, "aria-pressed", String(on)); flag(slow, "data-wait", String(left > 0));
      const share = s.slow && left ? (left / Math.max(1, s.slow.total)).toFixed(2) : "0"; if (share !== waited) wait.style.transform = `scaleY(${waited = share})`;
      text(seconds, left ? String(Math.ceil(left)) : "");
      const won = String(xp); if (won !== earned) money.innerHTML = `${earned = won} <small>XP</small>`;
    },
    /** What the player could do here, or nothing. */
    offer(action: string, cost = "") {
      if (use.hidden === !!action) use.hidden = !action;
      if (action) { text(use.firstElementChild as HTMLElement, action.toLowerCase()); text(use.lastElementChild as HTMLElement, cost); }
    },
    /** Lets go of everything: a pause or a cutscene takes the controls away. */
    drop() { if (stickId !== null || locked) releaseStick(); triggers.clear(); rack.hidden = true; },
    edit() { host.classList.add("editing"); sign("slow").hidden = false; layout(); pick("fire"); },
  };
}
