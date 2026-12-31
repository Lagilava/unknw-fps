export const SETTINGS_STORAGE_KEY = "room-breach-settings-v2";

/** The colour grading room (?grade, grade_panel.ts). It shows the game as shipped, so nobody's own settings count there or are changed. */
export const GRADING = typeof location !== "undefined" && new URLSearchParams(location.search).has("grade");

export function loadSettings(key = SETTINGS_STORAGE_KEY) {
  if (GRADING) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (_) {
    return null;
  }
}

export function saveSettings(next, key = SETTINGS_STORAGE_KEY) {
  if (GRADING) return;
  try {
    localStorage.setItem(key, JSON.stringify({ ...(loadSettings(key) || {}), ...next }));
  } catch (_) {}
}

/** Goes up when an action moves to another default key, so choices saved before that can be carried over. */
export const KEY_LAYOUT = 3;

/**
 * The player's own keys, by the default key of each action. Layout 2 moved looking back to V, which was the knife's
 * key. If the player already uses V for something else, looking back gets the key that one left free. Layout 3 took
 * the knife out of the game, so whatever was saved for it (Q) is dropped and that key is free.
 */
export function savedKeybindings(settings: any): Record<string, string> {
  const keys: Record<string, string> = { ...(settings?.keybindings || {}) };
  if (!settings?.keybindings || settings.keyLayout >= KEY_LAYOUT) return keys;
  delete keys.KeyQ;
  if (!(settings.keyLayout >= 2)) {
    delete keys.KeyV;
    let key = "KeyV", taken: string | undefined;
    while ((taken = Object.keys(keys).find(other => keys[other] === key))) key = taken;
    if (key !== "KeyV") keys.KeyV = key;
  }
  return keys;
}
