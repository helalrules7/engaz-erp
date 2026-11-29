import * as SecureStore from 'expo-secure-store';
import { toHex } from '@alatif/sync';

const KEY_NAME = 'alatif.db.key';

export async function getOrCreateDbKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}
