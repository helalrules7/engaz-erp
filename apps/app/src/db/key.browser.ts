import {
  PIN_KDF,
  unwrapDbKey,
  unwrapDbKeyWithEscrow,
  wrapDbKey,
  wrapDbKeyWithEscrow,
  type EscrowWrappedDbKey,
  type WrappedDbKey,
} from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { KeyVault } from './key';

const WRAPPED = 'engaz.db.key.wrapped';
const ESCROW = 'engaz.db.key.escrow';
const DB_NAME = 'engaz.db.name';
/** M0 kept the raw key here; it is removed on the first destroy. */
const M0_KEY = 'engaz.db.key';

function read<T>(name: string): T | null {
  const raw = globalThis.localStorage.getItem(name);
  return raw ? (JSON.parse(raw) as T) : null;
}

function write(name: string, value: unknown): void {
  globalThis.localStorage.setItem(name, JSON.stringify(value));
}

/** Review M15: a new file name alone leaves the old database in the browser. Delete it (IndexedDB or OPFS, best effort). */
export async function deleteWebDatabase(name: string): Promise<void> {
  await new Promise<void>((resolve) => {
    try {
      const request = globalThis.indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
  try {
    const root = await globalThis.navigator.storage.getDirectory();
    await root.removeEntry(name);
  } catch {
    // Not stored in OPFS, or OPFS is not available here.
  }
}

/**
 * The browser (A5, A16, C2), and a desktop profile from before M1c until its next wipe: the key is never stored raw.
 * One copy is wrapped by a PIN-derived key, the other by the device escrow key that only a password login returns, so
 * 5 wrong PINs never lose the database. The PIN parameters stay at PIN_KDF: the wrapped copy sits in localStorage,
 * readable by anyone with the profile.
 */
export const browserVault: KeyVault = {
  pinUnlocksKey: true,
  pinKdf: PIN_KDF,
  loadKey: async () => null,
  createKey: async () => toHex(globalThis.crypto.getRandomValues(new Uint8Array(32))),
  // wa-sqlite (multiple ciphers) on the web and in Electron keeps the M1a form: the key text as given.
  databaseKey: async (key) => key,
  async protectWithPin(key, pin, escrow) {
    if (!escrow) throw new Error('The web key needs the escrow key from a password login');
    // The escrow copy first, so a PIN copy never exists without it: a tab closed in between leaves only the escrow
    // copy, and boot then asks for the password login that reopens the same database (C2).
    write(ESCROW, wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId));
    write(WRAPPED, await wrapDbKey(key, pin, PIN_KDF));
  },
  async unlockWithPin(pin) {
    const wrapped = read<WrappedDbKey>(WRAPPED);
    if (!wrapped) throw new Error('No protected key in this browser');
    // The counted attempt is stored before the slow derive (Task 16): a tab closed mid-check keeps the count.
    const result = await unwrapDbKey(wrapped, pin, (pending) => write(WRAPPED, pending));
    write(WRAPPED, result.next);
    return result;
  },
  dropPinCopy() {
    globalThis.localStorage.removeItem(WRAPPED);
  },
  unlockWithEscrow(escrowKeyHex) {
    const copy = read<EscrowWrappedDbKey>(ESCROW);
    return copy ? unwrapDbKeyWithEscrow(copy, escrowKeyHex) : null;
  },
  rewrapEscrow(key, escrow) {
    write(ESCROW, wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId));
  },
  // D2: nothing to seal again here; after an escrow login the PIN setup writes the PIN copy.
  resealKey: async () => undefined,
  escrowDeviceId: () => read<EscrowWrappedDbKey>(ESCROW)?.deviceId ?? null,
  // Presence only, never parsed: a corrupt entry must not make boot or destroy throw.
  hasProtectedKey: () => globalThis.localStorage.getItem(WRAPPED) !== null,
  hasEscrowCopy: () => globalThis.localStorage.getItem(ESCROW) !== null,
  async destroy() {
    const old = globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db';
    globalThis.localStorage.removeItem(WRAPPED);
    globalThis.localStorage.removeItem(ESCROW);
    globalThis.localStorage.removeItem(M0_KEY);
    globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
    await deleteWebDatabase(old);
  },
  dbFilename: async () => globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db',
};
