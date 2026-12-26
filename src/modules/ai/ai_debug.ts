// The squads' thinking, drawn over the game: what each one knows, its role, its place, and who holds an attack.
// Off unless asked for (window.__rbAiDebug(true)); then one 2D canvas and nothing in the scene.

import type { Fighter, Point } from "./types";
import type { SquadDirector } from "./squad_director";

const INK: Record<string, string> = { leader: "#ffd24a", assault: "#ff6b57", flanker: "#c58bff", suppressor: "#ff9d3c", defender: "#7fd08a", disruptor: "#5fe0c8", hunter: "#ff4fa0", reserve: "#b8bec6" };

/** `project` turns a world point into canvas pixels, or null behind the camera. */
export function createAiDebug(director: () => SquadDirector, project: (x: number, y: number, z: number) => Point | null) {
  let canvas: HTMLCanvasElement | null = null;
  return {
    get on() { return !!canvas; },
    show(on: boolean) {
      if (on === !!canvas) return;
      if (!on) { canvas!.remove(); canvas = null; return; }
      canvas = document.createElement("canvas"); canvas.id = "ai-debug";
      canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:40";
      document.body.append(canvas);
    },
    draw(enemies: Iterable<Fighter>) {
      if (!canvas) return;
      const w = canvas.width = innerWidth, h = canvas.height = innerHeight, g = canvas.getContext("2d")!, ai = director();
      g.clearRect(0, 0, w, h); g.font = "12px monospace"; g.lineWidth = 1.5;
      const line = (a: Point | null, b: Point | null, ink: string, dash: number[] = []) => { if (!a || !b) return; g.strokeStyle = ink; g.setLineDash(dash); g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke(); };
      const mark = (at: Point | null, ink: string, r: number) => { if (!at) return; g.strokeStyle = ink; g.setLineDash([]); g.beginPath(); g.arc(at.x, at.z, r, 0, 7); g.stroke(); };
      for (const e of enemies) {
        const m = e.mind; if (!m || !e.alive) continue;
        const p = e.mesh.position, ink = INK[m.order.role], feet = project(p.x, .1, p.z), head = project(p.x, 2.5, p.z);
        if (m.order.point) { const at = project(m.order.point.x, .1, m.order.point.z); line(feet, at, ink); mark(at, ink, m.order.covered ? 7 : 4); }
        if (m.memory) { const at = project(m.memory.x, .1, m.memory.z); line(feet, at, m.sees ? "#ffffff88" : "#ffffff44", [4, 5]); if (!m.sees) mark(at, "#fff", 5); }
        if (!head) continue;
        const held = ai.attacks.held.filter(r => r.enemy === e).map(r => r.attackType).join("+"), rows = [
          `#${m.squad}.${m.slot} ${m.order.role}${m.order.why ? " " + m.order.why : ""}${m.order.hide ? " down" : ""}`,
          `${m.state} ${m.awareness.toFixed(1)}  ${e.aiPhase || ""}`,
          `stab ${Math.round(e.stability?.current ?? 0)} pin ${m.pinned.toFixed(1)}${held ? " [" + held + "]" : ""}${m.stuck.stuckFor ? " STUCK " + m.stuck.stuckFor.toFixed(1) : ""}`,
        ];
        rows.forEach((text, i) => { const y = head.z - 40 + i * 14; g.fillStyle = "#000a"; g.fillRect(head.x - 4, y - 11, g.measureText(text).width + 8, 14); g.fillStyle = i ? "#fff" : ink; g.fillText(text, head.x, y); });
      }
    },
  };
}
