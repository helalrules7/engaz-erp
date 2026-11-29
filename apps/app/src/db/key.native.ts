import * as SecureStore from 'expo-secure-store';
import { toHex } from '@alatif/sync';

const KEY_NAME = 'alatif.db.key';

let keyPromise: Promise<string> | undefined;

async function loadOrCreate(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

/** Memoized: concurrent first-launch calls share one key and never overwrite a stored one. */
export function getOrCreateDbKey(): Promise<string> {
  keyPromise ??= loadOrCreate().catch((cause: unknown) => {
    keyPromise = undefined;
    throw cause;
  });
  return keyPromise;
}
