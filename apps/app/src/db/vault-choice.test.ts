import { describe, expect, it } from 'vitest';
import { chooseVault } from './vault-choice';

const none = { browser: false, desktopEscrow: false };

describe('desktop or browser vault (spec 5.12, A16, D2)', () => {
  it('uses the keychain when it is real and the profile holds no older browser-wrapped key', () => {
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, none)).toBe('desktop');
    expect(chooseVault(null, none)).toBe('browser');
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: false }, none)).toBe('browser');
  });

  it('never strands a database: a stored keychain key always wins, an older browser key stays until the next wipe', () => {
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: true }, none)).toBe('desktop');
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, { browser: true, desktopEscrow: false })).toBe('browser');
  });

  it("keeps the desktop vault while its escrow copy is there, even with the keychain key gone (D2)", () => {
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, { browser: false, desktopEscrow: true })).toBe('desktop');
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: false }, { browser: true, desktopEscrow: true })).toBe('desktop');
  });
});
