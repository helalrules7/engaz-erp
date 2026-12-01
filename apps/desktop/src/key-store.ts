import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface KeyCipher {
  available(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

export interface KeyStore {
  available(): boolean;
  hasKey(): boolean;
  load(): Promise<string | null>;
  save(hex: string): Promise<void>;
  clear(): Promise<void>;
}

export const KEY_FILE = 'engaz-db-key.bin';
const HEX_KEY = /^[0-9a-f]{64}$/;

/** Spec 5.12 + A16: the database key sealed by the OS keychain (Electron safeStorage), never in the web profile. */
export function createKeyStore(dir: string, cipher: KeyCipher): KeyStore {
  const file = path.join(dir, KEY_FILE);
  return {
    available: () => cipher.available(),
    hasKey: () => existsSync(file),
    async load() {
      let data: Buffer;
      try {
        data = await readFile(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
      const hex = cipher.decrypt(data);
      if (!HEX_KEY.test(hex)) throw new Error('The stored database key is damaged');
      return hex;
    },
    async save(hex) {
      if (!HEX_KEY.test(hex)) throw new Error('The database key must be 64 lowercase hex characters');
      if (!cipher.available()) throw new Error('The OS keychain is not available on this machine');
      await mkdir(dir, { recursive: true });
      await writeFile(file, cipher.encrypt(hex), { mode: 0o600 });
    },
    async clear() {
      await rm(file, { force: true });
    },
  };
}

interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  getSelectedStorageBackend?(): string;
  encryptString(text: string): Buffer;
  decryptString(data: Buffer): string;
}

/** The Linux backends that are a real keyring. Anything else (basic_text, unknown, none) never counts. */
const LINUX_KEYRINGS: ReadonlySet<string> = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']);

/** Windows DPAPI and the macOS Keychain. On Linux only a listed real keyring counts (allow-list). */
export function safeStorageCipher(safeStorage: SafeStorageLike, platform: NodeJS.Platform): KeyCipher {
  return {
    available: () => safeStorage.isEncryptionAvailable() && (platform !== 'linux' || LINUX_KEYRINGS.has(safeStorage.getSelectedStorageBackend?.() ?? '')),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  };
}

/** Test seam only (ENGAZ_DESKTOP_KEYSTORE=test-file, never in an installed app): plain text, so checks meet no keychain prompt. */
export const testFileCipher: KeyCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text, 'utf8'),
  decrypt: (data) => data.toString('utf8'),
};
