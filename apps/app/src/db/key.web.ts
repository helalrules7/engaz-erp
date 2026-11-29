import { toHex } from '@alatif/sync';

const KEY_NAME = 'alatif.db.key';

// M0 only: the web/Electron key sits in localStorage. M1 moves it behind the user's PIN and Electron safeStorage.
export async function getOrCreateDbKey(): Promise<string> {
  const existing = globalThis.localStorage.getItem(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  globalThis.localStorage.setItem(KEY_NAME, key);
  return key;
}
