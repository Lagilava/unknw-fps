// Shared by simulation and HUD so the displayed objective cannot drift.
export const RELAY_UPLOAD_SECONDS = 7;

// A frame is worked out in one go down to 29 a second. At 40 the next frame after a slow one did everything about the
// enemies twice, was late for that reason, and so was the one after it.
const LONGEST_STEP = 1 / 29;

// Preserve elapsed gameplay time below that without taking oversized collision
// steps. Long stalls drop excess time instead of creating a catch-up death spiral.
export function simulationFrame(rawDt: number) {
  const elapsed = Number.isFinite(rawDt) ? Math.max(0, Math.min(rawDt, 0.1)) : 0;
  const steps = Math.max(1, Math.ceil(elapsed / LONGEST_STEP));
  return { steps, dt: elapsed / steps };
}
