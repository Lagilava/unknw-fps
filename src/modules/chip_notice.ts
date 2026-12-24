// Tells the player when the browser runs the game on the weak built-in graphics chip (common on
// laptops with two) or without any, and how to switch. Only the player can change that setting.
const SEEN_KEY = "rb-chip-notice-v1";

const STYLE = `
  #rb-chip-notice { position:fixed; left:50%; top:22px; transform:translateX(-50%); z-index:9000; width:min(560px,92vw); box-sizing:border-box; padding:16px 18px;
    font:500 14px/1.5 system-ui,sans-serif; color:#e6f1f7; background:rgba(5,12,20,.95); border:1px solid rgba(255,196,90,.55); }
  #rb-chip-notice h3 { margin:0 0 6px; font:700 16px/1.3 system-ui,sans-serif; color:#ffcf7a; }
  #rb-chip-notice ol { margin:8px 0 12px; padding-left:20px; }
  #rb-chip-notice button { padding:7px 16px; font:600 13px system-ui,sans-serif; color:#0a1118; background:#ffcf7a; border:0; cursor:pointer; }
`;

export function showGraphicsChipNotice(weak: "built-in" | "software", chip: string) {
  try { if (localStorage.getItem(SEEN_KEY) === chip) return; } catch (_) { /* show it */ }
  const style = document.createElement("style");
  style.textContent = STYLE;
  const box = document.createElement("div");
  box.id = "rb-chip-notice";
  box.setAttribute("role", "status");
  const add = (tag: string, text: string, parent: HTMLElement = box) => {
    const el = document.createElement(tag); el.textContent = text; parent.append(el); return el;
  };
  if (weak === "built-in") {
    add("h3", "The game is not using your graphics card");
    add("div", `Your browser picked ${chip}, the chip built into the processor. If this computer also has a graphics card, the game will run many times faster on it:`);
    const list = add("ol", "");
    for (const step of [
      "Open Windows Settings, then System, Display, Graphics.",
      "Add your browser (or pick it from the list) and open its options.",
      "Choose High performance and save.",
      "Close every browser window, then open the game again.",
    ]) add("li", step, list);
  } else {
    add("h3", "The game is running without a graphics card");
    add("div", "Your browser is drawing everything on the processor, which is very slow. Turn on graphics acceleration in the browser's System settings, then restart it.");
    box.append(document.createElement("br"));
  }
  const close = add("button", "Got it") as HTMLButtonElement;
  close.type = "button";
  close.addEventListener("click", () => {
    try { localStorage.setItem(SEEN_KEY, chip); } catch (_) { /* shows again next time */ }
    box.remove(); style.remove();
  });
  document.head.append(style);
  document.body.append(box);
}
