import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Review I1 (Task 13): a desktop profile opened while window.engazDesktop is missing (preload not shipped, preload threw,
// bridge version skew). Mirrors AppProvider.boot: boot used to take the browser vault, find no copy it could see, and
// delete the database file that the desktop escrow copy could still open.
let storage: Map<string, string>;
let deleted: string[];

beforeEach(() => {
  vi.resetModules();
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
  storage.set('engaz.db.name', 'engaz-work.db');
  storage.set('engaz.desktop.key.escrow', JSON.stringify({ v: 1, deviceId: 'd1', iv: '00', data: '00' }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a desktop profile with no bridge never reaches the browser vault', () => {
  it('stops boot and the guarded wipe with a catalog error, and deletes nothing', async () => {
    const { keyVault } = await import('./key.web');
    const { DesktopBridgeMissingError } = await import('./desktop-errors');
    expect(() => keyVault.pinUnlocksKey).toThrow(DesktopBridgeMissingError);
    await expect(keyVault.destroy()).rejects.toThrow(DesktopBridgeMissingError);
    expect(deleted).toEqual([]);
    expect(storage.get('engaz.db.name')).toBe('engaz-work.db');
    expect(storage.has('engaz.desktop.key.escrow')).toBe(true);
  });

  it('shows the catalog text, never raw English', async () => {
    const { DesktopBridgeMissingError } = await import('./desktop-errors');
    const { errorText } = await import('../state/messages');
    const { t } = await import('../i18n/runtime');
    expect(errorText(new DesktopBridgeMissingError())).toBe(t('state.desktopBridgeMissing'));
  });
});
