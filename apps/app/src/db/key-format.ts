export type KeyFormat = 'raw' | 'passphrase';

const HEX_KEY = /^[0-9a-f]{64}$/;
const DATABASE_NAME = /^engaz(-[0-9a-z]+)?\.db$/;

/**
 * Decision C3: SQLCipher takes x'<64 hex>' as the raw 256-bit key and skips its PBKDF2 (256,000 rounds on every
 * connection open, a slow first screen on a weak site phone). The key is already 32 random bytes from the keychain, so
 * the KDF adds nothing. Databases keyed before M1c used the hex text as a passphrase and keep it: no rekey, ever.
 */
export function sqlcipherKey(hex: string, format: KeyFormat): string {
  if (!HEX_KEY.test(hex)) throw new Error('The database key must be 64 lowercase hex characters');
  return format === 'raw' ? `x'${hex}'` : hex;
}

/** A key saved before M1c has no marker: it stays a passphrase. */
export function keyFormatOf(stored: string | null): KeyFormat {
  return stored === 'raw' ? 'raw' : 'passphrase';
}

/** Review R-M10: a database file of this app and its journals, as file URIs; nothing for any other name. */
export function databaseFileUris(dir: string, name: string): string[] {
  if (!DATABASE_NAME.test(name)) return [];
  const base = dir.replace(/^file:\/\//, '').replace(/\/+$/, '');
  return ['', '-wal', '-shm', '-journal'].map((suffix) => `file://${base}/${name}${suffix}`);
}
