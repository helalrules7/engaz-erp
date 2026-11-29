import { toHex } from '@alatif/sync';

const KEY_NAME = 'alatif.db.key';

let keyPromise: Promise<string> | undefined;

async function loadOrCreate(): Promise<string> {
  const existing = globalThis.localStorage.getItem(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  globalThis.localStorage.setItem(KEY_NAME, key);
  return key;
}

/**
 * Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
 * M0 only: the web/Electron key sits in localStorage. M1 moves it behind the user's PIN and Electron safeStorage.
 */
export function getOrCreateDbKey(): Promise<string> {
  keyPromise ??= loadOrCreate().catch((cause: unknown) => {
    keyPromise = undefined;
    throw cause;
  });
  return keyPromise;
}
