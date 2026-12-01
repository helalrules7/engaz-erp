import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopBridge } from './desktop-bridge';
import { createDesktopVault, DESKTOP_ESCROW } from './key.desktop';

const DEVICE = '0193a0c4-0000-7000-8000-0000000000d1';
const ESCROW = '44'.repeat(32);
const OTHER = '55'.repeat(32);
const KEY = 'ab'.repeat(32);

/** localStorage of one profile, and the browser databases the vault deleted. */
let storage: Map<string, string>;
let deleted: string[];

beforeEach(() => {
  storage = new Map();
  deleted = [];
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => void storage.set(name, value),
    removeItem: (name: string) => void storage.delete(name),
  });
  vi.stubGlobal('indexedDB', {
    deleteDatabase(name: string) {
      deleted.push(name);
      const request: { onsuccess?: () => void } = {};
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The preload bridge with a keychain copy (or none); broken: the copy is there but cannot be read (D2). */
function fakeBridge(stored: string | null, broken = false): DesktopBridge & { saved: string[] } {
  let key = stored;
  let unreadable = broken;
  const saved: string[] = [];
  return {
    version: 1,
    keyStoreAvailable: true,
    hasStoredKey: stored !== null,
    saved,
    loadKey: async () => {
      if (unreadable) throw new Error('safeStorage cannot decrypt this file');
      return key;
    },
    saveKey: async (hex) => {
      saved.push(hex);
      key = hex;
      unreadable = false;
    },
    clearKey: async () => {
      key = null;
    },
    saveBackup: async (name) => `/docs/ENGAZ/backups/${name}`,
  };
}

describe('the desktop vault keeps an escrow copy (D2, review I5)', () => {
  it('keeps one escrow copy that opens only with this device escrow key, and never a PIN copy (A16)', async () => {
    const vault = createDesktopVault(fakeBridge(null));
    const key = await vault.createKey();
    expect(vault.hasEscrowCopy()).toBe(false);
    vault.rewrapEscrow(key, { keyHex: ESCROW, deviceId: DEVICE });
    expect([vault.hasEscrowCopy(), vault.escrowDeviceId(), vault.unlockWithEscrow(ESCROW), vault.unlockWithEscrow(OTHER)]).toEqual([true, DEVICE, key, null]);
    expect([vault.pinUnlocksKey, vault.hasProtectedKey()]).toEqual([false, false]);
    // The profile holds the file name and the escrow copy, nothing else: no PIN-wrapped copy, no raw key.
    expect([...storage.keys()].sort()).toEqual(['engaz.db.name', DESKTOP_ESCROW]);
    expect(storage.get(DESKTOP_ESCROW)).not.toContain(key);
  });

  it('seals the same key into the keychain again after the escrow copy reopened the database', async () => {
    const bridge = fakeBridge(KEY, true);
    const vault = createDesktopVault(bridge);
    await expect(vault.loadKey()).rejects.toThrow('cannot decrypt');
    await vault.resealKey(KEY);
    expect(bridge.saved).toEqual([KEY]);
    expect(await vault.loadKey()).toBe(KEY);
  });

  it('deletes, before its first key, only a database that no copy of any key can open (review m10)', async () => {
    storage.set('engaz.db.name', 'engaz-orphan.db');
    const vault = createDesktopVault(fakeBridge(null));
    await vault.createKey();
    expect(deleted).toEqual(['engaz-orphan.db']);
    expect(await vault.dbFilename()).not.toBe('engaz-orphan.db');
    // A copy left anywhere (here the browser vault's escrow copy of a desktop profile from before M1c): nothing goes.
    storage.clear();
    deleted = [];
    storage.set('engaz.db.name', 'engaz-kept.db');
    storage.set('engaz.db.key.escrow', JSON.stringify({ v: 1, deviceId: DEVICE, iv: '00', data: '00' }));
    await createDesktopVault(fakeBridge(null)).createKey();
    expect([deleted, storage.get('engaz.db.name')]).toEqual([[], 'engaz-kept.db']);
  });
});
