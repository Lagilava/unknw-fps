// Notes, plates and leftovers in Grid 07 that can be read on the spot. The words are
// BEATS in lore_data.ts; this file builds the props and runs the reading card.
// No lights and no per-frame allocation: a handful of textured quads.
import { BEATS, type Beat } from "./lore_data";

const FOUND_KEY = "rb-story-found-v1";
const REACH = 2.6;
/** An open one stays open a little further than that, so that shifting your feet does not close it. */
const LEAVE = 3.8;

export function foundBeats(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(FOUND_KEY) || "[]")); } catch (_) { return new Set(); }
}

const SIZE: Record<Beat["look"], [number, number]> = {
  paper: [0.62, 0.8], chalk: [1.7, 0.7], screen: [1.9, 1.15], door: [1.15, 2.3], plate: [0.9, 0.5],
};

function paint(beat: Beat): HTMLCanvasElement {
  const [w, h] = SIZE[beat.look];
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = Math.round(512 * h / w);
  const c = cv.getContext("2d")!;
  const W = cv.width, H = cv.height;
  const lines = (rows: string[], top: number, gap: number, font: string, colour: string) => {
    c.fillStyle = colour; c.font = font; c.textAlign = "center"; c.textBaseline = "middle";
    rows.forEach((row, i) => c.fillText(row, W / 2, top + i * gap, W * 0.9));
  };
  if (beat.look === "paper") {
    c.fillStyle = "#d9d3c2"; c.fillRect(0, 0, W, H);
    c.fillStyle = "rgba(120,95,60,0.18)"; c.fillRect(0, H * 0.62, W, H * 0.38);
    c.fillStyle = "rgba(196,168,96,0.85)"; c.fillRect(W / 2 - 70, 0, 140, 36);
    if (beat.face[0] === "crane") {
      c.lineWidth = 10; c.lineCap = "round";
      const stroke = (colour: string, pts: number[]) => {
        c.strokeStyle = colour; c.beginPath(); c.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.stroke();
      };
      stroke("#d99a16", [120, 560, 120, 110, 430, 130]); stroke("#d99a16", [380, 128, 380, 250]);
      for (const [x, y, colour] of [[240, 430, "#2b5c9a"], [350, 470, "#b4362f"]] as const) {
        c.strokeStyle = colour; c.beginPath(); c.arc(x, y, 30, 0, Math.PI * 2); c.stroke();
        stroke(colour, [x, y + 30, x, y + 110, x - 30, y + 160]); stroke(colour, [x, y + 110, x + 30, y + 160]); stroke(colour, [x - 45, y + 70, x + 45, y + 60]);
      }
      stroke("#d99a16", [320, 438, 322, 408, 338, 428, 350, 400, 364, 428, 380, 408, 380, 440]);
    } else {
      lines(beat.face, H * 0.22, H * 0.15, "700 50px 'Courier New', monospace", "#2a2822");
    }
  } else if (beat.look === "chalk") {
    lines(beat.face, H * (beat.face.length > 2 ? 0.22 : 0.3), H * (beat.face.length > 2 ? 0.28 : 0.4), "700 58px 'Comic Sans MS', cursive", "#f2d65c");
  } else if (beat.look === "screen") {
    c.fillStyle = "#0b0f14"; c.fillRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#1b3a63"); g.addColorStop(1, "#0c1626");
    c.fillStyle = g; c.fillRect(18, 18, W - 36, H - 36);
    lines([beat.face[0]], H * 0.2, 0, "700 30px Arial", "#ff5d52");
    lines([beat.face[1]], H * 0.5, 0, "900 62px Arial", "#ffffff");
    c.fillStyle = "#d9a521"; c.fillRect(18, H * 0.74, W - 36, H * 0.13);
    lines([beat.face[2]], H * 0.805, 0, "700 26px Arial", "#14100a");
  } else if (beat.look === "door") {
    c.fillStyle = "#e9e4d8"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#5e3219"; c.fillRect(30, 30, W - 60, H - 30);
    c.strokeStyle = "rgba(0,0,0,0.35)"; c.lineWidth = 12;
    for (const [y, hh] of [[0.1, 0.34], [0.52, 0.4]]) c.strokeRect(90, H * y, W - 180, H * hh);
    lines(beat.face, H * 0.065, 0, "700 70px Georgia, serif", "#e8d9a0");
    c.fillStyle = "#c9a857"; c.beginPath(); c.arc(W - 90, H * 0.49, 18, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#6a432a"; c.lineWidth = 4;
    for (let i = 0; i < 26; i++) { const x = W - 150 + (i * 37) % 90, y = H * 0.52 + (i * 53) % 70; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y + 9); c.stroke(); }
  } else {
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#b99a5b"); g.addColorStop(0.5, "#8d7140"); g.addColorStop(1, "#a88a4f");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = "#4d3d20"; c.lineWidth = 8; c.strokeRect(12, 12, W - 24, H - 24);
    lines(beat.face, H * 0.27, H * 0.24, "700 36px Georgia, serif", "#241c0c");
  }
  return cv;
}

export function createStoryBeats(THREE: any, scene: any, addCollider?: (x: number, z: number, w: number, d: number) => void) {
  const group = new THREE.Group();
  group.name = "StoryBeats";
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.9 });
  const holders = new Map<Beat, any>();
  for (const beat of BEATS) {
    const [w, h] = SIZE[beat.look];
    const map = new THREE.CanvasTexture(paint(beat));
    map.colorSpace = THREE.SRGBColorSpace;
    const material = beat.look === "screen"
      ? new THREE.MeshBasicMaterial({ map })
      // Chalk is the writing alone, straight on the wall behind it.
      : new THREE.MeshStandardMaterial({ map, roughness: beat.look === "plate" ? 0.45 : 0.9, alphaTest: beat.look === "chalk" ? 0.4 : 0 });
    const holder = new THREE.Group();
    holder.position.set(beat.at[0], beat.at[1], beat.at[2]);
    holder.rotation.y = beat.ry;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    face.position.set(0, beat.look === "door" ? h / 2 : 0, 0.07);
    holder.add(face);
    if (beat.look === "door") {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.08, 0.1), wood);
      slab.position.set(0, (h + 0.08) / 2, 0.005);
      holder.add(slab);
      addCollider?.(beat.at[0], beat.at[2], 0.4, w + 0.2);
    } else if (beat.id === "statue") {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, beat.at[1], 0.1), wood);
      post.position.set(0, -beat.at[1] / 2, 0);
      holder.add(post);
      scene.userData.propColliders?.push({ minX: beat.at[0] - w / 2, maxX: beat.at[0] + w / 2, minZ: beat.at[2] - .1, maxZ: beat.at[2] + .1, minY: 0, maxY: beat.at[1] + h / 2 });
    }
    group.add(holder); holders.set(beat, holder);
  }
  scene.add(group);

  const card = document.createElement("aside");
  card.id = "story-note";
  card.setAttribute("role", "status");
  card.hidden = true;
  document.body.append(card);

  const found = foundBeats();
  let near: Beat | null = null;
  let reading: Beat | null = null;
  const close = () => { reading = null; card.hidden = true; };
  const state = {
    prompt: "",
    get active() { return !!near; },
    /** `cleared` is how many waves are behind you: some of these only turn up later. */
    update(x: number, z: number, playing: boolean, cleared: number) {
      near = null;
      if (!playing) { state.prompt = ""; if (reading) close(); return; }
      let best = REACH;
      for (const beat of BEATS) {
        const here = beat.wave <= cleared, holder = holders.get(beat);
        if (holder.visible !== here) holder.visible = here;
        const d = Math.hypot(x - beat.at[0], z - beat.at[2]);
        if (here && d < (beat === reading ? LEAVE : best)) { best = beat === reading ? 0 : d; near = beat; }
      }
      if (reading && near !== reading) close();
      // Nothing is picked up, so nothing is put down: one press reads it, and walking away is the end of it.
      state.prompt = !near || reading ? "" : `PRESS E: ${near.words.length && near.id !== "drawing" ? "READ" : "LOOK AT"} ${near.title.toUpperCase()}`;
    },
    interact() {
      if (!near) return;
      if (reading) return close();
      reading = near;
      found.add(near.id);
      try { localStorage.setItem(FOUND_KEY, JSON.stringify([...found])); } catch (_) {}
      card.textContent = "";
      const add = (tag: string, text: string) => { const el = document.createElement(tag); el.textContent = text; card.append(el); };
      add("strong", near.title);
      add("p", near.about);
      for (const line of near.words) {
        if (typeof line !== "string") add("p", `${line[0]}:`);
        add("q", typeof line === "string" ? line : line[1]);
      }
      add("small", `Walk away to close. ${found.size} of ${BEATS.length} found.`);
      card.hidden = false;
    },
  };
  return state;
}
