// The Archive: the readable and visual side of the story. It takes over the intel
// panel, full screen, and draws each chapter as the thing it is: a voice message,
// cue cards, a control-room chat, a night log. The original case files stay as
// one of its sections.
import { CHAPTERS, MEMORIES, PEOPLE, DEPTHS, TIMELINE, BEATS, type Chapter } from "./lore_data";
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
const rich = (s: string) => escape(s).replace(/~~(.+?)~~/g, "<s>$1</s>");
const lockNote = (wave: number) => wave % 10 === 0 ? `Survive the blackout on wave ${wave} to recover this.` : `Clear wave ${wave} to recover this.`;

// ── The documents ───────────────────────────────────────────────────────────
type Kind = "voice" | "cards" | "scratch" | "chat" | "log" | "diary" | "spoken";
const DOCUMENTS: Record<string, [Kind, string]> = {
  draw: ["voice", "Voice message"], grid: ["cards", "Cue cards"], relay: ["scratch", "Scratched note"],
  thirtyone: ["spoken", "Marker recording"], shadow: ["chat", "Control room chat"], minutes: ["log", "Night log"],
  choir: ["spoken", "Marker recording"], architect: ["diary", "Project diary"], first: ["spoken", "Wren, talking"],
  depth: ["log", "Wren's test"], door: ["voice", "Voice message"],
};
const stamp = (label: string) => `<span class="ar-stamp">${escape(label)}</span>`;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Splits a leading label ("CARD 3.", "02:47.", "DANA:") off a paragraph. */
const lead = (text: string, pattern: RegExp): [string, string] => {
  const match = text.match(pattern);
  return match ? [match[1], text.slice(match[0].length)] : ["", text];
};

function documentBody(chapter: Chapter) {
  const [kind] = DOCUMENTS[chapter.id] || ["spoken"];
  const lines = chapter.text;
  let body = "";
  if (kind === "voice") {
    // A waveform drawn from the words, so each message has its own shape.
    const letters = lines.join("");
    const bars = Array.from({ length: 56 }, (_, i) => `<i style="height:${18 + (letters.charCodeAt((i * 37) % letters.length) * 7 + i * 13) % 82}%"></i>`).join("");
    let at = 0;
    body = `<div class="ar-wave" aria-hidden="true"><b>▶</b>${bars}</div>` + lines.map(p => {
      const time = clock(at);
      at += Math.round(p.length / 14);
      return `<p>${stamp(time)}${rich(p)}</p>`;
    }).join("");
  } else if (kind === "cards") {
    body = lines.map(p => {
      const [label, rest] = lead(p, /^(CARD \d+)\.\s*/);
      return `<p class="${label ? "" : "margin"}">${label ? stamp(label) : ""}${rich(rest)}</p>`;
    }).join("");
  } else if (kind === "chat") {
    body = lines.map(p => {
      const [who, rest] = lead(p, /^([A-Z]+):\s*/);
      return `<p class="${who === "REMI" ? "right" : ""}">${stamp(who)}${rich(rest)}</p>`;
    }).join("");
  } else if (kind === "log" || kind === "diary") {
    body = lines.map(p => {
      const [label, rest] = lead(p, /^(\d\d:\d\d(?: and [a-z]+ seconds)?|January|March|June)\.\s*/);
      return `<p>${label ? stamp(label) : ""}${rich(rest)}</p>`;
    }).join("");
  } else {
    body = lines.map(p => `<p>${rich(p)}</p>`).join("");
  }
  return `<div class="ar-doc ${kind}${chapter.id === "first" ? " wren" : ""}">${body}</div>`;
}

interface ArchiveHooks { onMove?: () => void; }

export function installArchive(panel: HTMLElement | null, hooks: ArchiveHooks = {}) {
  if (!panel || panel.querySelector(".ar-shell")) return;
  const files = panel.querySelector<HTMLElement>(".intel-shell");

  const shell = document.createElement("div");
  shell.className = "ar-shell";
  shell.innerHTML = `<aside class="ar-side"><div class="ar-brand"><h2><small>Grid 07</small>The Archive</h2>`
    + `<div class="ar-meter"><i></i></div><p></p></div><nav class="ar-tabs" role="tablist"></nav></aside><div class="ar-body"></div>`;
  panel.prepend(shell);
  const side = shell.querySelector<HTMLElement>(".ar-side")!;
  const tabs = shell.querySelector<HTMLElement>(".ar-tabs")!;
  const body = shell.querySelector<HTMLElement>(".ar-body")!;

  const pages: Record<string, HTMLElement> = {};
  const renderers: Record<string, () => void> = {};
  let current = "chronicle";
  let chapterId = ""; // empty: the shelf of chapters

  const counts: Record<string, () => string> = {
    chronicle: () => `${CHAPTERS.filter(c => isOpen(c.wave)).length}/${CHAPTERS.length}`,
    memories: () => `${MEMORIES.filter(m => isOpen(m.wave)).length}/${MEMORIES.length}`,
    people: () => `${PEOPLE.filter(p => isOpen(p.wave)).length}/${PEOPLE.length}`,
    depths: () => `${DEPTHS.filter(d => isOpen(d.wave)).length}/${DEPTHS.length}`,
    found: () => `${foundBeats().size}/${BEATS.length}`,
  };
  const syncSide = () => {
    const progress = archiveProgress();
    side.querySelector<HTMLElement>(".ar-meter i")!.style.width = `${progress.open / progress.total * 100}%`;
    side.querySelector(".ar-brand p")!.textContent = `${progress.open} of ${progress.total} recovered`;
    for (const button of tabs.querySelectorAll<HTMLButtonElement>("button[data-tab]")) {
      button.classList.toggle("on", button.dataset.tab === current);
      button.setAttribute("aria-selected", String(button.dataset.tab === current));
      button.querySelector("small")!.textContent = counts[button.dataset.tab!]?.() || "";
    }
  };

  const show = (id: string) => {
    current = id;
    for (const [key, page] of Object.entries(pages)) page.hidden = key !== id;
    renderers[id]?.();
    syncSide();
    body.scrollTop = 0;
  };

  for (const [id, label] of [["chronicle", "Story"], ["memories", "Memories"], ["people", "People"], ["depths", "Depths"], ["timeline", "Timeline"], ["found", "Found"], ["files", "Case Files"]]) {
    const button = document.createElement("button");
    button.type = "button"; button.dataset.tab = id;
    button.innerHTML = `<span>${label}</span><small></small>`;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => { hooks.onMove?.(); if (id === "chronicle") chapterId = ""; show(id); });
    tabs.append(button);
    pages[id] = document.createElement("div");
    pages[id].className = `ar-page ar-${id}-page`;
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
  side.append(spoiler);

  const heading = (title: string, text: string) => `<header class="ar-heading"><h3>${title}</h3><p>${text}</p></header>`;

  // ── Story ────────────────────────────────────────────────────────────────
  const shelf = () => {
    const seen = seenSet();
    let part = "", html = heading("The Story", "Nobody narrates it. These are the things people said, wrote and recorded, in order.");
    for (const chapter of CHAPTERS) {
      if (chapter.part !== part) html += `${part ? "</div>" : ""}<div class="ar-part">${escape(part = chapter.part)}</div><div class="ar-shelf">`;
      const open = isOpen(chapter.wave);
      html += `<button type="button" class="ar-card ${open ? "" : "locked"}" ${open ? `data-chapter="${chapter.id}"` : "disabled"}>`
        + plate(open ? chapter.art : "locked", "")
        + `<span class="ar-meta"><em>${open ? DOCUMENTS[chapter.id]?.[1] || "Record" : "Unrecovered"}</em>`
        + `<strong>${open ? escape(chapter.title) : `Wave ${chapter.wave}`}</strong></span>`
        + `${open && !seen.has(chapter.id) ? '<i class="ar-new">new</i>' : ""}</button>`;
    }
    return html + "</div>";
  };
  renderers.chronicle = () => {
    const index = CHAPTERS.findIndex(c => c.id === chapterId);
    const chapter = CHAPTERS[index];
    if (!chapter || !isOpen(chapter.wave)) { chapterId = ""; pages.chronicle.innerHTML = shelf(); return; }
    if (panel.classList.contains("active")) markSeen(chapter.id);
    const step = (by: number, label: string) => {
      const other = CHAPTERS[index + by];
      return `<button type="button" ${other && isOpen(other.wave) ? `data-chapter="${other.id}"` : "disabled"}>${label}</button>`;
    };
    pages.chronicle.innerHTML = `<article class="ar-reader"><div class="ar-bar"><button type="button" data-shelf>◀ All chapters</button>`
      + `<span>${escape(chapter.part)} · ${index + 1} of ${CHAPTERS.length}</span></div>`
      + `<div class="ar-plate">${plate(chapter.art, chapter.title)}</div>`
      + `<h3>${escape(chapter.title)}</h3><div class="ar-source">${escape(chapter.source)}</div>`
      + documentBody(chapter)
      + `<blockquote class="ar-quote"><p>“${escape(chapter.quote.line)}”</p><cite>${escape(chapter.quote.who)}</cite></blockquote>`
      + `<div class="ar-pager">${step(-1, "◀ Previous")}${step(1, "Next ▶")}</div></article>`;
  };
  const goToChapter = (id: string) => { chapterId = id; hooks.onMove?.(); renderers.chronicle(); syncSide(); body.scrollTop = 0; };
  pages.chronicle.addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("button[data-chapter], button[data-shelf]");
    if (target) goToChapter(target.dataset.chapter || "");
  });

  // ── Memories ─────────────────────────────────────────────────────────────
  renderers.memories = () => {
    pages.memories.innerHTML = heading("Memories", "What has got out so far. One surfaces each time you clear a wave you have not cleared before.")
      + `<ol class="ar-memories">${MEMORIES.map(m => isOpen(m.wave)
        ? `<li><p>${escape(m.line)}</p><span>Wave ${m.wave}</span></li>`
        : `<li class="locked"><p aria-label="Unrecovered">▓▓▓▓▓ ▓▓▓ ▓▓▓▓▓▓▓▓ ▓▓▓▓</p><span>Wave ${m.wave}</span></li>`).join("")}</ol>`;
  };

  // ── People ───────────────────────────────────────────────────────────────
  let personId = PEOPLE[0].id;
  renderers.people = () => {
    const person = PEOPLE.find(p => p.id === personId) || PEOPLE[0];
    const open = isOpen(person.wave);
    pages.people.innerHTML = heading("People", "Who is in this with you, and who put you there.")
      + `<div class="ar-people"><div class="ar-faces">${PEOPLE.map(p => {
        const known = isOpen(p.wave);
        return `<button type="button" data-person="${p.id}" class="${p.id === person.id ? "on" : ""} ${known ? "" : "locked"}">`
          + `${portrait(known ? p.art : "operator", "")}<span>${known ? escape(p.name) : "Unknown"}</span></button>`;
      }).join("")}</div><figure class="ar-dossier">${portrait(open ? person.art : "operator", open ? person.name : "Unknown")}<figcaption>`
      + `<h4>${open ? escape(person.name) : "Unknown"}</h4><em>${open ? escape(person.role) : lockNote(person.wave)}</em>`
      + (open ? `<p>${escape(person.bio)}</p><q>${escape(person.line)}</q>` : "") + `</figcaption></figure></div>`;
  };
  pages.people.addEventListener("click", event => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("button[data-person]");
    if (!target) return;
    personId = target.dataset.person!; hooks.onMove?.(); renderers.people();
  });

  // ── The Depths ───────────────────────────────────────────────────────────
  let depthId = "room";
  let clockTimer = 0;
  renderers.depths = () => {
    const depth = DEPTHS.find(d => d.id === depthId) || DEPTHS[0];
    const open = isOpen(depth.wave);
    pages.depths.innerHTML = heading("The Depths", "Each floor down runs eleven times faster than the one above it.")
      + `<div class="ar-floors">${DEPTHS.map(d => `<button type="button" data-depth="${d.id}" class="${d.id === depth.id ? "on" : ""}">`
        + `<b>×${isOpen(d.wave) ? d.rate.toLocaleString() : "?"}</b><strong>${isOpen(d.wave) ? escape(d.name) : "Depth ▓"}</strong>`
        + `<span>${isOpen(d.wave) ? escape(d.summary) : lockNote(d.wave)}</span>${d.id === depth.id && open ? `<p>${escape(d.detail)}</p>` : ""}</button>`).join("")}</div>`
      + (open ? `<div class="ar-clocks"><div><span>One waking second here is</span><b>${depth.rate.toLocaleString()} s</b></div>`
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
    pages.timeline.innerHTML = heading("Timeline", "How the Room went from visiting hours to a broadcast.")
      + `<ol class="ar-timeline">${TIMELINE.map(t => isOpen(t.wave)
        ? `<li><time>${t.when}</time><p>${escape(t.what)}</p></li>`
        : `<li class="locked"><time>${t.when}</time><p>${lockNote(t.wave)}</p></li>`).join("")}</ol>`;
  };

  // ── Found in the Grid ─────────────────────────────────────────────────────
  renderers.found = () => {
    const found = foundBeats();
    pages.found.innerHTML = heading("Found", "Things you have stopped to look at in Grid 07 and the streets outside. Walk up to one and press E.")
      + `<div class="ar-found">${BEATS.map(b => found.has(b.id)
        ? `<article><em>${escape(b.place)}</em><strong>${escape(b.title)}</strong><p>${b.text.map(escape).join(" ")}</p></article>`
        : `<article class="locked"><em>${escape(b.place)}</em><strong>Not found yet</strong><p>Something here is worth a look.</p></article>`).join("")}</div>`;
  };

  // Opening the panel (or clearing a wave while it is open) re-reads progress.
  let wasActive = panel.classList.contains("active");
  new MutationObserver(() => {
    const active = panel.classList.contains("active");
    if (active === wasActive) return;
    wasActive = active;
    if (active) show(current);
    else chapterId = ""; // next visit starts at the shelf
  }).observe(panel, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("rb:career", () => show(current));
  window.addEventListener("rb:open-chapter", event => { chapterId = (event as CustomEvent<string>).detail; show("chronicle"); });
  show(current);
}
