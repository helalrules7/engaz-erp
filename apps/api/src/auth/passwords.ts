import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** argon2id with node-argon2's defaults written out, so a library upgrade cannot weaken them silently. */
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 } as const;

/** A1: length only (NIST SP 800-63B), no composition rules. */
export function isAcceptablePassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export async function hashPassword(password: string): Promise<string> {
  if (!isAcceptablePassword(password)) throw new Error('Password does not meet the policy');
  return argon2.hash(password, HASH_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  if (password.length > PASSWORD_MAX_LENGTH) return false;
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Spends the same time as a real check when the user does not exist, so timing does not reveal accounts. */
export async function verifyDummyPassword(password: string): Promise<false> {
  dummyHash ??= argon2.hash('engaz-dummy-password', HASH_OPTIONS);
  await verifyPassword(await dummyHash, password);
  return false;
}
