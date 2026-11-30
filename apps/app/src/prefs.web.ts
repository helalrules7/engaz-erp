import type { PrefKey } from './prefs';

const storeKey = (key: PrefKey) => `engaz.pref.${key}`;

/** localStorage can throw (private mode, storage off): a missing preference just means the default. */
export async function readPref(key: PrefKey): Promise<string | null> {
  try {
    return globalThis.localStorage.getItem(storeKey(key));
  } catch {
    return null;
  }
}

export async function writePref(key: PrefKey, value: string): Promise<void> {
  try {
    globalThis.localStorage.setItem(storeKey(key), value);
  } catch {
    // The choice still applies for this session.
  }
}
