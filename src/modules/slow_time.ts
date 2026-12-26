// Slow time: the player's ability (G). For SLOW_SECONDS everything in the arena except the
// player runs at SLOW_SCALE. Earned by clearing wave SLOW_AFTER_WAVE.
//
// This file is only the clock and the rules, with no three.js in it. The frame loop multiplies
// its step by `scale` for the world and keeps the plain step for the player. The picture
// (a front running out over the ground, colour draining behind it) is in arena_post.ts and
// reads `reach` and `strength`.

/** Clearing this wave unlocks it, so it works from the next one on. */
export const SLOW_AFTER_WAVE = 7;
export const SLOW_SECONDS = 3;
export const SLOW_SCALE = 0.16;
export const SLOW_RECHARGE_SECONDS = 30;
/** Each kill takes this much off the recharge. */
export const SLOW_KILL_REFUND = 2;
/** The front is past everything you can see at this distance (metres). */
export const SLOW_REACH = 180;

const EASE_IN = 0.16, EASE_OUT = 0.45, FRONT_OUT = 1.1;
const smooth = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

export type SlowTime = ReturnType<typeof createSlowTime>;

export function createSlowTime() {
  let left = 0;       // seconds of slow time still to run
  let since = 0;      // seconds since it began
  let after = EASE_OUT; // seconds since it ended
  let from = 1;       // the scale it ended at, so an early end eases from where it was
  let mine = false;   // this player pressed the button, not a teammate
  let recharge = 0, clock = 0;

  const scaleNow = () => left > 0
    ? 1 + (SLOW_SCALE - 1) * smooth(since / EASE_IN)
    : from + (1 - from) * smooth(after / EASE_OUT);

  function finish() {
    from = scaleNow();
    left = 0; after = 0;
  }

  return {
    get active() { return left > 0; },
    get left() { return left; },
    get recharge() { return recharge; },
    /** 0..1, how much of this player's own use is left; 0 when a teammate started it. */
    get running() { return mine ? left / SLOW_SECONDS : 0; },
    /** 0..1, how far it has recharged. */
    get charge() { return 1 - recharge / SLOW_RECHARGE_SECONDS; },
    get ready() { return left <= 0 && recharge <= 0; },
    /** How fast the world runs, 1 = normal. */
    get scale() { return scaleNow(); },
    /** The world's own seconds. Use it instead of performance.now() for anything an enemy does. */
    get clock() { return clock; },
    /** 0..1: how strongly the picture shows it. */
    get strength() { return left > 0 ? smooth(since / EASE_IN) : 1 - smooth(after / EASE_OUT); },
    /** Metres from the player to the front. Slow at first so you see it leave, then it is gone. */
    get reach() {
      if (left > 0) { const k = Math.min(1, since / FRONT_OUT); return SLOW_REACH * k * k; }
      const k = 1 - Math.min(1, after / EASE_OUT); return SLOW_REACH * k * k;
    },

    /** Starts it if it is charged. `free`: a teammate did it, so it costs this player nothing. */
    start(free = false) {
      if (free ? left > 0 : !(left <= 0 && recharge <= 0)) return false;
      left = SLOW_SECONDS; since = 0; mine = !free;
      if (!free) recharge = SLOW_RECHARGE_SECONDS;
      return true;
    },
    /** Real seconds, every frame. True on the frame it runs out. */
    update(dt: number) {
      clock += dt * scaleNow();
      if (left > 0) {
        since += dt;
        if (left > dt) { left -= dt; return false; }
        finish();
        return true;
      }
      after = Math.min(EASE_OUT, after + dt);
      recharge = Math.max(0, recharge - dt);
      return false;
    },
    /** Ends it early (the wave is over, you are down). */
    stop() { if (left > 0) finish(); },
    onKill() { recharge = Math.max(0, recharge - SLOW_KILL_REFUND); },
    refill() { recharge = 0; },
    reset() { left = 0; since = 0; after = EASE_OUT; from = 1; recharge = 0; },
  };
}
