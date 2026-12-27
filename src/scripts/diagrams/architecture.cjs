// How the game is put together.
const { C, head, ticket } = require("./style.cjs");
module.exports = () => {
  const W = 1200, H = 900;
  let s = head(W, H, "How the game is put together", "One big game file runs every frame. Two older scripts build the world. About 130 small modules each own one job.");
  s += `  <text x="40" y="128" class="h">Where it runs</text>\n`;
  [["Browser", "GitHub Pages, Vite build"], ["Desktop", "Electron, app://game/ scheme"], ["Android", "Capacitor 8, same build"], ["Tests", "Playwright and Node sims"]]
    .forEach(([a, b], i) => { s += ticket(40 + i * 284, 140, 268, 66, C.blue, [["t", a], ["m", b]], 0); });
  s += `  <path d="M600 214 V242" class="line" marker-end="url(#ar)"/>\n`;

  s += `  <text x="40" y="266" class="h">The world (classic scripts)</text>\n`;
  s += ticket(40, 278, 300, 190, C.green, [["t", "environment.js"], ["s", "34 by 40 site grid in 4 m cells,"], ["s", "collision, concrete and slab surfaces", 30],
    ["t", "exterior_map.js"], ["s", "the street district, building footprints,"], ["s", "car alarms, the plaza statue"]]);
  s += `  <rect x="372" y="266" width="456" height="202" fill="${C.yellow}"/>\n`;
  s += `  <text x="392" y="300" class="t" style="font-size:24px">three_fps_game.ts</text>\n`;
  s += `  <text x="392" y="322" class="s">About 25 000 lines. Owns the frame.</text>\n`;
  [["bootGame()", "world, pools, every shader linked, then ready"], ["animate()", "input, arena, bodies, effects, sound, picture"],
   ["waves", "relay uploads, blackouts, story visits, saves"], ["window.__rb*()", "live diagnostics for every system"]]
    .forEach(([a, b], i) => { s += `  <text x="392" y="${354 + i * 26}" class="m" style="fill:${C.ink}">${a}</text><text x="520" y="${354 + i * 26}" class="s">${b}</text>\n`; });
  s += `  <path d="M342 372 H366" class="line" marker-end="url(#ar)"/>\n`;
  s += `  <text x="860" y="266" class="h">Tools beside the game</text>\n`;
  s += ticket(860, 278, 300, 190, C.white, [["t", "dev.html"], ["s", "named presets per system, applied live", 30],
    ["t", "Labs"], ["s", "fx_lab, anim_lab, story_lab, map_photo:"], ["s", "the real code, stepped frame by frame"]]);
  s += `  <path d="M856 372 H834" class="line" marker-end="url(#ar)"/>\n`;
  s += `  <path d="M600 476 V504" class="line" marker-end="url(#ar)"/>\n`;

  s += `  <text x="40" y="528" class="h">The systems (ES modules)</text>\n`;
  const sys = [
    [C.blue, "Picture", ["Three.js r166, WebGL on", "desktop, WebGPU on phones,", "weather per wave, FSR 1"]],
    [C.green, "Body and moves", ["hand-tuned movement, Rapier", "queries, roll, slide, crouch,", "slow time on G"]],
    [C.pink, "Enemy squads", ["what each one has seen or", "heard, roles, cover, attack", "turns, morale, 1 m routes"]],
    [C.orange, "Animation", ["blended clips that keep their", "feet on the floor, drones", "animated in Blender"]],
    [C.yellow, "Effects", ["every particle in two draw calls,", "a thrown-fire flamethrower,", "breakable drone armour"]],
    [C.white, "Sound", ["plain Web Audio, 3D voices,", "a recorded score with a chapter", "for every wave"]],
    [C.blue, "Weapons", ["models baked in Blender,", "hands fitted to every grip,", "engraved upgrades"]],
    [C.pink, "Story", ["scenes on their own canvas,", "the Archive, things to read", "in the world, saved games"]],
    [C.green, "Multiplayer", ["PeerJS and WebRTC, co-op", "and versus, optional relay", "server for hard networks"]],
    [C.orange, "Menus and HUD", ["a ferry company's tickets over", "the live scene, a HUD with", "no panels"]],
  ];
  sys.forEach(([col, name, lines], i) => {
    const x = 40 + (i % 5) * 226, y = 540 + Math.floor(i / 5) * 136;
    s += ticket(x, y, 212, 124, col, [["t", name, 26], ...lines.map(l => ["s", l])]);
  });
  s += `  <rect x="40" y="826" width="1120" height="44" fill="none" stroke="${C.paint}" stroke-opacity=".6" stroke-dasharray="5 5"/>\n`;
  s += `  <text x="58" y="854" class="s on">assets/: sky HDRs, photographed textures, Blender models and clips, the score, the sound bank, story scenes. A sibling of the page, loaded as ../assets/</text>\n`;
  return s + "</svg>\n";
};
