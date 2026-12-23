// The Archive: the readable and visual side of the story. It takes over the intel
// panel and keeps the original case files as one of its tabs.
import { CHAPTERS, MEMORIES, PEOPLE, DEPTHS, TIMELINE, BEATS } from "./lore_data";
import { foundBeats } from "./story_beats";
import { plate, portrait } from "./lore_art";
import { loadCareer } from "./career";

const REVEAL_KEY = "rb-archive-reveal";
const SEEN_KEY = "rb-archive-seen";

const revealed = () => { try { return localStorage.getItem(REVEAL_KEY) === "1"; } catch (_) { return false; } };
const seenSet = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch (_) { return new Set(); } };
function markSeen(id: string) {
  const seen = seenSet();
  seen.add(id);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch (_) {}
}

const isOpen = (wave: number) => wave === 0 || revealed() || loadCareer().bestWaveCleared >= wave;

export function archiveProgress() {
  const all = [...CHAPTERS, ...MEMORIES, ...PEOPLE];
  const best = loadCareer().bestWaveCleared;
  const open = all.filter(e => e.wave === 0 || best >= e.wave).length;
  const seen = seenSet();
  const chapters = CHAPTERS.filter(c => isOpen(c.wave));
  const unread = chapters.find(c => !seen.has(c.id));
  const next = CHAPTERS.find(c => c.wave > best);
  return { open, total: all.length, latest: unread || chapters[chapters.length - 1], unread: !!unread, next };
}

const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const lockNote = (wave: number) => wave % 10 === 0 ? `Survive the blackout on wave ${wave} to recover this.` : `Clear wave ${wave} to recover this.`;

interface ArchiveHooks { onMove?: () => void; }

export function installArchive(panel: HTMLElement | null, hooks: ArchiveHooks = {}) {
  if (!panel || panel.querySelector(".ar-tabs")) return;
  const files = panel.querySelector<HTMLElement>(".intel-shell");

  const title = panel.querySelector(".ov-brief-header .ov-tag");
  if (title) title.textContent = "The Archive";

  const tabs = document.createElement("div");
  tabs.className = "ar-tabs";
  tabs.setAttribute("role", "tablist");
  const body = document.createElement("div");
  body.className = "ar-body";
  const header = panel.querySelector(".ov-brief-header");
  header ? header.after(tabs, body) : panel.prepend(tabs, body);

  const pages: Record<string, HTMLElement> = {};
  const renderers: Record<string, () => void> = {};
  let current = "chronicle";
  let chapterId = "";

  const show = (id: string) => {
    current = id;
    for (const button of tabs.querySelectorAll<HTMLButtonElement>("button[data-tab]")) {
      button.classList.toggle("on", button.dataset.tab === id);
      button.setAttribute("aria-selected", String(button.dataset.tab === id));
    }
    for (const [key, page] of Object.entries(pages)) page.hidden = key !== id;
    renderers[id]?.();
    panel.scrollTop = 0;
  };

  for (const [id, label] of [["chronicle", "Chronicle"], ["memories", "Memories"], ["people", "People"], ["depths", "The Depths"], ["timeline", "Timeline"], ["found", "Found"], ["files", "Case Files"]]) {
    const button = document.createElement("button");
    button.type = "button"; button.dataset.tab = id; button.textContent = label;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => { hooks.onMove?.(); show(id); });
    tabs.append(button);
    pages[id] = document.createElement("div");
    pages[id].className = `ar-page ar-${id}`;
    body.append(pages[id]);
  }
  if (files) pages.files.append(files);

  const spoiler = document.createElement("button");
  spoiler.type = "button";
  spoiler.className = "ar-reveal";
  const syncSpoiler = () => { spoiler.textContent = revealed() ? "Lock unread story" : "Reveal all (spoilers)"; };
  spoiler.addEventListener("click", () => {
    try { localStorage.setItem(REVEAL_KEY, revealed() ? "0" : "1"); } catch (_) {}
    syncSpoiler(); show(current);
  });
  syncSpoiler();
  tabs.append(spoiler);

  // ── Chronicle ────────────────────────────────────────────────────────────
  renderers.chronicle = () => {
    const seen = seenSet();
    if (!chapterId) chapterId = (CHAPTERS.find(c => isOpen(c.wave) && !seen.has(c.id)) || CHAPTERS[0]).id;
    const index = Math.max(0, CHAPTERS.findIndex(c => c.id === chapterId));
    const chapter = CHAPTERS[index];
    const open = isOpen(chapter.wave);
    if (open && panel.classList.contains("active")) markSeen(chapter.id);
    const now = seenSet();
    let part = "";
    const rail = CHAPTERS.map((c, i) => {
      const head = c.part !== part ? `<div class="ar-part">${escape(part = c.part)}</div>` : "";
      const unlocked = isOpen(c.wave);
      return `${head}<button type="button" data-chapter="${c.id}" class="${c.id === chapter.id ? "on" : ""} ${unlocked ? "" : "locked"}">`
        + `<span class="ar-num">${String(i + 1).padStart(2, "0")}</span><span>${unlocked ? escape(c.title) : "Unrecovered"}</span>`
        + `${unlocked && !now.has(c.id) ? '<i class="ar-new">new</i>' : ""}</button>`;
    }).join("");
    pages.chronicle.innerHTML = `<nav class="ar-rail">${rail}</nav><article class="ar-reader">`
      + `<div class="ar-plate">${plate(open ? chapter.art : "locked", open ? chapter.title : "Unrecovered chapter")}</div>`
      + `<div class="ar-kicker">${escape(chapter.part)}</div><h3>${open ? escape(chapter.title) : "Unrecovered"}</h3>`
      + (open
        ? `<div class="ar-source">${escape(chapter.source)}</div>` + chapter.text.map(p => `<p>${escape(p).replace(/~~(.+?)~~/g, "<s>$1</s>")}</p>`).join("") + `<blockquote><p>“${escape(chapter.quote.line)}”</p><cite>${escape(chapter.quote.who)}</cite></blockquote>`
        : `<p class="ar-locked">${lockNote(chapter.wave)}</p>`)
      + `<div class="ar-pager"><button type="button" data-step="-1" ${index === 0 ? "disabled" : ""}>◀ Previous</button>`
      + `<span>${index + 1} / ${CHAPTERS.length}</span>`
      + `<button type="button" data-step="1" ${index === CHAPTERS.length - 1 ? "disabled" : ""}>Next ▶</button></div></article>`;
  };
  const goToChapter = (id: string) => { chapterId = id; hooks.onMove?.(); renderers.chronicle(); panel.scrollTop = 0; };
  pages.chronicle.addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("button[data-chapter], button[data-step]");
    if (!target) return;
    if (target.dataset.chapter) return goToChapter(target.dataset.chapter);
    const index = CHAPTERS.findIndex(c => c.id === chapterId) + Number(target.dataset.step);
    if (CHAPTERS[index]) goToChapter(CHAPTERS[index].id);
  });

  // ── Memories ─────────────────────────────────────────────────────────────
  renderers.memories = () => {
    const found = MEMORIES.filter(m => isOpen(m.wave)).length;
    pages.memories.innerHTML = `<p class="ar-lead">What the relay has carried out so far: ${found} of ${MEMORIES.length}. One surfaces each time you clear a wave you have not cleared before.</p>`
      + `<ol class="ar-memories">${MEMORIES.map(m => isOpen(m.wave)
        ? `<li><span>Wave ${m.wave}</span><p>${escape(m.line)}</p></li>`
        : `<li class="locked"><span>Wave ${m.wave}</span><p aria-label="Unrecovered">▓▓▓▓▓ ▓▓▓ ▓▓▓▓▓▓▓▓ ▓▓▓▓</p></li>`).join("")}</ol>`;
  };

  // ── Found in the Grid ─────────────────────────────────────────────────────
  renderers.found = () => {
    const found = foundBeats();
    pages.found.innerHTML = `<p class="ar-lead">Things you have stopped to look at in Grid 07 and the streets outside: ${found.size} of ${BEATS.length}. Walk up to one and press E.</p>`
      + `<ol class="ar-memories">${BEATS.map(b => found.has(b.id)
        ? `<li><span>${escape(b.place)}</span><p><strong>${escape(b.title)}.</strong> ${b.text.map(escape).join(" ")}</p></li>`
        : `<li class="locked"><span>${escape(b.place)}</span><p>Not found yet.</p></li>`).join("")}</ol>`;
  };

  // ── People ───────────────────────────────────────────────────────────────
  renderers.people = () => {
    pages.people.innerHTML = `<div class="ar-people">${PEOPLE.map(p => {
      const open = isOpen(p.wave);
      return `<figure class="${open ? "" : "locked"}">${portrait(open ? p.art : "operator", open ? p.name : "Unknown")}<figcaption>`
        + `<strong>${open ? escape(p.name) : "Unknown"}</strong><em>${open ? escape(p.role) : lockNote(p.wave)}</em>`
        + (open ? `<p>${escape(p.bio)}</p><q>${escape(p.line)}</q>` : "") + `</figcaption></figure>`;
    }).join("")}</div>`;
  };

  // ── The Depths ───────────────────────────────────────────────────────────
  let depthId = "room";
  let clockTimer = 0;
  renderers.depths = () => {
    const depth = DEPTHS.find(d => d.id === depthId) || DEPTHS[0];
    const open = isOpen(depth.wave);
    pages.depths.innerHTML = `<div class="ar-plate">${plate("depths", "Four depths, each running eleven times faster than the one above")}</div>`
      + `<div class="ar-floors">${DEPTHS.map(d => `<button type="button" data-depth="${d.id}" class="${d.id === depth.id ? "on" : ""}">`
        + `<strong>${isOpen(d.wave) ? escape(d.name) : "Depth ▓"}</strong><span>${isOpen(d.wave) ? escape(d.summary) : lockNote(d.wave)}</span></button>`).join("")}</div>`
      + (open ? `<p class="ar-lead">${escape(depth.detail)}</p><div class="ar-clocks"><div><span>One waking second is</span><b>${depth.rate.toLocaleString()} s</b></div>`
        + `<div><span>Time above, while you read this</span><b class="ar-above">0.0 s</b></div><div><span>Time you have lived here</span><b class="ar-here">0 s</b></div></div>` : "");
    window.clearInterval(clockTimer);
    if (!open) return;
    const above = pages.depths.querySelector(".ar-above")!, here = pages.depths.querySelector(".ar-here")!;
    const started = performance.now();
    clockTimer = window.setInterval(() => {
      if (current !== "depths" || !panel.classList.contains("active")) return window.clearInterval(clockTimer);
      const seconds = (performance.now() - started) / 1000;
      above.textContent = `${seconds.toFixed(1)} s`;
      const lived = seconds * depth.rate;
      here.textContent = lived < 120 ? `${Math.floor(lived)} s` : lived < 7200 ? `${Math.floor(lived / 60)} min` : `${(lived / 3600).toFixed(1)} h`;
    }, 100);
  };
  pages.depths.addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("button[data-depth]");
    if (!target) return;
    depthId = target.dataset.depth!; hooks.onMove?.(); renderers.depths();
  });

  // ── Timeline ─────────────────────────────────────────────────────────────
  renderers.timeline = () => {
    pages.timeline.innerHTML = `<ol class="ar-timeline">${TIMELINE.map(t => isOpen(t.wave)
      ? `<li><time>${t.when}</time><p>${escape(t.what)}</p></li>`
      : `<li class="locked"><time>${t.when}</time><p>${lockNote(t.wave)}</p></li>`).join("")}</ol>`;
  };

  // Opening the panel (or clearing a wave while it is open) re-reads progress.
  new MutationObserver(() => { if (panel.classList.contains("active")) show(current); })
    .observe(panel, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("rb:career", () => show(current));
  window.addEventListener("rb:open-chapter", event => { chapterId = (event as CustomEvent<string>).detail; show("chronicle"); });
  show(current);
}
