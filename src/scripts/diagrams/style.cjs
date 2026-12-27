// The README diagrams wear the game's own ferry-company look (menu_halo.css :root):
// a painted hull, flat ticket colours, Besley for names and Archivo for labels,
// sentence case, nothing under 13px. The two faces are embedded so the SVGs
// render the same on GitHub, where an <img> SVG cannot fetch a font.
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "../../..");
const C = {
  hull: "#14493f", hullDeep: "#0b2d27", seam: "#0e3a32", paint: "#edf1e8", lead: "#c43f22", buoy: "#f5bc1e",
  sea: "#2f7f8c", seaDeep: "#0f4350", ink: "#132621", inkSoft: "#3f554d", alarm: "#b3202c",
  yellow: "#f4c544", pink: "#f0b1ad", green: "#a6cda0", blue: "#a3cbdd", white: "#e8ede1", orange: "#ee9455",
};
const font = f => fs.readFileSync(path.join(ROOT, "assets/fonts", f)).toString("base64");
const css = () => `@font-face{font-family:Besley;font-weight:400 900;src:url(data:font/woff2;base64,${font("besley.woff2")}) format("woff2")}
@font-face{font-family:Archivo;font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${font("archivo.woff2")}) format("woff2")}
text{font-family:Archivo,'Arial Narrow',Arial,sans-serif}
.title{font-family:Besley,Rockwell,Georgia,serif;font-weight:900;font-size:36px;fill:${C.paint}}
.sub{font-weight:500;font-size:15px;fill:${C.green}}
.h{font-weight:800;font-size:15px;fill:${C.yellow}}
.t{font-family:Besley,Rockwell,Georgia,serif;font-weight:800;font-size:18px;fill:${C.ink}}
.s{font-weight:500;font-size:13.5px;fill:${C.ink}}
.m{font-weight:650;font-size:13px;font-stretch:82%;fill:${C.inkSoft}}
.on{fill:${C.paint}}
.line{stroke:${C.paint};stroke-width:2;fill:none}`;
const head = (w, h, title, sub) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs><style>${css()}</style>
  <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.paint}"/></marker></defs>
  <rect width="${w}" height="${h}" fill="${C.hull}"/>
  <rect y="${h - 10}" width="${w}" height="10" fill="${C.lead}"/>
  <text x="40" y="58" class="title">${title}</text>
  <text x="40" y="84" class="sub">${sub}</text>\n`;
// A ticket: flat card, a stub cut off by a dashed perforation on the left.
const ticket = (x, y, w, h, color, lines, stub = 0) => {
  let s = `  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}"/>\n`;
  if (stub) s += `  <line x1="${x + stub}" y1="${y + 6}" x2="${x + stub}" y2="${y + h - 6}" stroke="${C.ink}" stroke-opacity=".35" stroke-dasharray="3 4"/>\n`;
  let ty = y + 28;
  for (const [cls, text, gap] of lines) { s += `  <text x="${x + 16 + stub}" y="${ty}" class="${cls}">${text}</text>\n`; ty += gap || (cls === "t" ? 22 : 18); }
  return s;
};
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
module.exports = { C, css, head, ticket, esc };
