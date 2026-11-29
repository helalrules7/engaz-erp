import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from '@engaz/sync';
import { derivePinKey, isAcceptablePin, normalizePinInput, PIN_KDF, PIN_MAX_ATTEMPTS, WEAK_PIN_MESSAGE, WeakPinError, type PinKdfParams } from './pin';

/**
 * What the web keeps in localStorage: the database key wrapped by an argon2id key from the PIN, never the key itself.
 *
 * Threat model, stated honestly. A 6-digit PIN has only 10^6 values. argon2id at t=2, m=19456, p=1 measured about
 * 11-15 ms per guess natively, so the whole space is roughly 3.3 core-hours, minutes on a laptop with several cores.
 * This wrap protects against casual viewing or copying of storage and against a non-technical thief. It does NOT
 * protect against anyone who copies the blob and runs a script (forensics, malware, XSS, a browser extension): they
 * brute-force it offline. The attempt counter only throttles the UI; an attacker with the blob ignores it. The real
 * fix is a hardware-bound secret (WebAuthn PRF), planned for a later milestone. The parameters stay as they are.
 */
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

export async function wrapDbKey(dbKeyHex: string, input: string, params: PinKdfParams = PIN_KDF): Promise<WrappedDbKey> {
  const pin = normalizePinInput(input);
  const dbKey = assertDbKey(dbKeyHex);
  if (!isAcceptablePin(pin)) throw new WeakPinError(WEAK_PIN_MESSAGE);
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
  input: string,
  /** Required (a forgotten security callback fails open). Called with the counter already incremented, BEFORE the slow verify: store it so a killed tab cannot reset the count. */
  persistAttempt: (pending: WrappedDbKey) => void | Promise<void>,
): Promise<UnwrapResult> {
  const pin = normalizePinInput(input);
  const failed = wrapped.failedAttempts;
  // A blob we cannot trust (wrong version, junk counter) is locked: the app drops it and uses the escrow copy.
  if (wrapped.v !== 1 || !Number.isInteger(failed) || failed < 0 || failed >= PIN_MAX_ATTEMPTS) {
    return { ok: false, locked: true, attemptsLeft: 0, next: wrapped };
  }
  const counted = { ...wrapped, failedAttempts: failed + 1 };
  await persistAttempt(counted);
  // Derive and parse errors propagate (the attempt is already persisted, so this fails closed); only a failed GCM
  // authentication means a wrong PIN.
  const kek = await derivePinKey(pin, fromHex(wrapped.salt), wrapped.kdf);
  const iv = fromHex(wrapped.iv);
  const data = fromHex(wrapped.data);
  let key: Uint8Array;
  try {
    key = gcm(kek, iv, AAD).decrypt(data);
  } catch {
    const attemptsLeft = Math.max(0, PIN_MAX_ATTEMPTS - counted.failedAttempts);
    return { ok: false, locked: attemptsLeft === 0, attemptsLeft, next: counted };
  }
  return { ok: true, dbKeyHex: toHex(key), next: { ...wrapped, failedAttempts: 0 } };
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
  if (wrapped.v !== 1) return null;
  try {
    return toHex(gcm(fromHex(escrowKeyHex), fromHex(wrapped.iv), escrowAad(wrapped.deviceId)).decrypt(fromHex(wrapped.data)));
  } catch {
    return null;
  }
}
