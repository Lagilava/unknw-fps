// The HUD losing its signal while you stand in the relay. In bursts, every piece of it is torn into bands
// that slide apart, its colours come unstuck, the lettering turns to junk and scraps of picture land beside
// it. Bursts come faster and longer as the upload fills, and faster still with an enemy in the ring.
// The crosshair, health and ammunition figures are never replaced with junk: only torn, and only for an instant.

const TICK = 70;
/** What tears. Leaves only: a filter on their parents would re-anchor the fixed kill feed and prompts inside them. */
const TORN = "#mission-header,#objective,#encounter-progress,#encounter-summary,#hp-heart,#hp-val,#wallet-readout,#equipment-readout,#perk-row,#weapon-val,.weapon-meter,#ammo-val,#weapon-slots,#minimap-canvas";
const JUNK_TEXT = "#wave-badge,#score-val,#objective,#encounter-summary,#wallet-readout,#equipment-readout,#weapon-val,#perk-row span";
const JUNK = "#/\\<>=+*%&?!08XHNE";
const SCRAPS = 12;

export const RELAY_GLITCH_CSS = `
  #hud.combat-hud[data-signal] { --split:3px; --lift:calc(var(--split) * -1) 0 rgba(255,58,42,.9),var(--split) 0 rgba(40,236,210,.9),0 1px 3px rgba(5,18,15,.95),0 0 12px rgba(5,18,15,.5); }
  #hud.combat-hud[data-signal="torn"] :is(${TORN}) { filter:url(#rb-tear); }
  #hud-scraps { position:absolute; inset:0; overflow:hidden; pointer-events:none; visibility:hidden; }
  #hud.combat-hud[data-signal="torn"] #hud-scraps { visibility:visible; }
  #hud-scraps i { position:absolute; left:0; top:0; width:100px; height:10px; transform-origin:0 0; will-change:transform; }
  #hud-scraps i:nth-child(3n) { background:#ff3a2a; } #hud-scraps i:nth-child(3n+1) { background:#28ecd2; } #hud-scraps i:nth-child(3n+2) { background:#fff; }
`;

// Noise stretched into flat bands says how far each strip slides; then red and blue-green are printed apart.
const FILTER = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="rb-tear" x="-60%" y="-15%" width="220%" height="130%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.0004 0.055" numOctaves="1" seed="1" result="noise"/>
  <feComponentTransfer in="noise" result="bands"><feFuncR type="discrete" tableValues="0 0 .12 .3 .5 .5 .72 .9 1 1"/><feFuncG type="linear" slope="0" intercept=".5"/><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer>
  <feDisplacementMap in="SourceGraphic" in2="bands" scale="80" xChannelSelector="R" yChannelSelector="G" result="torn"/>
  <feColorMatrix in="torn" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/><feOffset dx="-7" result="red"/>
  <feColorMatrix in="torn" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/><feOffset dx="7" result="rest"/>
  <feBlend in="red" in2="rest" mode="screen"/></filter></svg>`;

const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Call with null outside the relay, or how full the upload is (0 to 1) and whether an enemy is in the ring. */
export function createRelayGlitch(root: HTMLElement) {
  const doc = root.ownerDocument;
  const holder = doc.createElement("div");
  holder.innerHTML = FILTER;
  doc.body.append(holder.firstElementChild!);
  const [noise, shift, redOff, restOff] = doc.querySelectorAll("#rb-tear :is(feTurbulence,feDisplacementMap,feOffset)");
  const scraps = doc.createElement("div");
  scraps.id = "hud-scraps";
  scraps.setAttribute("aria-hidden", "true");
  scraps.innerHTML = "<i></i>".repeat(SCRAPS);
  root.append(scraps);
  const calm = doc.defaultView!.matchMedia("(prefers-reduced-motion: reduce)");

  let signal: { progress: number; contested: boolean } | null = null;
  let timer = 0, burst = 0, rest = 0, heard = 0;
  let junk: { node: Text; clean: string; dirty: string }[] = [];

  const clean = () => {
    // The game may have written something new meanwhile; that stays.
    for (const { node, clean, dirty } of junk) if (node.data === dirty) node.data = clean;
    junk = [];
  };
  const scramble = () => {
    clean();
    for (const el of root.querySelectorAll(JUNK_TEXT)) {
      const walk = doc.createTreeWalker(el, 4 /* text */);
      for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
        if (!node.data.trim()) continue;
        const dirty = node.data.replace(/\S/g, c => Math.random() < .3 ? JUNK[Math.floor(Math.random() * JUNK.length)] : c);
        if (dirty !== node.data) { junk.push({ node, clean: node.data, dirty }); node.data = dirty; }
      }
    }
  };
  const settle = () => { if (root.dataset.signal !== "weak") root.dataset.signal = "weak"; clean(); };
  const stop = () => {
    clearInterval(timer);
    timer = 0; signal = null;
    clean();
    delete root.dataset.signal;
    root.style.removeProperty("--split");
  };

  const tick = () => {
    // The game stops calling during a pause, a visit or a cutscene.
    if (!signal || performance.now() - heard > 400) return stop();
    const force = Math.min(1, .35 + signal.progress * .5 + (signal.contested ? .25 : 0));
    root.style.setProperty("--split", `${between(2, 3 + force * 4).toFixed(1)}px`);
    if (calm.matches || doc.body.classList.contains("rb-reduce-motion")) return settle();
    if (burst <= 0 && --rest > 0) return settle();
    if (burst <= 0) burst = Math.round(between(3, 4 + force * 6));
    burst--;
    if (burst <= 0) rest = Math.round(between(3, 15 - force * 9));

    noise.setAttribute("seed", String(Math.floor(Math.random() * 999)));
    shift.setAttribute("scale", String(Math.round(between(50, 90 + force * 130))));
    const apart = between(4, 7 + force * 10);
    redOff.setAttribute("dx", (-apart).toFixed(1));
    restOff.setAttribute("dx", apart.toFixed(1));
    // Scraps stay to the sides, where the HUD is. The middle is for aiming.
    const { clientWidth: w, clientHeight: h } = root;
    for (const scrap of scraps.children as HTMLCollectionOf<HTMLElement>) {
      const wide = between(.2, 2.6), x = Math.random() < .5 ? between(-.02, .17) * w : between(.8, .97) * w;
      scrap.style.transform = Math.random() < .3 + force * .4 ? `translate(${Math.round(x)}px,${Math.round(Math.random() * h)}px) scale(${wide.toFixed(2)},${between(.15, 1.5).toFixed(2)})` : "scale(0)";
    }
    root.dataset.signal = "torn";
    scramble();
  };

  return (next: { progress: number; contested: boolean } | null) => {
    signal = next;
    if (!next) { if (timer) stop(); return; }
    heard = performance.now();
    if (timer) return;
    burst = 9; // stepping in is the hardest hit
    timer = window.setInterval(tick, TICK);
    tick();
  };
}
