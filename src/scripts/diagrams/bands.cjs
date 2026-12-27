// Where each enemy wants to fight: the distance bands in updateEnemyBrain's per-type brains.
const { C, head } = require("./style.cjs");
module.exports = () => {
  const W = 1200, H = 640, X = d => 300 + d * 42, top = 120;
  let s = head(W, H, "Where each enemy wants to fight", "Distance to where it believes you are, 0 to 20 m. Each brain picks a phase from its band; the phase drives the mover and the pose.");
  for (let d = 0; d <= 20; d += 5) {
    s += `  <line x1="${X(d)}" y1="${top}" x2="${X(d)}" y2="${top + 440}" stroke="${C.paint}" stroke-opacity=".25"/>\n`;
    s += `  <text x="${X(d)}" y="${top + 466}" class="s on" text-anchor="middle">${d} m</text>\n`;
  }
  const rows = [
    ["Zombie", "charges anything it sees, 3.2 m/s", [[0, 0.9, C.alarm, ""], [0.9, 20, C.green, "charge on sight, weave when shot, stagger on heavy hits"]]],
    ["Cloned Ghost", "a site worker with a rifle, 3 m/s", [[0, 6, C.orange, "back off"], [6, 14.5, C.white, "skirmish: anchor to fire, juke when hit"], [14.5, 20, C.blue, "sprint in"]]],
    ["Blink Seraph", "teleporting skirmisher, 1.7 m/s", [[0, 5.2, C.pink, "slip out"], [5.2, 11, C.white, "orbit the band"], [11, 20, C.pink, "close in, Blink Strike when hit"]]],
    ["Null Cherub", "artillery from the air, 1.9 m/s", [[0, 7.5, C.yellow, "bait (EMP ready) or fall back"], [7.5, 15, C.white, "hold, weave while strikes fall"], [15, 20, C.yellow, "close in"]]],
    ["Siege Drone", "the Warden, 2.4 m/s", [[0, 8.5, C.blue, "anchor: telegraph, Lance"], [8.5, 13, C.white, "advance"], [13, 20, C.blue, "hunt at 1.85 times speed"]]],
  ];
  rows.forEach(([name, sub, bands], i) => {
    const y = top + 14 + i * 86;
    s += `  <text x="40" y="${y + 20}" class="t on">${name}</text><text x="40" y="${y + 42}" class="s" style="fill:${C.green}">${sub}</text>\n`;
    for (const [a, b, col, label] of bands) {
      s += `  <rect x="${X(a)}" y="${y}" width="${X(b) - X(a) - 2}" height="44" fill="${col}"/>\n`;
      if (label) s += `  <text x="${X(a) + 10}" y="${y + 27}" class="s" style="font-weight:650">${label}</text>\n`;
    }
  });
  const ly = top + 14 + 4 * 86;
  s += `  <line x1="${X(18)}" y1="${ly - 8}" x2="${X(18)}" y2="${ly + 54}" stroke="${C.ink}" stroke-width="2" stroke-dasharray="4 4"/>\n`;
  s += `  <text x="${X(18) - 8}" y="${ly + 70}" class="s on" text-anchor="end">lightning reaches 18 m</text>\n`;
  s += `  <text x="40" y="${H - 34}" class="s on">Over every brain sits the squad: who has seen or heard you, who takes cover, and whose turn it is to attack.</text>\n`;
  return s + "</svg>\n";
};
