import { describe, expect, it } from 'vitest';
import { hashPassword, isAcceptablePassword, verifyDummyPassword, verifyPassword } from '../src/auth/passwords';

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
