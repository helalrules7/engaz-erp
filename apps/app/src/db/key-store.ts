import { keyFormatOf, sqlcipherKey } from './key-format';

/** The async string store the key lives in (the OS keychain on native); injected so the orders are testable. */
export interface SecretStore {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
}

export interface KeyStoreDeps {
  store: SecretStore;
  /** Deletes the database file and its journals; may throw (it is best effort). */
  deleteFiles(name: string): void | Promise<void>;
  randomKeyHex(): string;
  now(): number;
}

export const KEY_NAME = 'engaz.db.key';
export const DB_NAME = 'engaz.db.name';
/** Decision C3: 'raw' for a key made from M1c on; no marker for a key from before, which stays a passphrase. */
export const KEY_FORMAT = 'engaz.db.keyformat';
const DEFAULT_DB = 'engaz.db';

export function createKeyStore({ store, deleteFiles, randomKeyHex, now }: KeyStoreDeps) {
  /** One lookup for the name, so the name deleted by destroy() and the name opened can never drift. */
  const dbName = async (): Promise<string> => (await store.get(DB_NAME)) ?? DEFAULT_DB;

  return {
    dbFilename: dbName,
    loadKey: () => store.get(KEY_NAME),
    async loadOrCreate(): Promise<string> {
      const existing = await store.get(KEY_NAME);
      if (existing) return existing;
      const key = randomKeyHex();
      // The marker before the key: a raw key saved without it would be opened as a passphrase.
      await store.set(KEY_FORMAT, 'raw');
      await store.set(KEY_NAME, key);
      return key;
    },
    /** A marker read that throws rejects here: never a guess at the form of an existing database. */
    async databaseKey(key: string): Promise<string> {
      return sqlcipherKey(key, keyFormatOf(await store.get(KEY_FORMAT)));
    },
    /** Resolves once the key and marker are gone; a failed file deletion is logged and never blocks. */
    async destroy(): Promise<void> {
      const old = await dbName();
      // The new file name first: a kill between the two steps then leaves the old key with a new, empty file. The other
      // order would leave the old file with no key, and the next start would try a new key on it (the error screen).
      await store.set(DB_NAME, `engaz-${now().toString(36)}.db`);
      await store.delete(KEY_NAME);
      await store.delete(KEY_FORMAT);
      // Review R-M10: the old file has no key any more; delete it and its journals (best effort, it is unreadable anyway).
      try {
        await deleteFiles(old);
      } catch (cause: unknown) {
        console.warn('ENGAZ: an old database file was not deleted', cause);
      }
    },
  };
}
