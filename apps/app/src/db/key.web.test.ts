import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Review m10, Minor 5: key.web chooses the vault again after a wipe, so a desktop profile from before M1c moves to the
// keychain with no window reload.
let storage: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => void storage.set(name, value),
    removeItem: (name: string) => void storage.delete(name),
  });
  vi.stubGlobal('indexedDB', {
    deleteDatabase() {
      const request: { onsuccess?: () => void } = {};
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  });
  vi.stubGlobal('engazDesktop', {
    version: 1,
    keyStoreAvailable: true,
    hasStoredKey: false,
    loadKey: async () => null,
    saveKey: async () => undefined,
    clearKey: async () => undefined,
    saveBackup: async (name: string) => name,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('key.web chooses the vault again after a wipe', () => {
  it('keeps the browser vault for an older browser-wrapped key, then the keychain after destroy()', async () => {
    storage.set('engaz.db.key.escrow', JSON.stringify({ v: 1, deviceId: 'd1', iv: '00', data: '00' }));
    const { keyVault } = await import('./key.web');
    expect(keyVault.pinUnlocksKey).toBe(true);
    await keyVault.destroy();
    expect(keyVault.pinUnlocksKey).toBe(false);
  });
});
