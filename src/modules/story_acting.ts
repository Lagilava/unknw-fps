// The acting in the story scenes. Film actors spoke short lines in different moods; story_takes.ts holds what their faces and heads
// did. This picks the takes for each subtitle and joins them so the mouth works for as long as the words would take, then lets
// the face stay on what was just said. There are no voices, so any words will do: what counts is that a person really said them that way.
// Where people stand, where they look and when they cry is still directed line by line in juno.ts, underneath this.
import type { LineId } from "./juno";
import { TAKES, TAKE_SHAPES, type Mood, type Take } from "./story_takes";

/** Who on screen speaks as whom, and which actor plays them. */
const PLAYERS: Record<string, [speaks: string, cast: string]> = { juno_17: ["Juno", "juno"], juno_library: ["Juno", "juno"], you_21: ["You", "you"], vey_52: ["Lucan Vey", "vey"], adeyemi_60: ["Mrs. Adeyemi", "adeyemi"] };
/** Is this line said by whoever is on screen? */
export const speaks = (look: string, speaker: string) => PLAYERS[look]?.[0] === speaker;
/** One letter for each subtitle: n plain, s sad, a angry, h glad, f worried. Say what the words hide, not what they say. */
export const MOODS: Partial<Record<LineId, string>> = {
  juno_1: "anaaafna", juno_2: "nnfnhssn", juno_4: "nnnnhsn", juno_7: "hhhnss", juno_11: "snnhss", juno_16: "fnnnsn", juno_21: "nnsass", juno_26: "hsnhs", juno_31: "nsnnnsn",
  vey_40: "hnnha", adeyemi_44: "nssas",
  you_ferry: "nnnsnnnssn",
  end_told: "nsnsnssss", end_money: "n", end_free: "n", end_rent: "ss", end_home: "nnss",
  alive_wake: "sfas", alive_letters: "s", alive_home: "hh",
};

export interface Performance { shapes: Record<string, number>; turn: number; up: number; tilt: number }
interface Part { take: Take; start: number; from: number; rate: number }
const RATE = 30, N = TAKE_SHAPES.length, WIDE = N + 3, JOIN = .22;
const value = (text: string, i: number) => { const c = text.charCodeAt(i); return ((c === 125 ? 92 : c) - 35) / 89; };
const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

/** The takes for one subtitle, end to end, for `speaking` seconds. The same line is always played the same way. */
function arrange(cast: string, mood: Mood, seed: number, speaking: number): Part[] {
  const pool = TAKES[cast][mood] || TAKES[cast].n!, parts: Part[] = [];
  let at = 0;
  for (let i = 0; i < 6; i++) {
    const take = pool[(seed + i) % pool.length], lead = Math.min(take[0], i ? 3 : 6), whole = (take[1] - take[0]) / RATE, left = speaking - at;
    // The last one is sped up or held back a little so that it ends with the words; what still does not fit is cut on a breath.
    const last = left < whole * 1.3 || i === 5, rate = last ? Math.max(.8, Math.min(1.25, whole / Math.max(.3, left))) : 1;
    parts.push({ take, start: at - lead / RATE, from: (take[0] - lead) / RATE, rate });
    if (last) break;
    at += whole + .10;
  }
  return parts;
}
const planned = new Map<string, Part[]>();

/**
 * What the face of whoever is on screen does `t` seconds into subtitle `phrase`, which takes `speaking` seconds to say.
 * Null when it is not them talking, or when nobody has played the line.
 */
export function perform(look: string, speaker: string, id: LineId, phrase: number, t: number, speaking: number): Performance | null {
  const [speaks, cast] = PLAYERS[look] || [], mood = MOODS[id]?.[phrase] as Mood | undefined;
  if (!cast || speaks !== speaker || !mood) return null;
  const key = `${look} ${id} ${phrase}`;
  let parts = planned.get(key);
  if (!parts) {
    // Count how often this mood has been used before in the scene, so that no take comes twice in a row.
    const before = [...MOODS[id]!.slice(0, phrase)].filter(m => m === mood).length;
    planned.set(key, parts = arrange(cast, mood, id.length * 3 + id.charCodeAt(id.length - 1) + before * 2, speaking));
  }
  const sum = new Float64Array(WIDE);
  for (const part of parts) {
    const share = part === parts[0] ? 1 : smooth((t - part.start) / JOIN); if (share <= 0) break;
    const data = part.take[2], last = data.length / WIDE - 1, f = Math.max(0, Math.min(last, (Math.max(0, t - part.start) * part.rate + part.from) * RATE)), a = Math.floor(f), b = Math.min(last, a + 1), k = f - a;
    for (let i = 0; i < WIDE; i++) { const v = value(data, a * WIDE + i) * (1 - k) + value(data, b * WIDE + i) * k; sum[i] += (v - sum[i]) * share; }
  }
  // Once the words are out the mouth closes, and most of the look stays.
  const after = smooth((t - speaking) / .5), shapes: Record<string, number> = {};
  TAKE_SHAPES.forEach((name, i) => { shapes[name] = sum[i] * (1 - after * (name === "jaw" || name === "lower" || name === "upper" || name === "pucker" ? .9 : .25)); });
  return { shapes, turn: (sum[N] - .5) * .9, up: (sum[N + 1] - .5) * .9, tilt: (sum[N + 2] - .5) * .9 };
}
