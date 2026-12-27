/**
 * Lucan Vey talking over the loudspeakers while you play. What he says is vey_lines.ts; this decides when.
 * He answers what just happened or he keeps quiet: one remark at a time, a rest after each, and a line that
 * would come too late is dropped, never queued. Nothing here knows about the game, so it can be tested alone.
 */
import LINES from "./vey_lines";

export type Moment = keyof typeof LINES;
type Moments = Record<string, string[] | Record<string, string>>;

/** How likely he is to say something, how long before he does it again (seconds), and whether it may break in on him. */
const MANNERS: Record<Moment, { chance: number; rest: number; now?: boolean }> = {
  start: { chance: 1, rest: 0, now: true }, wave: { chance: .7, rest: 0 }, weeks: { chance: 1, rest: 0, now: true }, clear: { chance: .7, rest: 0 },
  low: { chance: .9, rest: 45 }, streak: { chance: .6, rest: 40 }, relay: { chance: .45, rest: 40 }, hiding: { chance: 1, rest: 60 },
  plea: { chance: 1, rest: 0, now: true }, plea_late: { chance: 1, rest: 0, now: true }, slow: { chance: .35, rest: 60 }, pack: { chance: .6, rest: 30 },
  dark: { chance: 1, rest: 0, now: true }, grid: { chance: 1, rest: 0, now: true }, back: { chance: 1, rest: 0 }, again: { chance: 1, rest: 0, now: true },
  death: { chance: 1, rest: 0, now: true },
};
/** Seconds of quiet after a remark. */
const QUIET = { often: 11, sometimes: 40 };
/** Seconds a line may be late, on a slow connection or computer. A reaction soon stops being one; an opening does not. */
const LATE = { reaction: 1.6, opening: 5 };

export interface Stage {
  /** Fetches the recording and says how many seconds it lasts, 0 if there is none. */
  load(name: string): Promise<number>;
  play(name: string, seconds: number): { stop(fade?: number): void } | null;
  caption(text: string, seconds: number): void;
  /** Whether he may speak of this now: not over a scene, a menu or another host's show. */
  allowed(moment: Moment): boolean;
  amount(): string;
  now(): number;
  random?(): number;
}
export interface Remark { key?: string | number; /** Only the first few lines fit this time. */ first?: number; /** Seconds to wait first. */ after?: number }

export const soundOf = (moment: string, key: string | number) => `vey_${moment}_${key}`;
export const veySounds = Object.entries(LINES as Moments).flatMap(([moment, lines]) =>
  (Array.isArray(lines) ? lines.map((_, i) => i + 1) : Object.keys(lines)).map(key => soundOf(moment, key)));

export function createVey(stage: Stage) {
  const random = stage.random ?? Math.random;
  const said = new Map<Moment, number>(), decks = new Map<Moment, number[]>();
  let busyUntil = -1e9, turn = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let voice: ReturnType<Stage["play"]> = null;

  /** The next line of a shuffled deck, so all of them are heard before one comes again. */
  function deal(moment: Moment, count: number, first: number) {
    let deck = decks.get(moment) ?? [];
    if (!deck.some(i => i < first)) {
      const last = said.has(moment) ? latest.get(moment) : -1;
      const fresh = Array.from({ length: count }, (_, i) => i).filter(i => !deck.includes(i)).map(i => [random(), i]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
      if (fresh.length > 1 && fresh[0] === last) fresh.push(fresh.shift()!);
      deck = [...deck, ...fresh];
    }
    const at = deck.findIndex(i => i < first), [pick] = deck.splice(at, 1);
    decks.set(moment, deck);
    latest.set(moment, pick);
    return pick;
  }
  const latest = new Map<Moment, number>();

  function hush(fade = .25) {
    turn++;
    clearTimeout(timer);
    voice?.stop(fade); voice = null;
    if (busyUntil > stage.now()) { busyUntil = stage.now(); stage.caption("", 0); }
  }

  /** Says something about what just happened, or nothing. Returns the words if he is going to. */
  function say(moment: Moment, { key, first, after = 0 }: Remark = {}): string | null {
    const lines = (LINES as Moments)[moment], manner = MANNERS[moment], amount = stage.amount(), now = stage.now();
    if (amount === "off") return null;
    if (!manner.now && (now < busyUntil + QUIET[amount === "sometimes" ? "sometimes" : "often"] || random() > manner.chance)) return null;
    if (said.has(moment) && now - said.get(moment)! < manner.rest) return null;
    const pick = Array.isArray(lines) ? deal(moment, lines.length, first ?? lines.length) + 1 : key ?? "";
    const text = Array.isArray(lines) ? lines[Number(pick) - 1] : lines[pick];
    if (!text) return null;
    hush();
    const mine = turn, name = soundOf(moment, pick), due = now + after;
    said.set(moment, now);
    busyUntil = due + 3; // holds the floor until the real length is known
    const ready = stage.load(name);
    const speak = async () => {
      const length = await ready;
      if (mine !== turn) return;
      if (stage.now() > due + LATE[manner.now ? "opening" : "reaction"] || !stage.allowed(moment)) { busyUntil = stage.now() - QUIET.often; return; }
      const seconds = length || 1.2 + text.length * .06;
      voice = length ? stage.play(name, length) : null;
      busyUntil = stage.now() + seconds;
      stage.caption(text, seconds + .5);
    };
    timer = setTimeout(() => void speak(), after * 1000);
    return text;
  }

  return { say, hush, speaking: () => stage.now() < busyUntil, has: (moment: Moment, key: string | number) => key in LINES[moment] };
}
