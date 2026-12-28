// Saved games. A save is always a checkpoint: the moment a wave was cleared, before the next one starts.
// Pure storage, no DOM and no three.js: what goes into a checkpoint and how it is put back is in
// three_fps_game.ts (captureRun, restoreRun), the screen is save_screen.ts.
import { readPerks, type OwnedPerks } from "./perks";

export const SAVES_KEY = "rb-saves-v1";
const VERSION = 1;

export type SlotId = "auto" | "previous" | "slot1" | "slot2" | "slot3";
export const SLOTS: { id: SlotId; name: string; manual: boolean }[] = [
  { id: "auto", name: "Autosave", manual: false },
  { id: "previous", name: "Previous run", manual: false },
  { id: "slot1", name: "Slot 1", manual: true },
  { id: "slot2", name: "Slot 2", manual: true },
  { id: "slot3", name: "Slot 3", manual: true },
];

export interface SavedGun { mag: number; ammo: number; level: number; owned: boolean }
export interface SavedRun {
  run: string;        // the same for every checkpoint of one run
  at: number;         // when it was written, ms since 1970
  cleared: number;    // waves behind you; loading starts the one after
  heard: number;      // the last wave whose visit has been watched
  counted: { kills: number; seconds: number; again: boolean }; // the part of it an earlier death already put in the lifetime record
  score: number; xp: number; perks: OwnedPerks;
  kills: number; shots: number; hits: number; seconds: number;
  gun: string; guns: Record<string, SavedGun>;
  flame: { owned: boolean; out: boolean; level: number };
  /** Generators and hydrants left running (map_objects.ts). */
  running: number[];
  x: number; z: number; yaw: number;
}

const num = (value: unknown, low = 0, high = 1e9) => {
  const n = typeof value === "number" && Number.isFinite(value) ? value : low;
  return Math.min(high, Math.max(low, n));
};
const whole = (value: unknown, low = 0, high = 1e9) => Math.floor(num(value, low, high));
const obj = (value: unknown): Record<string, any> => value && typeof value === "object" ? value as Record<string, any> : {};

/** A save that can be played, or null. Bad numbers are repaired; a save with no wave in it is not a save. */
export function readable(raw: unknown): SavedRun | null {
  const s = obj(raw), flame = obj(s.flame), counted = obj(s.counted), guns: Record<string, SavedGun> = {};
  if (!Number.isFinite(s.cleared) || s.cleared < 1) return null;
  for (const [name, value] of Object.entries(obj(s.guns))) {
    const g = obj(value);
    guns[name] = { mag: whole(g.mag, 0, 999), ammo: whole(g.ammo, 0, 999), level: whole(g.level, 0, 99), owned: g.owned === true };
  }
  return {
    run: String(s.run || "old"), at: num(s.at, 0, 1e15), cleared: whole(s.cleared, 1, 998), heard: whole(s.heard, 0, 999),
    counted: { kills: whole(counted.kills), seconds: num(counted.seconds), again: counted.again === true },
    score: whole(s.score), xp: whole(s.xp), perks: readPerks(s.perks),
    kills: whole(s.kills), shots: whole(s.shots), hits: whole(s.hits), seconds: num(s.seconds),
    gun: String(s.gun || ""), guns,
    flame: { owned: flame.owned === true, out: flame.out === true, level: whole(flame.level, 0, 99) },
    running: Array.isArray(s.running) ? s.running.filter((id: unknown) => Number.isInteger(id)).slice(0, 40) : [],
    x: num(s.x, -1e4, 1e4), z: num(s.z, -1e4, 1e4), yaw: num(s.yaw, -1e4, 1e4),
  };
}

type Saves = Partial<Record<SlotId, SavedRun>>;

export function loadSaves(): Saves {
  const saves: Saves = {};
  try {
    const file = obj(JSON.parse(localStorage.getItem(SAVES_KEY) || "null"));
    for (const { id } of SLOTS) {
      const save = readable(obj(file.slots)[id]);
      if (save) saves[id] = save;
    }
  } catch (_) { /* an unreadable file is no saves */ }
  return saves;
}

/** False when the browser would not keep it (storage full or blocked). */
function store(saves: Saves) {
  try { localStorage.setItem(SAVES_KEY, JSON.stringify({ version: VERSION, slots: saves })); } catch (_) { return false; }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("rb:saves"));
  return true;
}

/**
 * Keeps the run as it goes. The autosave of another run moves aside first, so a new game never destroys
 * the last one. `aside` asks for the same when this run was picked up from an older save of its own.
 */
export function autosave(save: SavedRun, aside = false) {
  const saves = loadSaves();
  if (saves.auto && (aside || saves.auto.run !== save.run)) saves.previous = saves.auto;
  saves.auto = save;
  return store(saves);
}

export function saveTo(id: SlotId, save: SavedRun) {
  return store({ ...loadSaves(), [id]: { ...save, at: Date.now() } });
}

export function deleteSave(id: SlotId) {
  const saves = loadSaves();
  delete saves[id];
  return store(saves);
}

/** The save Continue opens: the one written last. */
export function latestSave(): SavedRun | null {
  return Object.values(loadSaves()).reduce<SavedRun | null>((best, save) => !best || save.at > best.at ? save : best, null);
}

export const countUp = (save: SavedRun) => { save.counted = { kills: save.kills, seconds: save.seconds, again: true }; };

/** A death puts a run's kills in the lifetime record. Its saves remember that, so trying again does not count them twice. */
export function markCounted(run: string) {
  const saves = loadSaves();
  for (const save of Object.values(saves)) if (save.run === run) countUp(save);
  store(saves);
}

/** The year is over: there is nothing left of this run to go back to, except what the player saved by hand. */
export function finishRun(run: string) {
  const saves = loadSaves();
  if (saves.auto?.run !== run) return;
  delete saves.auto;
  store(saves);
}
