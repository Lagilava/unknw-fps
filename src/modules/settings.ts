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
export const KEY_LAYOUT = 2;

/**
 * The player's own keys, by the default key of each action. Layout 2 moved looking back from C to V and melee
 * from V to Q. An action whose new key the player already uses for something else gets the key that one left free.
 */
export function savedKeybindings(settings: any): Record<string, string> {
  const keys: Record<string, string> = { ...(settings?.keybindings || {}) };
  if (!settings?.keybindings || settings.keyLayout >= KEY_LAYOUT) return keys;
  if (keys.KeyV) keys.KeyQ = keys.KeyV;
  delete keys.KeyV;
  for (const action of ["KeyQ", "KeyV"]) {
    let key = keys[action] || action, taken: string | undefined;
    while ((taken = Object.keys(keys).find(other => other !== action && keys[other] === key))) key = taken;
    if (key !== action) keys[action] = key;
    else delete keys[action];
  }
  return keys;
}
