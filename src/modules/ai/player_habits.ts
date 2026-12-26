// What the player has been doing lately, from what an onlooker could see: where they stand, how they move, who can see
// them. No input is read and nothing here touches damage or accuracy. Every habit fades once they change it.

import type { Point, Target } from "./types";

export interface Habits { still: number; sprint: number; far: number; close: number; hidden: number; leaving: number }
export type Habit = keyof Habits;

export function createPlayerHabits() {
  const now: Habits = { still: 0, sprint: 0, far: 0, close: 0, hidden: 0, leaving: 0 };
  let homeX = 0, homeZ = 0, started = false;
  /** Seconds to learn a habit and to forget it. */
  const lean = (key: Habit, on: boolean, dt: number) => { now[key] += ((on ? 1 : 0) - now[key]) * (1 - Math.exp(-dt / (on ? 5 : 9))); };
  return {
    now,
    /** `seen`: does anyone see them. `range`: how far off the fight is. `pack`: the middle of those chasing. */
    update(t: Target, seen: boolean, range: number, pack: Point | null, dt: number) {
      if (!started) { homeX = t.x; homeZ = t.z; started = true; }
      const k = 1 - Math.exp(-dt / 4); homeX += (t.x - homeX) * k; homeZ += (t.z - homeZ) * k;
      const speed = Math.hypot(t.vx, t.vz), away = pack ? (t.x - pack.x) * t.vx + (t.z - pack.z) * t.vz : 0;
      lean("still", Math.hypot(t.x - homeX, t.z - homeZ) < 2.4, dt);
      lean("sprint", speed > 4.6, dt);
      lean("far", range > 17, dt);
      lean("close", range < 6.5, dt);
      lean("hidden", !seen, dt);
      lean("leaving", speed > 2.4 && away > 0 && range > 4, dt);
    },
    reset() { for (const key of Object.keys(now) as Habit[]) now[key] = 0; started = false; },
  };
}
