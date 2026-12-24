// Shared pieces of the ferry-company look: the painted bow the menu sits on, the ten-crossing
// punch card and the little boat. Styles are in menu_halo.css; everything here is plain markup.

export const escapeHtml = (s: string | number) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Waves come in tens and the tenth is the blackout: one card per ten, a hole per wave cleared. */
export function punchCard(wave: number, cleared: number, fell = false) {
  const start = Math.floor((Math.max(1, wave) - 1) / 10) * 10 + 1;
  return `<ol class="punch" aria-label="Waves ${start} to ${start + 9}, ${Math.max(0, cleared - start + 1)} cleared">` + Array.from({ length: 10 }, (_, i) => {
    const n = start + i;
    const state = n <= cleared ? "done" : n === wave ? (fell ? "now fell" : "now") : "";
    return `<li class="${state}${n % 10 === 0 ? " dark" : ""}" style="--i:${i}"><b>${n}</b></li>`;
  }).join("") + `</ol>`;
}

export const BOAT = `<svg class="boat" viewBox="0 0 64 28" aria-hidden="true"><path class="boat-top" d="M16 16V9h26l5 7ZM22 9V5h14v4Z"/><path class="boat-funnel" d="M27 5V0h6v5Z"/><path class="boat-hull" d="M3 16h58l-7 11H9Z"/></svg>`;

// The stem of the ship, as a cubic in a 1000 x 1000 box that is stretched over the left of the screen.
const STEM = [[985, 0], [930, 330], [800, 650], [735, 1000]];
function stemAt(t: number) {
  const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map(axis => STEM.reduce((sum, p, i) => sum + p[axis] * k[i], 0));
}
const curve = `M0 0H985C930 330 800 650 735 1000H0Z`;

/** The bow: green topsides, white boot-top, red lead below, and draught marks up the stem. */
export function bow() {
  const seams = [150, 300, 450, 600, 740].map(y => `<path class="seam" d="M0 ${y}H1000"/>`).join("")
    + [[210, 0, 150], [560, 0, 150], [380, 150, 300], [760, 150, 300], [170, 300, 450], [600, 300, 450], [420, 450, 600], [740, 450, 600], [240, 600, 740], [590, 600, 740]]
      .map(([x, a, b]) => `<path class="seam" d="M${x} ${a}V${b}"/>`).join("");
  const marks = [.34, .43, .52, .61, .7, .79, .88].map((t, i) => {
    const [x, y] = stemAt(t);
    return `<i style="left:${(x / 10).toFixed(1)}%;top:${(y / 10).toFixed(1)}%">${8 - i}</i>`;
  }).join("");
  return `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="bow-clip"><path d="${curve}"/></clipPath></defs>`
    + `<g clip-path="url(#bow-clip)"><rect class="topside" width="1000" height="1000"/>${seams}<rect class="lead" y="862" width="1000" height="138"/><rect class="boot" y="842" width="1000" height="20"/>`
    + `</g><path class="stem" d="M985 0C930 330 800 650 735 1000"/></svg><div class="marks" aria-hidden="true">${marks}</div>`;
}
