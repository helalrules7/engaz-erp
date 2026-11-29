import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from '@engaz/sync';
import { derivePinKey, isAcceptablePin, PIN_KDF, PIN_MAX_ATTEMPTS, WeakPinError, type PinKdfParams } from './pin';

/** What the web keeps in localStorage: the database key wrapped by an argon2id key from the PIN, never the key itself. */
export interface WrappedDbKey {
  v: 1;
  kdf: PinKdfParams;
  salt: string;
  iv: string;
  data: string;
  failedAttempts: number;
}

export type UnwrapResult =
  | { ok: true; dbKeyHex: string; next: WrappedDbKey }
  | { ok: false; locked: boolean; attemptsLeft: number; next: WrappedDbKey };

const AAD = new TextEncoder().encode('engaz-db-key-v1');

function assertDbKey(dbKeyHex: string): Uint8Array {
  const key = fromHex(dbKeyHex);
  if (key.length !== 32) throw new Error('The database key must be 32 bytes');
  return key;
}

export async function wrapDbKey(dbKeyHex: string, pin: string, params: PinKdfParams = PIN_KDF): Promise<WrappedDbKey> {
  const dbKey = assertDbKey(dbKeyHex);
  if (!isAcceptablePin(pin)) throw new WeakPinError('The PIN must be 6 digits, not repeated and not sequential');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const kek = await derivePinKey(pin, salt, params);
  const data = gcm(kek, iv, AAD).encrypt(dbKey);
  return { v: 1, kdf: params, salt: toHex(salt), iv: toHex(iv), data: toHex(data), failedAttempts: 0 };
}

/**
 * The caller stores `next` back, so the attempt counter survives a reload. A5: five failures lock this PIN copy for
 * good; the app then drops it and recovers the key from the escrow copy after a password login (C2).
 */
export async function unwrapDbKey(
  wrapped: WrappedDbKey,
  pin: string,
  /** Called with the counter already incremented, BEFORE the slow verify: store it so a killed tab cannot reset the count. */
  persistAttempt?: (pending: WrappedDbKey) => void | Promise<void>,
): Promise<UnwrapResult> {
  if (wrapped.failedAttempts >= PIN_MAX_ATTEMPTS) return { ok: false, locked: true, attemptsLeft: 0, next: wrapped };
  const counted = { ...wrapped, failedAttempts: wrapped.failedAttempts + 1 };
  await persistAttempt?.(counted);
  try {
    const kek = await derivePinKey(pin, fromHex(wrapped.salt), wrapped.kdf);
    const key = gcm(kek, fromHex(wrapped.iv), AAD).decrypt(fromHex(wrapped.data));
    return { ok: true, dbKeyHex: toHex(key), next: { ...wrapped, failedAttempts: 0 } };
  } catch {
    const attemptsLeft = Math.max(0, PIN_MAX_ATTEMPTS - counted.failedAttempts);
    return { ok: false, locked: attemptsLeft === 0, attemptsLeft, next: counted };
  }
}

/** A5 + C2: the second copy of the web database key, behind a per-device key the server hands out only after a password login. */
export interface EscrowWrappedDbKey {
  v: 1;
  /** The device this copy belongs to; the app sends it with the password login so the server returns its escrow key. */
  deviceId: string;
  iv: string;
  data: string;
}

function escrowAad(deviceId: string): Uint8Array {
  return new TextEncoder().encode(`engaz-db-key-escrow-v1:${deviceId}`);
}

export function wrapDbKeyWithEscrow(dbKeyHex: string, escrowKeyHex: string, deviceId: string): EscrowWrappedDbKey {
  const key = fromHex(escrowKeyHex);
  if (key.length !== 32) throw new Error('The escrow key must be 32 bytes');
  const dbKey = assertDbKey(dbKeyHex);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return { v: 1, deviceId, iv: toHex(iv), data: toHex(gcm(key, iv, escrowAad(deviceId)).encrypt(dbKey)) };
}

/** null when this escrow key does not open this copy (another device's key, a changed deviceId, or tampering). */
export function unwrapDbKeyWithEscrow(wrapped: EscrowWrappedDbKey, escrowKeyHex: string): string | null {
  try {
    return toHex(gcm(fromHex(escrowKeyHex), fromHex(wrapped.iv), escrowAad(wrapped.deviceId)).decrypt(fromHex(wrapped.data)));
  } catch {
    return null;
  }
}
