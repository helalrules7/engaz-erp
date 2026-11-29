import { argon2idAsync } from '@noble/hashes/argon2.js';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { newId } from '@engaz/domain';
import { fromHex, toHex } from '@engaz/sync';

export const PIN_LENGTH = 6;
export const PIN_MAX_ATTEMPTS = 5;

export interface PinKdfParams {
  t: number;
  m: number;
  p: number;
}

/** OWASP minimum for argon2id: 19 MiB, 2 passes, 1 lane. Pure JS, so it runs the same on Hermes, the web and Node. */
export const PIN_KDF: PinKdfParams = { t: 2, m: 19_456, p: 1 };

export class WeakPinError extends Error {
  override name = 'WeakPinError';
}

/** A4: six digits, not one repeated digit, not a straight run up or down. */
export function isAcceptablePin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return false;
  if (/^(\d)\1{5}$/.test(pin)) return false;
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]!);
  return !(steps.every((step) => step === 1) || steps.every((step) => step === -1));
}

export async function derivePinKey(pin: string, salt: Uint8Array, params: PinKdfParams = PIN_KDF): Promise<Uint8Array> {
  return argon2idAsync(new TextEncoder().encode(pin), salt, { t: params.t, m: params.m, p: params.p, dkLen: 32 });
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function setPin(db: AbstractPowerSyncDatabase, pin: string, params: PinKdfParams = PIN_KDF): Promise<void> {
  if (!isAcceptablePin(pin)) throw new WeakPinError('The PIN must be 6 digits, not repeated and not sequential');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinKey(pin, salt, params);
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM local_auth');
    await tx.execute('INSERT INTO local_auth (id, pin_hash, pin_salt, kdf, failed_attempts, locked) VALUES (?, ?, ?, ?, 0, 0)', [
      newId(),
      toHex(hash),
      toHex(salt),
      JSON.stringify(params),
    ]);
  });
}

export type PinCheck = { ok: true } | { ok: false; locked: false; attemptsLeft: number } | { ok: false; locked: true };

interface LocalAuthRow {
  id: string;
  pin_hash: string;
  pin_salt: string;
  kdf: string;
  failed_attempts: number;
  locked: number;
}

/**
 * The attempt is counted and persisted BEFORE the slow argon2id verify, so killing the app mid-verify cannot reset the
 * count. A correct PIN then clears the counter. The pre-count runs in one write transaction, so parallel guesses cannot
 * share a count either.
 */
export async function verifyPin(db: AbstractPowerSyncDatabase, pin: string): Promise<PinCheck> {
  const counted = await db.writeTransaction(async (tx) => {
    const row = await tx.getOptional<LocalAuthRow>('SELECT id, pin_hash, pin_salt, kdf, failed_attempts, locked FROM local_auth LIMIT 1');
    if (!row) throw new Error('No PIN is set on this device');
    if (row.locked) return { row, locked: true as const, failed: row.failed_attempts };
    const failed = row.failed_attempts + 1;
    const locked = failed >= PIN_MAX_ATTEMPTS;
    await tx.execute('UPDATE local_auth SET failed_attempts = ?, locked = ? WHERE id = ?', [failed, locked ? 1 : 0, row.id]);
    return { row, locked, failed };
  });
  if (counted.row.locked) return { ok: false, locked: true };
  const { row } = counted;
  const candidate = await derivePinKey(pin, fromHex(row.pin_salt), JSON.parse(row.kdf) as PinKdfParams);
  if (equalBytes(candidate, fromHex(row.pin_hash))) {
    await db.execute('UPDATE local_auth SET failed_attempts = 0, locked = 0 WHERE id = ?', [row.id]);
    return { ok: true };
  }
  return counted.locked ? { ok: false, locked: true } : { ok: false, locked: false, attemptsLeft: PIN_MAX_ATTEMPTS - counted.failed };
}

export async function hasPin(db: AbstractPowerSyncDatabase): Promise<boolean> {
  return (await db.getOptional<{ id: string }>('SELECT id FROM local_auth LIMIT 1')) !== null;
}

/** A5 on native: an online password login proves the user again, so the locked PIN works again. */
export async function unlockPinAfterPasswordLogin(db: AbstractPowerSyncDatabase): Promise<void> {
  await db.execute('UPDATE local_auth SET failed_attempts = 0, locked = 0');
}
