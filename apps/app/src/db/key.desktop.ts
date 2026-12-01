import { PIN_KDF, unwrapDbKeyWithEscrow, wrapDbKeyWithEscrow, type EscrowWrappedDbKey } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { DesktopBridge } from './desktop-bridge';
import type { KeyVault } from './key';
import { browserVault, deleteWebDatabase } from './key.browser';

const DB_NAME = 'engaz.db.name';
/** D2: the desktop's escrow copy, under its own name, so chooseVault never takes it for a browser-vault copy. */
export const DESKTOP_ESCROW = 'engaz.desktop.key.escrow';

function readEscrow(): EscrowWrappedDbKey | null {
  const raw = globalThis.localStorage.getItem(DESKTOP_ESCROW);
  return raw ? (JSON.parse(raw) as EscrowWrappedDbKey) : null;
}

export function hasDesktopEscrowCopy(): boolean {
  return readEscrow() !== null;
}

/**
 * Review m10, before the first key: with no keychain key, no escrow copy and no browser copy, nobody can ever open the
 * database file this profile names (a key made in a first-login window and never protected), so no local work can be
 * lost: the new key gets a new file and the old one goes, as the browser vault's boot does. Any copy left: nothing goes.
 */
async function forgetUnopenableDatabase(): Promise<void> {
  if (hasDesktopEscrowCopy() || browserVault.hasProtectedKey() || browserVault.hasEscrowCopy()) return;
  const old = globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db';
  globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
  await deleteWebDatabase(old);
}

/**
 * The desktop app with the OS keychain (spec 5.12, A16): the key sits in safeStorage behind the preload bridge, and the
 * PIN hash inside the encrypted database, as on the phone (pinUnlocksKey false). The profile holds no PIN-wrapped copy
 * of the key, so nobody can guess the PIN from a copied profile (A16).
 * D2 (review I5): a second copy, wrapped with this device's escrow key (written at each password login that needs it,
 * as on the web), stays in the profile. When the keychain copy cannot be read (Windows after an administrator reset the
 * account password, a profile moved to another computer), the online password login reopens the same database with
 * it, and resealKey puts the key back into the keychain. The escrow key comes only from that login, never from a PIN.
 * The PIN parameters stay at PIN_KDF: V8 derives them in about 100 ms.
 */
export function createDesktopVault(bridge: DesktopBridge): KeyVault {
  let keyPromise: Promise<string> | undefined;
  const loadOrCreate = async (): Promise<string> => {
    const existing = await bridge.loadKey();
    if (existing) return existing;
    await forgetUnopenableDatabase();
    const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
    await bridge.saveKey(key);
    return key;
  };
  return {
    pinUnlocksKey: false,
    pinKdf: PIN_KDF,
    loadKey: () => bridge.loadKey(),
    createKey() {
      // Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
      keyPromise ??= loadOrCreate().catch((cause: unknown) => {
        keyPromise = undefined;
        throw cause;
      });
      return keyPromise;
    },
    // wa-sqlite (multiple ciphers) keeps the M1a form: the key text as given.
    databaseKey: async (key) => key,
    async protectWithPin() {
      // Nothing to wrap: setPin stores the PIN hash inside the encrypted database.
    },
    async unlockWithPin() {
      throw new Error('The desktop unlocks with verifyPin, not with the key vault');
    },
    dropPinCopy() {
      // No PIN copy of the key on the desktop.
    },
    unlockWithEscrow(escrowKeyHex) {
      const copy = readEscrow();
      return copy ? unwrapDbKeyWithEscrow(copy, escrowKeyHex) : null;
    },
    rewrapEscrow(key, escrow) {
      globalThis.localStorage.setItem(DESKTOP_ESCROW, JSON.stringify(wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId)));
    },
    async resealKey(key) {
      await bridge.saveKey(key);
    },
    escrowDeviceId: () => readEscrow()?.deviceId ?? null,
    hasProtectedKey: () => false,
    hasEscrowCopy: hasDesktopEscrowCopy,
    async destroy() {
      keyPromise = undefined;
      const old = globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db';
      // The new file name first, as on the phone: a crash in between leaves the old key with a new, empty file.
      globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
      globalThis.localStorage.removeItem(DESKTOP_ESCROW);
      await bridge.clearKey();
      await deleteWebDatabase(old);
    },
    dbFilename: async () => globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db',
  };
}
