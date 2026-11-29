import argon2 from 'argon2';
import { describe, expect, it, vi } from 'vitest';
import { DUMMY_HASH, hashPassword, isAcceptablePassword, verifyDummyPassword, verifyPassword } from '../src/auth/passwords';

describe('passwords (A1)', () => {
  it('hashes with argon2id and verifies', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash.startsWith('$argon2id$v=19$m=65536,t=3,p=4$')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'wrong password!!')).toBe(false);
  });

  it('enforces 10 to 128 characters', async () => {
    expect(isAcceptablePassword('short')).toBe(false);
    expect(isAcceptablePassword('x'.repeat(10))).toBe(true);
    expect(isAcceptablePassword('x'.repeat(129))).toBe(false);
    await expect(hashPassword('short')).rejects.toThrow();
  });

  it('never throws on a malformed hash', async () => {
    expect(await verifyPassword('not-a-hash', 'whatever123')).toBe(false);
  });

  it('spends a real verification on unknown users', async () => {
    expect(await verifyDummyPassword('whatever123')).toBe(false);
  });
});

describe('passwords hardening', () => {
  it('counts code points, not UTF-16 units', async () => {
    expect(isAcceptablePassword('😀'.repeat(5))).toBe(false);
    expect(isAcceptablePassword('😀'.repeat(10))).toBe(true);
    expect(isAcceptablePassword('😀'.repeat(128))).toBe(true);
    expect(isAcceptablePassword('x'.repeat(129))).toBe(false);
    expect(isAcceptablePassword('x'.repeat(100_000))).toBe(false);
  });

  it('rejects an over-long password without calling argon2', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    expect(await verifyPassword('$argon2id$v=19$m=65536,t=3,p=4$x$y', 'x'.repeat(129))).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('matches decomposed and precomposed forms (NFKC)', async () => {
    const pre = 'café-password';
    const dec = 'café-password';
    const hash = await hashPassword(pre);
    expect(await verifyPassword(hash, dec)).toBe(true);
    expect(await verifyPassword(await hashPassword(dec), pre)).toBe(true);
  });

  it('DUMMY_HASH carries the production parameters', async () => {
    const prefix = (h: string) => h.split('$').slice(0, 4).join('$');
    expect(DUMMY_HASH.startsWith('$argon2id$')).toBe(true);
    expect(prefix(DUMMY_HASH)).toBe(prefix(await hashPassword('correct horse battery')));
  });

  it('verifyDummyPassword runs argon2.verify against DUMMY_HASH', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    await verifyDummyPassword('whatever123');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(DUMMY_HASH);
    expect(spy.mock.calls[0]![0]).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    spy.mockRestore();
  });

  it('returns false for a non-argon2 hash without calling argon2', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    expect(await verifyPassword('$2b$10$abcdefghijklmnopqrstuv', 'whatever123')).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('returns false for a malformed argon2 hash (parse error)', async () => {
    expect(await verifyPassword('$argon2id$garbage', 'whatever123')).toBe(false);
  });

  it('rethrows internal argon2 failures instead of reporting a wrong password', async () => {
    const hash = await hashPassword('correct horse battery');
    const spy = vi.spyOn(argon2, 'verify').mockRejectedValueOnce(new Error('memory allocation failed'));
    await expect(verifyPassword(hash, 'correct horse battery')).rejects.toThrow('memory allocation failed');
    spy.mockRestore();
  });
});
