// Who may attack now. Big attacks take turns, so the player is never asked to dodge two unrelated things in the same
// moment. A refusal costs an enemy a short wait, not its cooldown.

import type { AttackType } from "./types";

export interface AttackReservation { enemy: object; targetId: string; attackType: AttackType; startTime: number; expiryTime: number; priority: number }

/** How many at once for a pack of `n`, the gap between two starts, and the longest one may be held. */
const LIMITS: Record<AttackType, { most: (n: number) => number; gap: number; hold: number }> = {
  heavy: { most: n => n >= 9 ? 2 : 1, gap: .7, hold: 1.4 },
  area: { most: () => 1, gap: 2, hold: 9 },
  emp: { most: () => 1, gap: .9, hold: 1.5 },
  teleport: { most: () => 1, gap: 1.1, hold: 5 },
  drop: { most: () => 1, gap: 4, hold: 4 },
  burst: { most: n => n >= 9 ? 3 : 2, gap: .12, hold: 1.5 },
  melee: { most: n => n >= 8 ? 3 : 2, gap: .14, hold: .9 },
};
/** What needs the whole of the player's attention. None of these may start within REACT of another. */
const DEMANDING: AttackType[] = ["heavy", "emp", "teleport", "area", "drop"], REACT = .55;

export function createAttackCoordinator() {
  const held: AttackReservation[] = [], last = new Map<string, number>();
  let granted = 0, refused = 0;
  const expire = (now: number) => { for (let i = held.length - 1; i >= 0; i--) if (held[i].expiryTime <= now) held.splice(i, 1); };
  return {
    /**
     * `pack` is how many are after this target; `priority` above 1 is the last one
     * standing, below 1 someone cut off from the plan.
     */
    request(enemy: object, targetId: string, attackType: AttackType, now: number, pack: number, priority = 1): boolean {
      expire(now);
      const limit = LIMITS[attackType];
      if (held.some(r => r.enemy === enemy && r.attackType === attackType)) return true;
      const rivals = held.filter(r => r.targetId === targetId && r.attackType === attackType).length;
      const since = (type: AttackType) => now - (last.get(targetId + type) ?? -99);
      const soon = pack > 1 && (since(attackType) < limit.gap * (priority < 1 ? 2.5 : 1) || (DEMANDING.includes(attackType) && DEMANDING.some(t => since(t) < REACT)));
      if (rivals >= limit.most(pack) + (priority > 1 ? 1 : 0) || soon) { refused++; return false; }
      held.push({ enemy, targetId, attackType, startTime: now, expiryTime: now + limit.hold, priority });
      last.set(targetId + attackType, now); granted++;
      return true;
    },
    lands(targetId: string, attackType: AttackType, at: number) { last.set(targetId + attackType, at); },
    holds: (enemy: object, attackType: AttackType) => held.some(r => r.enemy === enemy && r.attackType === attackType),
    release(enemy: object, attackType?: AttackType) { for (let i = held.length - 1; i >= 0; i--) if (held[i].enemy === enemy && (!attackType || held[i].attackType === attackType)) held.splice(i, 1); },
    count: (attackType: AttackType) => held.filter(r => r.attackType === attackType).length,
    reset() { held.length = 0; last.clear(); },
    held, stats: () => ({ granted, refused }),
  };
}
