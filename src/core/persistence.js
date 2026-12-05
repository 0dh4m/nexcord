const SNAPSHOT_KEY = "nexcord:data:v1";
const PREFERENCES_KEY = "nexcord:preferences:v1";
const PREFERENCES_VERSION = 1;

function scopedKey(base, scope) {
  return scope ? `${base}:${scope}` : base;
}

function canUseStorage() {
  try {
    return typeof window !== "undefined" && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

export function loadSnapshot(scope = null) {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(scopedKey(SNAPSHOT_KEY, scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !parsed?.data?.servers || !parsed?.data?.users) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function saveSnapshot(data, scope = null) {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(
      scopedKey(SNAPSHOT_KEY, scope),
      JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        data,
      }),
    );
  } catch {
    // Storage may be unavailable in private browsing; the in-memory app still works.
  }
}

export function clearSnapshot(scope = null) {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(scopedKey(SNAPSHOT_KEY, scope));
}

export function loadPreferences(scope = null) {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(scopedKey(PREFERENCES_KEY, scope));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.version !== PREFERENCES_VERSION) return {};
    return parsed.preferences ?? {};
  } catch {
    return {};
  }
}

export function savePreferences(preferences, scope = null) {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(
      scopedKey(PREFERENCES_KEY, scope),
      JSON.stringify({
        version: PREFERENCES_VERSION,
        preferences,
      }),
    );
  } catch {
    // Preference persistence is a progressive enhancement.
  }
}

export function clearPreferences(scope = null) {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(scopedKey(PREFERENCES_KEY, scope));
}
