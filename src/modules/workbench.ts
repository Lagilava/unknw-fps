// The clock of the Pack-a-Punch press and of the mystery box: what moves when, without three.js.
// The hands (animate-hand-work.py), the machine, the sounds (`pack_upgrade`, `box_reveal`) and the camera all keep these
// seconds. The press is set by its sound: the hammer falls .95 and 1.3 s into it, and it starts at PRESS.sound.

import { clamp, ease } from "./body_rig";
import type { GunType } from "./gun_config";

export const PRESS = { sound: .2, bite: .55, shut: .84, blows: [1.15, 1.5], open: 1.66, out: 1.72, grab: 1.95, seconds: 4 };
const past = (t: number, from: number, to: number) => clamp((t - from) / (to - from), 0, 1);

/** Where the crosshead is above its rest (metres; the collar is .09 below it) and how far the shutter is down, `t` seconds in. */
export function pressMotion(t: number, level = 1) {
  const [first, last] = PRESS.blows, high = .24 + Math.min(level, 7) * .022, DOWN = -.09;
  let head = 0;
  if (t > .62 && t < first - .05) head = high * ease(past(t, .62, first - .17)) + .012 * Math.sin(t * 90) * past(t, .9, 1.05);  // wound up, trembling, still
  else if (t < first) head = t <= .62 ? 0 : high + (DOWN - high) * past(t, first - .05, first) ** 2;
  else if (t < last - .05) head = DOWN + (high * .8 - DOWN) * ease(past(t, first + .05, last - .1));
  else if (t < last) head = high * .8 + (DOWN - high * .8) * past(t, last - .05, last) ** 2;
  else head = DOWN * (1 - ease(past(t, 1.75, 2.9)));
  if (t < .62) head = 0;
  const shutter = past(t, PRESS.shut, PRESS.shut + .07) ** 2 * (1 - ease(past(t, PRESS.open, PRESS.open + .1)));
  const heat = t < PRESS.bite ? .25 * past(t, 0, PRESS.bite) : t < last ? .35 + .3 * past(t, PRESS.bite, last) : Math.exp(-(t - last) * 1.1);
  return { head, shutter, heat };
}

export const BOX = { grip: .62, heave: .92, flung: 1.2, first: 1.2, near: 2.45, pick: 3.1, take: 3.5, back: .75, seconds: 3.5 };
const LID_HELD = 27 * Math.PI / 180;
/** How far the lid is lifted by hand (radians). After `flung` it flies on by itself. */
export function lidByHand(t: number) {
  if (t < .32) return 0;
  const rattle = t < BOX.heave ? .035 * Math.abs(Math.sin(t * 41)) * Math.abs(Math.sin(t * 9.7)) * past(t, .32, .5) : 0;
  return rattle + LID_HELD * ease(past(t, BOX.heave, BOX.heave + .3)) ** 1.3;
}
/** The guns it shows on the way, each with the second it comes up: quick, then slower, then one that nearly is it. */
export function boxShow(guns: GunType[], result: GunType | null, random: () => number) {
  const show: { at: number; gun: GunType }[] = [];
  let at = BOX.first, last: GunType | null = null, gap = .07;
  while (at < BOX.near) {
    const pool = guns.filter(g => g !== last && g !== result);
    last = pool[Math.floor(random() * pool.length)]; show.push({ at, gun: last });
    at += gap; gap *= 1.13;
  }
  const rest = guns.filter(g => g !== last && g !== result), wanted = rest.filter(isRare), tease = wanted.length ? wanted : rest;
  show.push({ at: BOX.near, gun: tease[Math.floor(random() * tease.length)] });
  return show;
}
/** Worth a bigger moment when the box gives one. */
export const isRare = (gun: GunType) => gun === "sniper" || gun === "lmg" || gun === "akimbo" || gun === "flak";
