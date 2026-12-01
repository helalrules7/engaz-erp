import { ANDROID_DATABASE_PATH, IOS_LIBRARY_PATH } from '@op-engineering/op-sqlite';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { PinKdfParams, UnwrapResult } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { KeyVault } from './key';
import { databaseFileUris, keyFormatOf, sqlcipherKey } from './key-format';

const KEY_NAME = 'engaz.db.key';
const DB_NAME = 'engaz.db.name';
/** Decision C3: 'raw' for a key made from M1c on; no marker for a key from before, which stays a passphrase. */
const KEY_FORMAT = 'engaz.db.keyformat';
/** Decision C13: readable only while the phone is unlocked, and never copied into a backup or onto another device. */
const SECURE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/**
 * Hermes has no JIT, so the pure-JS argon2id is slow there. Measured on the engaz-test emulator (Android 17, dev build,
 * 2026-11-30): PIN_KDF (t=2, m=19456) took 14.6-15.9 s per derive; t=1 m=4096 1.5-1.8 s; t=1 m=1024 0.39-0.49 s.
 * A 15-second unlock at every cold start is not usable, so native uses t=1 m=1024. This is safe only because the hash
 * sits in local_auth inside the SQLCipher database, whose key is in the OS keychain: reading the hash already means
 * reading the data. The web wrap stays at PIN_KDF, since its blob is in plain localStorage.
 */
const NATIVE_PIN_KDF: PinKdfParams = { t: 1, m: 1_024, p: 1 };

let keyPromise: Promise<string> | undefined;

async function loadOrCreate(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  // The marker before the key: a raw key saved without it would be opened as a passphrase.
  await SecureStore.setItemAsync(KEY_FORMAT, 'raw', SECURE);
  await SecureStore.setItemAsync(KEY_NAME, key, SECURE);
  return key;
}

/** Review R-M10: the old file has no key any more; delete it and its journals (best effort, it is unreadable anyway). */
function deleteDatabaseFiles(name: string): void {
  const dir: string = Platform.OS === 'ios' ? IOS_LIBRARY_PATH : ANDROID_DATABASE_PATH;
  for (const uri of databaseFileUris(dir, name)) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // A leftover without its key is unreadable: nothing to do.
    }
  }
}

/**
 * Native: the key lives in the OS keychain (spec 5.12) and the PIN hash inside the encrypted database. A locked PIN
 * never touches the key (A5): an online password login unlocks the PIN, so there is no escrow copy here.
 */
export const keyVault: KeyVault = {
  pinUnlocksKey: false,
  pinKdf: NATIVE_PIN_KDF,
  loadKey: () => SecureStore.getItemAsync(KEY_NAME),
  createKey() {
    // Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
    keyPromise ??= loadOrCreate().catch((cause: unknown) => {
      keyPromise = undefined;
      throw cause;
    });
    return keyPromise;
  },
  async databaseKey(key) {
    return sqlcipherKey(key, keyFormatOf(await SecureStore.getItemAsync(KEY_FORMAT)));
  },
  async protectWithPin() {
    // Nothing to wrap on native: setPin stores the PIN hash inside the encrypted database.
  },
  async unlockWithPin(): Promise<UnwrapResult> {
    throw new Error('Native unlocks with verifyPin, not with the key vault');
  },
  dropPinCopy() {
    // Native keeps no PIN copy of the key.
  },
  unlockWithEscrow: () => null,
  rewrapEscrow() {
    // Native keeps no escrow copy: the key is in the OS keychain.
  },
  escrowDeviceId: () => null,
  hasProtectedKey: () => false,
  hasEscrowCopy: () => false,
  async destroy() {
    keyPromise = undefined;
    const old = (await SecureStore.getItemAsync(DB_NAME)) ?? 'engaz.db';
    // The new file name first: a kill between the two steps then leaves the old key with a new, empty file. The other
    // order would leave the old file with no key, and the next start would try a new key on it (the error screen).
    await SecureStore.setItemAsync(DB_NAME, `engaz-${Date.now().toString(36)}.db`, SECURE);
    await SecureStore.deleteItemAsync(KEY_NAME);
    await SecureStore.deleteItemAsync(KEY_FORMAT);
    deleteDatabaseFiles(old);
  },
  async dbFilename() {
    return (await SecureStore.getItemAsync(DB_NAME)) ?? 'engaz.db';
  },
};
