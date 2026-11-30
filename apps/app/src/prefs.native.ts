import * as SecureStore from 'expo-secure-store';
import type { PrefKey } from './prefs';

/** SecureStore is the key-value store native already has; keyVault.destroy never touches these keys. */
const storeKey = (key: PrefKey) => `engaz.pref.${key}`;

export async function readPref(key: PrefKey): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(storeKey(key));
  } catch {
    return null;
  }
}

export async function writePref(key: PrefKey, value: string): Promise<void> {
  await SecureStore.setItemAsync(storeKey(key), value);
}
