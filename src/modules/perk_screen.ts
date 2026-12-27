// The perk screen: opened with E at the statue, over the paused game. Every perk is one line on a card, with its
// signal flag, what it does, its three levels and the price of the next. It only shows and asks: the game decides
// (`buy`) and pays. Built from code, so both HTML entry points have it.
import { perkFlag } from "./hud_icons";
import { PERKS, perkCost, perkLevel, type OwnedPerks, type PerkId } from "./perks";

export interface PerkScreenGame {
  xp: () => number;
  owned: () => OwnedPerks;
  /** Pays and gives the next level. False when it could not. */
  buy: (id: PerkId) => boolean;
  /** The player is done: the game goes on. */
  close: () => void;
  moved?: () => void;
}

const STYLE = `
  #perk-screen { position:fixed; inset:0; z-index:60; display:none; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; background:rgba(11,45,39,.62); font-family:var(--grot); color:var(--ink); }
  #perk-screen.open { display:flex; }
  .pk-card { display:flex; flex-direction:column; box-sizing:border-box; width:min(1180px,100%); max-height:100%; padding:clamp(14px,2.6vh,28px) clamp(16px,2.2vw,36px); background:var(--white); box-shadow:0 5px 0 rgba(19,38,33,.6); }
  .pk-head { flex:none; display:flex; align-items:baseline; gap:8px 28px; margin-bottom:clamp(8px,1.6vh,18px); }
  .pk-head h2 { margin:0; font:900 clamp(28px,5vh,50px)/.95 var(--slab); letter-spacing:-.025em; color:var(--ink); }
  .pk-xp { margin:0 auto 0 0; font:700 18px/1.1 var(--grot); font-stretch:85%; }
  .pk-xp b { font:800 clamp(24px,4vh,36px)/1 var(--grot); font-stretch:72%; }
  .pk-close { flex:none; align-self:center; padding:10px 16px; font:700 16px/1.1 var(--grot); color:var(--ink); background:none; border:2px solid var(--ink); border-radius:0; cursor:pointer; }
  .pk-close:is(:hover,:focus-visible) { color:var(--white); background:var(--ink); }
  .pk-list { flex:0 1 auto; min-height:0; overflow-y:auto; display:grid; grid-template-columns:1fr 1fr; grid-auto-flow:column; grid-template-rows:repeat(5,max-content); column-gap:clamp(18px,2.4vw,40px); border-bottom:2px solid var(--ink); }
  .pk-list button { display:grid; grid-template-columns:62px minmax(0,1fr) 104px; align-items:center; gap:2px 14px; box-sizing:border-box; width:100%; min-height:clamp(88px,14.2vh,116px); padding:8px 8px 8px 4px; text-align:left; font:inherit; color:var(--ink); background:none; border:0; border-top:2px solid var(--ink); border-radius:0; cursor:pointer; }
  .pk-list button:is(:hover,:focus-visible) { background:#d5dccc; }
  .pk-list button:focus-visible { outline:3px solid var(--lead); outline-offset:-3px; }
  .pk-list svg { width:58px; height:37px; overflow:visible; }
  .pk-list .cloth { stroke:var(--ink); stroke-width:2; stroke-linejoin:round; }
  .pk-list .mark { fill:var(--ink); }
  .pk-list svg + span { display:none; }
  .pk-what b { display:block; font:800 clamp(19px,2.9vh,24px)/1.05 var(--slab); letter-spacing:-.015em; }
  .pk-what small { display:block; margin-top:3px; font:500 16px/1.25 var(--grot); }
  .pk-steps { display:flex; gap:5px; margin-top:7px; }
  .pk-steps i { padding:3px 7px; font:700 14px/1 var(--grot); font-stretch:80%; white-space:nowrap; border:1.5px solid var(--ink); }
  .pk-steps i.on { color:var(--white); background:var(--ink); }
  .pk-price { justify-self:stretch; padding:11px 6px; text-align:center; font:800 18px/1.1 var(--grot); font-stretch:80%; border:2px solid transparent; }
  .can .pk-price { background:var(--yellow); border-color:var(--ink); }
  .pk-price small { display:block; margin-top:3px; font:600 14px/1.1 var(--grot); font-stretch:80%; }
  .pk-list button.no .pk-price { animation:pk-no .28s; }
  .pk-list button.got svg { animation:pk-got .45s cubic-bezier(.2,1.6,.35,1); }
  @keyframes pk-no { 25% { transform:translateX(-7px); } 60% { transform:translateX(6px); } }
  @keyframes pk-got { 0% { transform:scale(1.5); } }
  .pk-foot { flex:none; margin:clamp(6px,1.4vh,14px) 0 0; font:500 16px/1.35 var(--grot); }
  body.touch-device .pk-foot .keys { display:none; }
  @media(max-width:860px),(max-width:960px) and (max-height:500px) {
    .pk-list { grid-template-columns:1fr; grid-auto-flow:row; grid-template-rows:none; grid-auto-rows:max-content; }
    .pk-list button { min-height:78px; }
  }
  @media(max-height:700px) {
    #perk-screen { padding:6px; } .pk-card { padding-block:12px; } .pk-foot { display:none; }
    .pk-list button { min-height:80px; padding-block:4px; } .pk-what b { font-size:18px; } .pk-what small { margin-top:1px; font-size:15px; line-height:1.15; } .pk-steps { margin-top:4px; }
  }
  @media(max-width:480px) {
    .pk-head h2 { font-size:28px; } .pk-foot { display:none; } .pk-steps { flex-wrap:wrap; }
    #perk-screen { padding:0; align-items:stretch; } .pk-head { flex-wrap:wrap; } .pk-head h2 { flex:1; } .pk-xp { order:3; flex-basis:100%; }
    .pk-list button { grid-template-columns:46px minmax(0,1fr) 84px; gap:2px 10px; } .pk-list svg { width:44px; height:28px; } .pk-price { font-size:16px; }
    .pk-steps i { padding:3px 5px; font-size:13px; }
  }
  @media(max-height:500px) { #perk-screen { padding:0; align-items:stretch; } .pk-card { width:100%; padding:10px max(20px,env(safe-area-inset-left)); } .pk-foot { display:none; } }
  @media(prefers-reduced-motion:reduce) { .pk-list button * { animation:none!important; } }
  .rb-reduce-motion .pk-list button * { animation:none!important; }
`;

export function createPerkScreen(game: PerkScreenGame) {
  let root: HTMLElement | null = null, open = false;
  const rows = new Map<PerkId, HTMLButtonElement>();

  function build() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.append(style);
    root = document.createElement("div");
    root.id = "perk-screen";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Choose a perk");
    root.innerHTML = `<div class="pk-card"><header class="pk-head"><h2>Choose a perk</h2><p class="pk-xp" aria-live="polite">You have <b></b> XP</p><button type="button" class="pk-close">Back to the game</button></header>
      <div class="pk-list"></div><p class="pk-foot">The game is paused. Perks last for the whole run, and you can buy each one three times.<span class="keys"> Arrows and Enter to buy, E or Esc to go back.</span></p></div>`;
    const list = root.querySelector(".pk-list")!;
    for (const perk of PERKS) {
      const row = document.createElement("button");
      row.type = "button";
      row.dataset.perk = perk.id;
      row.innerHTML = `${perkFlag(perk.id, perk.name)}<span class="pk-what"><b>${perk.name}</b><small>${perk.does}</small><span class="pk-steps">${perk.levels.map(l => `<i>${l.short}</i>`).join("")}</span></span><span class="pk-price"></span>`;
      row.addEventListener("click", () => take(perk.id));
      rows.set(perk.id, row);
      list.append(row);
    }
    root.querySelector(".pk-close")!.addEventListener("click", () => game.close());
    document.body.append(root);
  }

  function draw() {
    const xp = game.xp(), owned = game.owned();
    root!.querySelector(".pk-xp b")!.textContent = xp.toLocaleString("en");
    for (const perk of PERKS) {
      const row = rows.get(perk.id)!, level = perkLevel(owned, perk.id), cost = perkCost(owned, perk.id);
      row.classList.toggle("can", cost !== null && cost <= xp);
      row.querySelectorAll(".pk-steps i").forEach((step, i) => step.classList.toggle("on", i < level));
      const price = row.querySelector(".pk-price")!;
      if (cost === null) price.innerHTML = "Full";
      else price.innerHTML = `${cost.toLocaleString("en")} XP<small>${cost <= xp ? level ? "Buy the next" : "Buy" : `${(cost - xp).toLocaleString("en")} short`}</small>`;
      row.setAttribute("aria-label", `${perk.name}. ${perk.does} You own ${level} of ${perk.levels.length}. ${cost === null ? "Nothing left to buy." : `Next: ${perk.levels[level].short}, ${cost} XP${cost <= xp ? "" : `, ${cost - xp} short`}.`}`);
    }
  }

  function take(id: PerkId) {
    const row = rows.get(id)!, got = game.buy(id);
    row.classList.remove("got", "no");
    void row.offsetWidth; // so the same row can play it twice
    row.classList.add(got ? "got" : "no");
    draw();
  }

  /** Arrows walk the rows as they are laid out, two columns or one. */
  function step(dx: number, dy: number) {
    const list = [...rows.values()], at = list.indexOf(document.activeElement as HTMLButtonElement);
    const twoColumns = list[5].offsetTop === list[0].offsetTop;
    const next = at < 0 ? 0 : dy ? at + dy : twoColumns ? at + dx * 5 : at;
    if (next === at || !list[next]) return;
    list[next].focus();
    game.moved?.();
  }

  return {
    get open() { return open; },
    show() {
      if (!root) build();
      open = true;
      draw();
      root!.classList.add("open");
      // Start on something you can pay for.
      (root!.querySelector<HTMLElement>(".pk-list .can") || rows.get(PERKS[0].id)!).focus({ preventScroll: false });
    },
    hide() {
      if (!open) return;
      open = false;
      (document.activeElement as HTMLElement | null)?.blur?.();
      root!.classList.remove("open");
    },
    /** Every key goes here while it is open. `code` is the action's own key, after the player's bindings. */
    key(event: KeyboardEvent, code: string) {
      const move = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] } as Record<string, [number, number]>)[event.code];
      if (code === "KeyE" || event.code === "Escape" || event.code === "Backspace") { event.preventDefault(); if (!event.repeat) game.close(); }
      else if (move) { event.preventDefault(); step(...move); }
      else if ((event.code === "Enter" || event.code === "Space") && event.repeat) event.preventDefault(); // one press, one perk
    },
  };
}
