import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** argon2id with node-argon2's defaults written out, so a library upgrade cannot weaken them silently. */
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 } as const;

/** Precomputed with HASH_OPTIONS for the plaintext "engaz-dummy-password"; verifyDummyPassword runs a real verify against it. */
export const DUMMY_HASH = '$argon2id$v=19$m=65536,t=3,p=4$Ku0sC5v2AnZw/x8XY8XONQ$D8ngpAe3PPDcIqjozfuxs8TjcypUa8uYKv/lJ4fNqiA';

/** Well-formed argon2id PHC string; anything else is "not a hash", not an argon2 failure. */
const ARGON2ID_PHC = /^\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;

const codePointLength = (value: string): number => [...value].length;

/** A1: length in code points (NIST SP 800-63B), no composition rules. The early length check keeps a huge input from allocating a huge array. */
export function isAcceptablePassword(password: string): boolean {
  if (password.length > 2 * PASSWORD_MAX_LENGTH) return false;
  const length = codePointLength(password);
  return length >= PASSWORD_MIN_LENGTH && length <= PASSWORD_MAX_LENGTH;
}

/** NFKC so the same password typed on different platforms hashes and verifies identically. */
const normalize = (password: string): string => password.normalize('NFKC');

export async function hashPassword(password: string): Promise<string> {
  if (!isAcceptablePassword(password)) throw new Error('Password does not meet the policy');
  return argon2.hash(normalize(password), HASH_OPTIONS);
}

/** False for a wrong password or a malformed/non-argon2id hash; any other argon2 failure propagates so the caller answers 5xx. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  if (password.length > 2 * PASSWORD_MAX_LENGTH || codePointLength(password) > PASSWORD_MAX_LENGTH) return false;
  if (!ARGON2ID_PHC.test(hash)) return false;
  return argon2.verify(hash, normalize(password));
}

/** Spends the same time as a real check when the user does not exist, so timing does not reveal accounts. */
export async function verifyDummyPassword(password: string): Promise<false> {
  await verifyPassword(DUMMY_HASH, password);
  return false;
}
