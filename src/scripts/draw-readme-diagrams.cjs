// Draws every README diagram into docs/media/diagrams/, in the game's ferry look
// (src/scripts/diagrams/style.cjs). Two are read from the game's own sources, so
// they cannot drift from the numbers in the code:
//   weapons.svg  ← src/modules/gun_config.ts (GUN_SPECS)
//   map.svg      ← src/environment.js BUILTIN_MAP + a footprint sample of the street
//                  district (map-sample.json, from src/scripts/trailer/sample-map.cjs)
// The other three (architecture, render-pipeline, enemy-bands) are drawn by
// src/scripts/diagrams/*.cjs.
//
//   node src/scripts/draw-readme-diagrams.cjs [mapSample.json]
const fs = require("fs");
const path = require("path");
const { C, head, esc } = require("./diagrams/style.cjs");
const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "docs/media/diagrams");
fs.mkdirSync(OUT, { recursive: true });
const write = (name, svg) => { fs.writeFileSync(path.join(OUT, name), svg); console.log(name, (svg.length / 1024).toFixed(0) + " KB"); };

write("architecture.svg", require("./diagrams/architecture.cjs")());
write("render-pipeline.svg", require("./diagrams/pipeline.cjs")());
write("enemy-bands.svg", require("./diagrams/bands.cjs")());

// ── weapons ─────────────────────────────────────────────────────────────────
{
  const src = fs.readFileSync(path.join(ROOT, "src/modules/gun_config.ts"), "utf8");
  const body = src.slice(src.indexOf("export const GUN_SPECS"));
  const guns = body.split(/\n  (?=\w+: \{)/).slice(1).map(b => {
    const g = f => { const m = b.match(new RegExp(f + ':\\s*"?([\\w. -]+)"?')); return m ? m[1] : ""; };
    return { key: b.match(/^(\w+)/)[1], name: g("name"), mag: +g("magazine"), rate: +g("fireRate"), reload: +g("reloadTime"),
      ads: +g("adsFov"), pellets: +g("pellets"), cycle: g("fireCycle"), style: g("reloadStyle") };
  }).filter(g => g.name);
  const cols = [
    { label: "Rounds a minute", get: g => Math.round(60 / g.rate), max: 1100, color: C.orange },
    { label: "Magazine", get: g => g.mag, max: 80, color: C.blue },
    { label: "Reload (s)", get: g => g.reload, max: 2.4, color: C.pink, fmt: v => v.toFixed(2) },
    { label: "Zoom when aiming", get: g => g.ads, max: 80, color: C.green, invert: true, fmt: v => v + "°" },
  ];
  const rowH = 52, top = 150, w = 1200, h = top + guns.length * rowH + 66, x0 = 340, cw = 200;
  let s = head(w, h, "The arsenal", "Read straight from GUN_SPECS. A smaller field of view when aiming means more zoom.");
  cols.forEach((c, i) => { s += `  <text x="${x0 + i * (cw + 10)}" y="${top - 16}" class="h">${c.label}</text>\n`; });
  guns.forEach((g, r) => {
    const y = top + r * rowH;
    s += `  <rect x="32" y="${y - 4}" width="${w - 64}" height="${rowH - 6}" fill="${r % 2 ? C.white : C.paint}"/>\n`;
    s += `  <text x="48" y="${y + 18}" class="t">${esc(g.name)}</text>\n`;
    s += `  <text x="48" y="${y + 37}" class="m">${g.cycle} action, ${g.style} reload${g.pellets > 1 ? `, ${g.pellets} pellets` : ""}</text>\n`;
    cols.forEach((c, i) => {
      const v = c.get(g), frac = Math.max(0.03, Math.min(1, c.invert ? 1 - v / c.max + 0.15 : v / c.max));
      const bx = x0 + i * (cw + 10), bw = (cw - 64) * frac;
      s += `  <rect x="${bx}" y="${y + 12}" width="${cw - 64}" height="16" fill="${C.ink}" fill-opacity=".12"/>\n`;
      s += `  <rect x="${bx}" y="${y + 12}" width="${bw.toFixed(1)}" height="16" fill="${c.color}"/>\n`;
      s += `  <text x="${bx + cw - 56}" y="${y + 26}" class="s" style="font-weight:700">${c.fmt ? c.fmt(v) : v}</text>\n`;
    });
  });
  s += `  <text x="40" y="${h - 30}" class="s on">You start with the Service Pistol. The rest come from the mystery box; Pack-a-Punch adds seven engraved tiers on top of these numbers.</text>\n</svg>\n`;
  write("weapons.svg", s);
}

// ── map ─────────────────────────────────────────────────────────────────────
{
  const env = fs.readFileSync(path.join(ROOT, "src/environment.js"), "utf8");
  const block = env.slice(env.indexOf("const BUILTIN_MAP = ["), env.indexOf("];", env.indexOf("const BUILTIN_MAP = [")));
  const rows = [...block.matchAll(/"([#.+]+)"/g)].map(m => m[1]);
  const MAP_W = rows[0].length, CELL = 4, ANCHOR = 20;
  const samplePath = process.argv[2] || path.join(OUT, "map-sample.json");
  const sample = fs.existsSync(samplePath) ? JSON.parse(fs.readFileSync(samplePath, "utf8")) : null;
  // World z runs left to right (the building on the left, the city on the right).
  const zMin = -44, zMax = 234, xMin = -76, xMax = 76, S = 3.9, ox = 40, oy = 120;
  const W = Math.round((zMax - zMin) * S) + 80, H = Math.round((xMax - xMin) * S) + oy + 76;
  const px = z => ox + (z - zMin) * S, py = x => oy + (xMax - x) * S;
  let s = head(W, H, "The district", "Top down, drawn from the real collision data: the building's 34 by 40 grid of 4 m cells and the street's footprints.");
  s += `  <rect x="${px(120)}" y="${py(72)}" width="${(230 - 120) * S}" height="${144 * S}" fill="${C.blue}"/>\n`;
  if (sample) {
    const st = sample.step;
    for (const [x, z] of sample.blocked) s += `<rect x="${(px(z) - st * S / 2).toFixed(1)}" y="${(py(x) - st * S / 2).toFixed(1)}" width="${(st * S + .4).toFixed(1)}" height="${(st * S + .4).toFixed(1)}" fill="${C.seaDeep}"/>`;
    s += "\n";
  }
  s += `  <rect x="${px(-40)}" y="${py(68)}" width="${40 * CELL * S}" height="${MAP_W * CELL * S}" fill="${C.white}"/>\n`;
  rows.forEach((row, my) => [...row].forEach((ch, mx) => {
    if (ch === ".") return;
    const x = (mx - MAP_W / 2) * CELL, z = (my - ANCHOR / 2) * CELL;
    s += `<rect x="${px(z).toFixed(1)}" y="${py(x + CELL).toFixed(1)}" width="${(CELL * S + .3).toFixed(1)}" height="${(CELL * S + .3).toFixed(1)}" fill="${ch === "#" ? C.ink : C.orange}"/>`;
  }));
  s += "\n";
  const pin = (x, z, label, color, dx = 12, anchor = "start") =>
    `  <circle cx="${px(z)}" cy="${py(x)}" r="9" fill="${color}" stroke="${C.ink}" stroke-width="3"/>` +
    `<rect x="${anchor === "start" ? px(z) + dx - 5 : px(z) + dx - 8 * label.length - 3}" y="${py(x) - 30}" width="${8 * label.length + 10}" height="22" fill="${C.ink}"/>` +
    `<text x="${px(z) + dx}" y="${py(x) - 14}" class="s" style="fill:${color};font-weight:700" text-anchor="${anchor}">${label}</text>\n`;
  s += pin(0, 22, "Pack-a-Punch", C.yellow);
  s += pin(0, 4.95, "mystery box", C.orange, -12, "end");
  s += pin(0, 175, "perk statue", C.green);
  s += `  <text x="${px(-40)}" y="${py(-72) + 34}" class="h">The building site, roof still open</text>\n`;
  s += `  <text x="${px(124)}" y="${py(-72) + 34}" class="h">The street district and plaza</text>\n`;
  s += `  <text x="${px(110)}" y="${py(72) - 12}" class="s on">three south exits</text>\n`;
  s += `  <text x="40" y="${H - 30}" class="s on">Relay objectives are drawn from a band of the reachable floor, never the last two sites. Ink is wall, orange is a doorway.</text>\n</svg>\n`;
  write("map.svg", s);
}
