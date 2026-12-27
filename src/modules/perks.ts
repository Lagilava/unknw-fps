// The perks the statue sells: what each one does, its three levels and their prices. Only numbers and
// words, no DOM and no three.js. The screen is perk_screen.ts, the flags are PERK_FLAGS in hud_icons.ts, and
// three_fps_game.ts carries the effects out.
//
// Prices are set against what a run earns over its 52 waves (test:perks works it out): the first perk after wave
// two or three, something to buy every wave or two after that, and the last one only near the end of the year.

export type PerkId = "overcharge" | "vitality" | "aegis" | "adrenaline" | "stim"
  | "quickhands" | "livewire" | "sharpeye" | "secondwind" | "overtime";
/** The level owned of each perk, 1 to PERK_LEVELS. One you do not have is not in it. */
export type OwnedPerks = Partial<Record<PerkId, number>>;

export interface Perk {
  id: PerkId;
  name: string;
  /** One plain sentence. */
  does: string;
  /** What each level gives: `value` is what the game uses, `short` is how the screen says it. */
  levels: { value: number; short: string }[];
  cost: number;
}

export const PERK_LEVELS = 3;
/** A level costs this many times the first one. */
const LEVEL_PRICE = [1, 1.6, 3];

const perk = (id: PerkId, name: string, cost: number, does: string, levels: [number, string][]): Perk =>
  ({ id, name, cost, does, levels: levels.map(([value, short]) => ({ value, short })) });

export const PERKS: Perk[] = [
  perk("overcharge", "Overcharge", 350, "All your guns do more damage.", [[1.3, "+30%"], [1.45, "+45%"], [1.6, "+60%"]]),
  perk("vitality", "Vitality", 250, "You have more health.", [[50, "+50"], [75, "+75"], [100, "+100"]]),
  perk("aegis", "Aegis", 400, "Every hit on you hurts less.", [[.25, "25% less"], [.33, "33% less"], [.4, "40% less"]]),
  perk("adrenaline", "Adrenaline", 300, "You walk and run faster.", [[1.15, "+15%"], [1.2, "+20%"], [1.25, "+25%"]]),
  perk("stim", "Stim module", 400, "Your health grows back by itself.", [[2, "2 a second"], [3, "3 a second"], [4, "4 a second"]]),
  perk("quickhands", "Quick hands", 250, "You reload and change guns faster.", [[.75, "25% faster"], [.65, "35% faster"], [.55, "45% faster"]]),
  perk("livewire", "Live wire", 450, "Each kill sends lightning into enemies nearby.", [[2, "2 enemies"], [3, "3 enemies"], [4, "4 enemies"]]),
  perk("sharpeye", "Sharp eye", 300, "Headshot kills put bullets back in your gun.", [[.35, "1/3 clip"], [.65, "2/3 clip"], [1, "full clip"]]),
  perk("secondwind", "Second wind", 600, "Once a wave, you get up instead of dying.", [[.5, "half health"], [.75, "75% health"], [1, "full health"]]),
  perk("overtime", "Overtime", 400, "Slow time lasts longer and comes back sooner.", [[7, "7 seconds"], [8.5, "8.5 seconds"], [10, "10 seconds"]]),
];
const byId = new Map(PERKS.map(p => [p.id as string, p]));

/** Lightning from Live wire: how far it jumps (metres) and what it does, by level. */
export const LIVE_WIRE = { reach: 8, damage: [130, 190, 260] };
/** Second wind: seconds nothing can hurt you, and the shove that clears a space round you. */
export const SECOND_WIND = { safe: 3, reach: 7, damage: 60 };
/** Overtime: seconds until slow time is ready again, by level. */
export const OVERTIME_RECHARGE = [26, 23, 20];

export const perkLevel = (owned: OwnedPerks, id: PerkId) => owned[id] || 0;
/** What the level you own gives, or `none` without the perk. */
export function perkValue(owned: OwnedPerks, id: PerkId, none = 0) {
  const level = perkLevel(owned, id);
  return level ? byId.get(id)!.levels[level - 1].value : none;
}
/** The price of the next level, or null when there is none left. */
export function perkCost(owned: OwnedPerks, id: PerkId): number | null {
  const level = perkLevel(owned, id);
  return level < PERK_LEVELS ? Math.round(byId.get(id)!.cost * LEVEL_PRICE[level] / 10) * 10 : null;
}
export const canBuyPerk = (owned: OwnedPerks, xp: number) => PERKS.some(p => { const cost = perkCost(owned, p.id); return cost !== null && cost <= xp; });
export const allPerksOwned = (owned: OwnedPerks) => PERKS.every(p => perkLevel(owned, p.id) >= PERK_LEVELS);

/** The week's pay: XP for clearing a wave, on top of the kills. */
export const wavePay = (wave: number) => Math.min(200, 50 + 5 * Math.max(1, wave));

/** Perks out of a save. Saves from before the screen hold a number: how many of the first five had been bought, in order. */
export function readPerks(raw: unknown): OwnedPerks {
  const owned: OwnedPerks = {};
  if (typeof raw === "number") { for (const p of PERKS.slice(0, Math.min(5, Math.max(0, Math.floor(raw) || 0)))) owned[p.id] = 1; return owned; }
  if (!raw || typeof raw !== "object") return owned;
  for (const p of PERKS) {
    const level = Math.floor(Number((raw as Record<string, unknown>)[p.id]));
    if (level >= 1) owned[p.id] = Math.min(PERK_LEVELS, level);
  }
  return owned;
}
