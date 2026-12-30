// The colour grading room: open the game with ?grade. One frozen picture per wave with the player and every kind of enemy in
// it, drawn by the game itself, and all numbers of both looks (color_grade.ts) on sliders. Nothing here changes the game:
// the values are copied out as text and put into the code by hand. The game's part is "Colour grading room" in three_fps_game.ts.
import { GRADES_SINCE, emptySheet, fieldsFor, fromWheel, graded, GROUPS, isDark, isEmpty, parseSheet, readSheet, ROOM_WAVES, scopeKey, setValue, sheetText, touched, toWheel, type Flat, type LookName, type Sheet } from "./grade_sheet";

export interface GradeRoom {
  names: Record<number, string>;
  places: string[];
  /** The game's own values. */
  shipped(look: LookName, wave: number): Flat;
  /** The size of the picture, in points of the page. */
  fit(width: number, height: number): void;
  /** Draw with these from now on. */
  show(look: LookName, values: Flat): void;
  /** Puts the wave and the place on the stage. */
  stage(wave: number, place: number): Promise<void>;
  /** Turn and tilt in radians, zoom as a factor, walk in metres (right, up, ahead). */
  look(turn: number, tilt: number, zoom: number): void;
  walk(right: number, up: number, ahead: number): void;
  home(): void;
}

const KEEP = `rb-grade-room-v1-${GRADES_SINCE}`;
const CSS = /* css */`
/* Neutral greys on purpose: a coloured panel would change how the eye sees the picture beside it. */
#grade-room { position: fixed; inset: 0; z-index: 90; font: 500 14px/1.3 var(--grot); color: #e4e4e4; display: grid; grid-template: 1fr auto / 1fr 340px; --card: #262626; --dim: #a8a8a8; --rule: #3a3a3a; }
body.grading :is(#overlay, #cinematic-overlay, #hud, #damage-vignette) { display: none !important; }
#grade-room * { box-sizing: border-box; }
#grade-room button { border: 0; border-radius: 3px; background: #3b3b3b; color: inherit; font: 600 14px/1 var(--grot); padding: 9px 11px; cursor: pointer; }
#grade-room button:hover { background: #4d4d4d; }
#grade-room button:focus-visible, #grade-room :is(input, textarea):focus-visible, #grade-room .gr-wheel:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
#grade-room button[aria-pressed="true"] { background: #e4e4e4; color: #161616; }
#grade-room button:disabled { opacity: .4; cursor: default; }
.gr-view { grid-area: 1 / 1; cursor: grab; touch-action: none; position: relative; }
.gr-view:active { cursor: grabbing; }
.gr-note { position: absolute; left: 14px; top: 14px; padding: 7px 11px; background: #262626; border-radius: 3px; }
.gr-note:empty { display: none; }
.gr-side { grid-area: 1 / 2 / 3 / 3; background: var(--card); display: flex; flex-direction: column; min-height: 0; }
.gr-top, .gr-end { padding: 12px 14px; display: grid; gap: 8px; }
.gr-top { border-bottom: 1px solid var(--rule); } .gr-end { border-top: 1px solid var(--rule); }
.gr-pair { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
.gr-list { flex: 1; overflow: auto; padding: 0 14px 14px; scrollbar-color: #666 transparent; }
.gr-list h3 { margin: 16px 0 6px; font: 700 15px/1 var(--grot); color: #fff; }
.gr-row { display: grid; grid-template-columns: 104px 1fr 62px; gap: 9px; align-items: center; min-height: 28px; }
.gr-row label { overflow-wrap: anywhere; }
.gr-row.on label { color: #fff; font-weight: 750; } .gr-row.on label::before { content: "• "; }
.gr-row input[type=range] { width: 100%; margin: 0; accent-color: #d6d6d6; }
.gr-row input[type=number] { width: 100%; padding: 4px 5px; border: 1px solid #4a4a4a; border-radius: 3px; background: #1a1a1a; color: inherit; font: 500 13px/1.2 var(--grot); font-variant-numeric: tabular-nums; appearance: textfield; -moz-appearance: textfield; }
.gr-row input::-webkit-inner-spin-button { display: none; }
.gr-wheel { width: 132px; height: 132px; margin: 4px auto 8px; border-radius: 50%; position: relative; cursor: crosshair; touch-action: none; background: radial-gradient(#808080, rgba(128,128,128,0) 70%), conic-gradient(from 0deg, #c55, #b5b, #55c, #5bb, #5b5, #bb5, #c55); }
.gr-wheel i { position: absolute; width: 14px; height: 14px; margin: -7px; border-radius: 50%; border: 2px solid #fff; background: #222; pointer-events: none; }
.gr-bar { grid-area: 2 / 1; background: var(--card); border-right: 1px solid var(--rule); padding: 10px 14px; display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
.gr-set { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; } .gr-set > span { margin-right: 5px; color: var(--dim); }
.gr-set button { position: relative; min-width: 34px; }
.gr-set button.on::after { content: ""; position: absolute; top: 3px; right: 3px; width: 6px; height: 6px; border-radius: 50%; background: #f5bc1e; }
.gr-keys { color: var(--dim); font-size: 13px; }
#grade-room.bare { grid-template: 1fr / 1fr; } #grade-room.bare :is(.gr-side, .gr-bar, .gr-note) { display: none; }
#grade-room dialog { width: min(620px, 90vw); margin: auto; border: 0; border-radius: 4px; background: var(--card); color: inherit; padding: 18px; }
#grade-room dialog textarea { width: 100%; height: 46vh; margin: 10px 0; background: #1a1a1a; color: inherit; border: 1px solid #4a4a4a; font: 13px/1.4 ui-monospace, monospace; }
`;

export function openGradePanel(room: GradeRoom) {
  const style = document.createElement("style"); style.textContent = CSS; document.head.append(style);
  const root = document.createElement("div"); root.id = "grade-room";
  const waveButton = (w: number) => `<button type="button" data-wave="${w}" title="${room.names[w]}">${w || "Menu"}</button>`;
  root.innerHTML = `
    <div class="gr-view"><div class="gr-note" role="status"></div></div>
    <aside class="gr-side" aria-label="Colour">
      <div class="gr-top">
        <div class="gr-pair"><button type="button" data-look="default">Default</button><button type="button" data-look="cinematic">Cinematic Mode</button></div>
        <div class="gr-pair"><button type="button" data-every="1"></button><button type="button" data-every="0"></button></div>
      </div>
      <div class="gr-list"></div>
      <div class="gr-end">
        <button type="button" data-do="compare" title="Hold B">Hold to see the game as it is now</button>
        <div class="gr-pair"><button type="button" data-do="undo">Undo</button><button type="button" data-do="reset"></button></div>
        <div class="gr-pair"><button type="button" data-do="copy">Copy my values</button><button type="button" data-do="paste">Paste values</button></div>
      </div>
    </aside>
    <div class="gr-bar">
      <div class="gr-set"><span>Wave</span>${ROOM_WAVES.filter(w => w && !isDark(w)).map(waveButton).join("")}</div>
      <div class="gr-set"><span>Blackout</span>${ROOM_WAVES.filter(isDark).map(waveButton).join("")}</div>
      <div class="gr-set">${waveButton(0)}</div>
      <div class="gr-set"><span>Place</span>${room.places.map((p, i) => `<button type="button" data-place="${i}">${p}</button>`).join("")}<button type="button" data-do="home">Reset camera</button></div>
      <div class="gr-keys">Drag to look round, scroll to zoom, W A S D to move, Q E down and up, H hides the panel</div>
    </div>
    <dialog><strong></strong><textarea spellcheck="false" aria-label="Values"></textarea><div class="gr-pair"><button type="button" data-do="use">Use these</button><button type="button" data-do="shut">Close</button></div></dialog>`;
  document.body.append(root);
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!, $$ = <T extends HTMLElement>(q: string) => [...root.querySelectorAll<T>(q)];
  const view = $(".gr-view"), note = $(".gr-note"), list = $(".gr-list"), dialog = $<HTMLDialogElement>("dialog"), text = $<HTMLTextAreaElement>("textarea");

  let sheet: Sheet = emptySheet(), look: LookName = "default", wave = 1, place = 0, comparing = false, busy = false, wanted: [number, number] | null = null;
  // The default look is one grade for the whole game, Cinematic Mode has one per weather: start each where it is usually set.
  const every: Record<LookName, boolean> = { default: true, cinematic: false };
  try { sheet = readSheet(JSON.parse(localStorage.getItem(KEEP) || "null")) ?? sheet; } catch (_) { /* start empty */ }
  const past: string[] = [];
  let stroke = "";
  /** One step back per drag, not per pixel. */
  function remember(what = "") {
    if (what && what === stroke) return;
    stroke = what; past.push(JSON.stringify(sheet)); if (past.length > 200) past.shift();
  }
  const say = (words: string, seconds = 0) => { note.textContent = words; if (seconds) setTimeout(() => { if (note.textContent === words) note.textContent = ""; }, seconds * 1000); };

  const shipped = () => room.shipped(look, wave), values = () => graded(sheet, look, wave, shipped());
  let rows: { key: string; row: HTMLElement; range: HTMLInputElement; number: HTMLInputElement }[] = [], wheels: { key: string; el: HTMLElement; dot: HTMLElement }[] = [];
  function change(set: Flat, what: string) {
    remember(what);
    for (const [key, value] of Object.entries(set)) if (Number.isFinite(value)) setValue(sheet, look, wave, every[look], shipped(), key, value);
    refresh();
  }
  function build() {
    rows = []; wheels = []; list.textContent = "";
    for (const group of GROUPS) {
      const h = document.createElement("h3"); h.textContent = group; list.append(h);
      const fields = fieldsFor(look).filter(x => x.group === group);
      if (/colour$/.test(group) && group !== "Colour") {
        const key = fields[0].key.slice(0, -1), el = document.createElement("div"), dot = document.createElement("i");
        el.className = "gr-wheel"; el.title = "Drag towards a colour. Double click for the game's own."; el.append(dot); list.append(el); wheels.push({ key, el, dot });
        const move = (e: PointerEvent) => {
          const box = el.getBoundingClientRect(), now = values(), rgb = [..."RGB"].map(c => now[key + c]);
          const to = fromWheel((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2, rgb);
          change(Object.fromEntries([..."RGB"].map((c, i) => [key + c, to[i]])), key);
        };
        el.addEventListener("pointerdown", e => { stroke = ""; el.setPointerCapture(e.pointerId); move(e); });
        el.addEventListener("pointermove", e => { if (el.hasPointerCapture(e.pointerId)) move(e); });
        el.addEventListener("dblclick", () => { stroke = ""; clear([..."RGB"].map(c => key + c)); });
      }
      for (const field of fields) {
        const row = document.createElement("div"), id = "gr-" + field.key;
        row.className = "gr-row"; row.title = field.hint;
        const label = document.createElement("label"), range = document.createElement("input"), number = document.createElement("input");
        label.htmlFor = id; label.textContent = field.label; range.type = "range"; range.id = id; number.type = "number"; number.setAttribute("aria-label", field.label);
        for (const input of [range, number]) { input.min = String(field.min); input.max = String(field.max); }
        range.step = String(field.step); number.step = "any";
        range.addEventListener("pointerdown", () => { stroke = ""; });
        range.addEventListener("input", () => change({ [field.key]: +range.value }, field.key));
        number.addEventListener("change", () => { stroke = ""; if (number.value !== "") change({ [field.key]: Math.min(field.max, Math.max(field.min, +number.value)) }, field.key); else refresh(); });
        row.addEventListener("dblclick", e => { if (e.target !== number) { stroke = ""; clear([field.key]); } });
        row.append(label, range, number); list.append(row); rows.push({ key: field.key, row, range, number });
      }
    }
  }
  /** Back to the game's own value on this wave, in the chosen scope. */
  function clear(keys: string[]) {
    remember();
    const scope = sheet[look][scopeKey(wave, every[look])];
    if (scope) { for (const key of keys) delete scope[key]; if (!Object.keys(scope).length) delete sheet[look][scopeKey(wave, every[look])]; }
    refresh();
  }
  function refresh() {
    const own = shipped(), now = values();
    room.show(look, comparing ? own : now);
    for (const { key, row, range, number } of rows) {
      range.value = String(now[key]); if (document.activeElement !== number || comparing) number.value = String(+now[key].toFixed(3));
      row.classList.toggle("on", Math.abs(now[key] - own[key]) > 1e-5);
    }
    for (const { key, dot } of wheels) {
      const [x, y] = toWheel([..."RGB"].map(c => now[key + c])), k = 50 / Math.max(1, Math.hypot(x, y));
      dot.style.left = 50 + x * k + "%"; dot.style.top = 50 - y * k + "%";
    }
    const dark = isDark(wave);
    for (const b of $$("[data-look]")) b.setAttribute("aria-pressed", String(b.dataset.look === look));
    for (const b of $$("[data-every]")) {
      const all = b.dataset.every === "1"; b.setAttribute("aria-pressed", String(all === every[look]));
      b.textContent = all ? (dark ? "Every blackout" : "Every wave") : wave === 0 ? "Only the menu" : `Only ${dark ? "blackout" : "wave"} ${wave}`;
    }
    for (const b of $$("[data-wave]")) { b.setAttribute("aria-pressed", String(+b.dataset.wave! === wave)); b.classList.toggle("on", touched(sheet, look, b.dataset.wave!) || touched(sheet, look, scopeKey(+b.dataset.wave!, true))); }
    for (const b of $$("[data-place]")) b.setAttribute("aria-pressed", String(+b.dataset.place! === place));
    $("[data-do=reset]").textContent = every[look] ? (dark ? "Reset blackouts" : "Reset all waves") : wave === 0 ? "Reset the menu" : `Reset ${dark ? "blackout" : "wave"} ${wave}`;
    $<HTMLButtonElement>("[data-do=undo]").disabled = !past.length;
    $<HTMLButtonElement>("[data-do=copy]").disabled = isEmpty(sheet);
    try { localStorage.setItem(KEEP, JSON.stringify(sheet)); } catch (_) { /* it can still be copied */ }
  }
  /** Quick clicks do not queue up: the last one asked for wins. */
  async function go(w: number, p: number) {
    wanted = [w, p];
    if (busy) return;
    busy = true;
    try {
      while (wanted) {
        const [nextWave, nextPlace] = wanted; wanted = null;
        say(nextWave ? `Setting up wave ${nextWave}` : "Setting up the menu's sky");
        await new Promise(done => setTimeout(done, 30)); // let the words show first
        await room.stage(nextWave, nextPlace);
        wave = nextWave; place = nextPlace; refresh();
      }
      say(room.names[wave], 3);
    } catch (error) { console.error("Grading room", error); say("This picture could not be set up. Try another wave."); } finally { busy = false; }
  }
  const compare = (on: boolean) => { if (on === comparing) return; comparing = on; $("[data-do=compare]").setAttribute("aria-pressed", String(on)); refresh(); };
  function undo() { const was = past.pop(); if (was) { stroke = ""; sheet = JSON.parse(was); refresh(); } }
  function openDialog(title: string, words: string, pasting: boolean) {
    $("dialog strong").textContent = title; text.value = words; text.readOnly = !pasting; $("[data-do=use]").hidden = !pasting;
    dialog.showModal(); text.focus(); text.select();
  }
  const actions: Record<string, () => void> = {
    undo, home: () => room.home(), shut: () => dialog.close(),
    reset() { remember(); delete sheet[look][scopeKey(wave, every[look])]; refresh(); },
    async copy() {
      const words = sheetText(sheet, room.shipped);
      try { await navigator.clipboard.writeText(words); say("Copied. Paste it in the chat to Claude.", 5); } catch (_) { openDialog("Copy this text", words, false); }
    },
    paste: () => openDialog("Paste values you copied before. They replace what is set now.", "", true),
    use() {
      const found = parseSheet(text.value);
      if (!found) { $("dialog strong").textContent = "These are no values for the grades the game has now. Paste everything that was copied; values from before the last change are already in the game."; return; }
      remember(); sheet = found; dialog.close(); refresh();
    },
  };
  root.addEventListener("click", e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!b) return;
    const d = b.dataset;
    if (d.wave) void go(+d.wave, place);
    else if (d.place) void go(wanted?.[0] ?? wave, +d.place);
    else if (d.look) { stroke = ""; look = d.look as LookName; build(); refresh(); }
    else if (d.every) { stroke = ""; every[look] = d.every === "1"; refresh(); }
    else if (d.do) actions[d.do]?.();
  });
  const hold = $("[data-do=compare]");
  hold.addEventListener("pointerdown", () => compare(true));
  for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, () => compare(false));

  let from: [number, number] | null = null;
  view.addEventListener("pointerdown", e => { (document.activeElement as HTMLElement)?.blur?.(); view.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY]; });
  view.addEventListener("pointermove", e => { if (!from) return; room.look(-(e.clientX - from[0]) * .005, -(e.clientY - from[1]) * .004, 1); from = [e.clientX, e.clientY]; });
  for (const end of ["pointerup", "pointercancel"]) view.addEventListener(end, () => { from = null; });

  // The game's own keys, clicks and wheel must not reach the frozen game behind the panel.
  const down = new Set<string>();
  window.addEventListener("keydown", e => {
    e.stopImmediatePropagation();
    const at = e.target as HTMLElement, typing = at.matches?.("textarea, input[type=number]");
    if (dialog.open || typing) { if (typing && e.key === "Enter" && at.matches("input")) at.blur(); return; }
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === "KeyB") compare(true);
    else if (e.code === "KeyH" && !e.repeat) root.classList.toggle("bare");
    else down.add(e.code);
  }, true);
  window.addEventListener("keyup", e => { e.stopImmediatePropagation(); down.delete(e.code); if (e.code === "KeyB") compare(false); }, true);
  window.addEventListener("blur", () => down.clear());
  window.addEventListener("wheel", e => { e.stopImmediatePropagation(); if (e.target === view) room.look(0, 0, Math.exp(e.deltaY * .001)); }, { capture: true, passive: true });
  for (const kind of ["mousedown", "mousemove", "touchstart"]) root.addEventListener(kind, e => e.stopPropagation());

  new ResizeObserver(() => { const box = view.getBoundingClientRect(); room.fit(box.width, box.height); }).observe(view);
  build(); refresh();
  return {
    ready: go(wave, place),
    /** Once a frame: walks the camera while keys are held. */
    update(dt: number) {
      const on = (a: string) => (down.has(a) ? 1 : 0), pace = 6 * dt * (down.has("ShiftLeft") ? 3 : 1);
      const right = on("KeyD") - on("KeyA"), up = on("KeyE") - on("KeyQ"), ahead = on("KeyW") - on("KeyS");
      if (right || up || ahead) room.walk(right * pace, up * pace, ahead * pace);
    },
  };
}
