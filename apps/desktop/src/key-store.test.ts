import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createKeyStore, KEY_FILE, safeStorageCipher, testFileCipher, type KeyCipher } from './key-store';

const HEX = 'ab'.repeat(32);
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-keys-'));
  dirs.push(dir);
  return dir;
}

/** Reverses the text: enough to prove the store writes only what the cipher gives it. */
const reversing: KeyCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join(''), 'utf8'),
  decrypt: (data) => [...data.toString('utf8')].reverse().join(''),
};

describe('desktop key store (spec 5.12, A16)', () => {
  it('saves the key only through the cipher, reads it back and forgets it', async () => {
    const dir = tempDir();
    const store = createKeyStore(dir, reversing);
    expect([store.hasKey(), await store.load()]).toEqual([false, null]);
    await store.save(HEX);
    expect(readFileSync(path.join(dir, KEY_FILE), 'utf8')).not.toContain(HEX);
    expect([store.hasKey(), await store.load()]).toEqual([true, HEX]);
    await store.clear();
    expect([store.hasKey(), await store.load()]).toEqual([false, null]);
  });

  it('refuses a key that is not 64 lowercase hex, and a damaged file', async () => {
    const dir = tempDir();
    const store = createKeyStore(dir, testFileCipher);
    await expect(store.save('AB'.repeat(32))).rejects.toThrow('64 lowercase hex');
    writeFileSync(path.join(dir, KEY_FILE), 'not a key');
    await expect(store.load()).rejects.toThrow('damaged');
  });

  it('refuses to save when the keychain is not there', async () => {
    const store = createKeyStore(tempDir(), { ...reversing, available: () => false });
    await expect(store.save(HEX)).rejects.toThrow('keychain');
  });

  it('returns null only when the file is missing: any other read error rejects (never a new key over a locked file)', async () => {
    const dir = tempDir();
    mkdirSync(path.join(dir, KEY_FILE));
    await expect(createKeyStore(dir, testFileCipher).load()).rejects.toThrow();
  });

  it("counts only a listed Linux keyring (allow-list), never the plain-text fallback or an unknown backend", () => {
    const fake = (backend: string | undefined) => ({
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: backend === undefined ? undefined : () => backend,
      encryptString: (text: string) => Buffer.from(text),
      decryptString: (data: Buffer) => data.toString(),
    });
    for (const backend of ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']) expect(safeStorageCipher(fake(backend), 'linux').available()).toBe(true);
    for (const backend of ['basic_text', 'not_used', 'something_new', undefined]) expect(safeStorageCipher(fake(backend), 'linux').available()).toBe(false);
  });

  it("never counts Linux's plain-text fallback as a keychain", () => {
    const fake = (backend: string) => ({
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => backend,
      encryptString: (text: string) => Buffer.from(text),
      decryptString: (data: Buffer) => data.toString(),
    });
    expect(safeStorageCipher(fake('basic_text'), 'linux').available()).toBe(false);
    expect(safeStorageCipher(fake('gnome_libsecret'), 'linux').available()).toBe(true);
    expect(safeStorageCipher(fake('basic_text'), 'win32').available()).toBe(true);
  });
});
