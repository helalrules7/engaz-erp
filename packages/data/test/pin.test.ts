import type { PowerSyncDatabase } from '@powersync/node';
import { afterEach, describe, expect, it } from 'vitest';
import { unwrapDbKey, unwrapDbKeyWithEscrow, wrapDbKey, wrapDbKeyWithEscrow } from '../src/key-wrap';
import { hasPin, isAcceptablePin, normalizePinInput, PIN_KDF, setPin, unlockPinAfterPasswordLogin, verifyPin, WeakPinError } from '../src/pin';
import { openTestDb } from './helpers';

/** Production params cost ~19 MiB per guess; tests use the smallest valid ones. */
const TEST_KDF = { t: 1, m: 64, p: 1 };
const DB_KEY = 'ab'.repeat(32);
const noop = (): void => undefined;

let db: PowerSyncDatabase | undefined;

afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe('PIN (A4, A5)', () => {
  it('accepts six digits and rejects weak PINs', () => {
    expect(isAcceptablePin('482917')).toBe(true);
    for (const weak of ['000000', '111111', '123456', '654321', '012345', '987654', '543210', '12345', '1234567', 'abcdef']) expect(isAcceptablePin(weak), weak).toBe(false);
  });

  it('treats Arabic-Indic and Persian digits as the same PIN', async () => {
    expect(normalizePinInput('٤٨٢٩١٧')).toBe('482917');
    expect(normalizePinInput('۴۸۲۹۱۷')).toBe('482917');
    expect(normalizePinInput('a٠۹-')).toBe('a09-');
    expect(isAcceptablePin('٤٨٢٩١٧')).toBe(true);
    expect(isAcceptablePin('١١١١١١')).toBe(false);
    expect(isAcceptablePin('۱۲۳۴۵۶')).toBe(false);
    db = await openTestDb();
    await setPin(db, '٤٨٢٩١٧', TEST_KDF);
    expect(await verifyPin(db, '482917')).toEqual({ ok: true });
    const wrapped = await wrapDbKey(DB_KEY, '٤٨٢٩١٧', TEST_KDF);
    expect(await unwrapDbKey(wrapped, '482917', noop)).toMatchObject({ ok: true, dbKeyHex: DB_KEY });
    expect(await unwrapDbKey(wrapped, '۴۸۲۹۱۷', noop)).toMatchObject({ ok: true, dbKeyHex: DB_KEY });
    await expect(wrapDbKey(DB_KEY, '١١١١١١', TEST_KDF)).rejects.toBeInstanceOf(WeakPinError);
  });

  it('parallel wrong PINs each get their own count and the row ends locked', async () => {
    db = await openTestDb();
    await setPin(db, '482917', TEST_KDF);
    for (let i = 0; i < 3; i += 1) await verifyPin(db, '000001');
    const results = await Promise.all([verifyPin(db, '000001'), verifyPin(db, '000001'), verifyPin(db, '000001')]);
    expect(results).toEqual([{ ok: false, locked: false, attemptsLeft: 1 }, { ok: false, locked: true }, { ok: false, locked: true }]);
    expect(await db.get('SELECT failed_attempts, locked FROM local_auth')).toEqual({ failed_attempts: 5, locked: 1 });
  });

  it('verifies the right PIN and counts wrong ones', async () => {
    db = await openTestDb();
    expect(await hasPin(db)).toBe(false);
    await expect(setPin(db, '123456', TEST_KDF)).rejects.toBeInstanceOf(WeakPinError);
    await setPin(db, '482917', TEST_KDF);
    expect(await hasPin(db)).toBe(true);
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: false, attemptsLeft: 4 });
    expect(await verifyPin(db, '482917')).toEqual({ ok: true });
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: false, attemptsLeft: 4 });
  });

  it('counts the attempt before the verify result is used (a killed app cannot reset it)', async () => {
    db = await openTestDb();
    await setPin(db, '482917', { t: 3, m: 8192, p: 1 });
    const pending = verifyPin(db, '482917');
    let mid = 0;
    for (let i = 0; i < 200 && mid === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      mid = (await db.get<{ failed_attempts: number }>('SELECT failed_attempts FROM local_auth')).failed_attempts;
    }
    expect(mid).toBe(1);
    expect(await pending).toEqual({ ok: true });
    expect((await db.get<{ failed_attempts: number }>('SELECT failed_attempts FROM local_auth')).failed_attempts).toBe(0);
  });

  it('locks after five wrong PINs until an online password login', async () => {
    db = await openTestDb();
    await setPin(db, '482917', TEST_KDF);
    for (let i = 0; i < 4; i += 1) await verifyPin(db, '000001');
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: true });
    expect(await verifyPin(db, '482917')).toEqual({ ok: false, locked: true });
    await unlockPinAfterPasswordLogin(db);
    expect(await verifyPin(db, '482917')).toEqual({ ok: true });
  });

  it('stores only a salted hash, never the PIN', async () => {
    db = await openTestDb();
    await setPin(db, '482917', TEST_KDF);
    const row = await db.get<{ pin_hash: string; pin_salt: string }>('SELECT pin_hash, pin_salt FROM local_auth');
    expect(row.pin_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.pin_salt).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(row)).not.toContain('482917');
  });

  it('uses the OWASP minimum argon2id parameters in production', () => {
    expect(PIN_KDF).toEqual({ t: 2, m: 19_456, p: 1 });
  });
});

describe('web database key behind the PIN (A16)', () => {
  it('round-trips the key with the right PIN', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    expect(await unwrapDbKey(wrapped, '482917', noop)).toEqual({ ok: true, dbKeyHex: DB_KEY, next: { ...wrapped, failedAttempts: 0 } });
  });

  it('counts wrong PINs and locks after five', async () => {
    let wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    for (let i = 1; i <= 4; i += 1) {
      const result = await unwrapDbKey(wrapped, '000001', noop);
      expect(result).toMatchObject({ ok: false, locked: false, attemptsLeft: 5 - i });
      wrapped = result.next;
    }
    const last = await unwrapDbKey(wrapped, '000001', noop);
    expect(last).toMatchObject({ ok: false, locked: true, attemptsLeft: 0 });
    expect(await unwrapDbKey(last.next, '482917', noop)).toMatchObject({ ok: false, locked: true });
  });

  it('fails on a tampered blob', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    const flipped = { ...wrapped, data: (wrapped.data[0] === '0' ? '1' : '0') + wrapped.data.slice(1) };
    expect(await unwrapDbKey(flipped, '482917', noop)).toMatchObject({ ok: false });
  });

  it('hands persistAttempt the incremented count before the derive finishes', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', { t: 3, m: 8192, p: 1 });
    const seen: number[] = [];
    let settled = false;
    const pending = unwrapDbKey(wrapped, '000001', (p) => void seen.push(p.failedAttempts)).finally(() => {
      settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toEqual([1]);
    expect(settled).toBe(false);
    expect(await pending).toMatchObject({ ok: false, attemptsLeft: 4 });
  });

  it('rejects derive and parse errors instead of calling them a wrong PIN', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    await expect(unwrapDbKey({ ...wrapped, salt: 'nothex' }, '482917', noop)).rejects.toThrow();
    await expect(unwrapDbKey({ ...wrapped, kdf: { t: 0, m: 0, p: 0 } }, '482917', noop)).rejects.toThrow();
  });

  it('treats a malformed blob as locked, never NaN', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    for (const bad of [{ v: 2 }, { failedAttempts: Number.NaN }, { failedAttempts: -1 }, { failedAttempts: 1.5 }, { failedAttempts: '2' }, { failedAttempts: undefined }]) {
      const calls: number[] = [];
      const result = await unwrapDbKey({ ...wrapped, ...bad } as never, '482917', (p) => void calls.push(p.failedAttempts));
      expect(result, JSON.stringify(bad)).toMatchObject({ ok: false, locked: true, attemptsLeft: 0 });
      expect(calls).toEqual([]);
    }
  });

  it('returns null for an escrow blob with another version or a flipped ciphertext bit', () => {
    const escrow = 'cd'.repeat(32);
    const copy = wrapDbKeyWithEscrow(DB_KEY, escrow, 'dev');
    expect(unwrapDbKeyWithEscrow({ ...copy, v: 2 } as never, escrow)).toBeNull();
    const first = Number.parseInt(copy.data.slice(0, 2), 16) ^ 1;
    expect(unwrapDbKeyWithEscrow({ ...copy, data: first.toString(16).padStart(2, '0') + copy.data.slice(2) }, escrow)).toBeNull();
  });

  it('never stores the raw key', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    expect(JSON.stringify(wrapped)).not.toContain(DB_KEY);
  });

  it('keeps a second copy behind the device escrow key, so a password login recovers it without the PIN (C2)', () => {
    const escrow = 'cd'.repeat(32);
    const device = '0193a0c4-0000-7000-8000-0000000000d1';
    const copy = wrapDbKeyWithEscrow(DB_KEY, escrow, device);
    expect(JSON.stringify(copy)).not.toContain(DB_KEY);
    expect(unwrapDbKeyWithEscrow(copy, escrow)).toBe(DB_KEY);
    expect(unwrapDbKeyWithEscrow(copy, 'ef'.repeat(32))).toBeNull();
    expect(unwrapDbKeyWithEscrow({ ...copy, deviceId: '0193a0c4-0000-7000-8000-0000000000d2' }, escrow)).toBeNull();
  });

  it('persists the attempt before the slow verify finishes', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    const seen: number[] = [];
    await unwrapDbKey(wrapped, '482917', (pending) => void seen.push(pending.failedAttempts));
    expect(seen).toEqual([1]);
  });

  it('returns null, never throws, for garbage escrow input', () => {
    const copy = wrapDbKeyWithEscrow(DB_KEY, 'cd'.repeat(32), 'dev');
    expect(unwrapDbKeyWithEscrow(copy, 'zz')).toBeNull();
    expect(unwrapDbKeyWithEscrow(copy, 'cd')).toBeNull();
    expect(unwrapDbKeyWithEscrow({ ...copy, data: 'nothex' }, 'cd'.repeat(32))).toBeNull();
  });

  it('uses a fresh salt and IV for every wrap', async () => {
    const a = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    const b = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    expect([a.salt, a.iv]).not.toEqual([b.salt, b.iv]);
    const e1 = wrapDbKeyWithEscrow(DB_KEY, 'cd'.repeat(32), 'dev');
    expect(e1.iv).not.toBe(wrapDbKeyWithEscrow(DB_KEY, 'cd'.repeat(32), 'dev').iv);
  });
});
