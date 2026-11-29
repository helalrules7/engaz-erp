import type { QuarantineReason } from './types';

function sqlState(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') return record.code;
  return record.cause !== undefined && record.cause !== error ? sqlState(record.cause) : null;
}

/** Maps a permanent database error (bad data) to a quarantine reason; null means transient, so rethrow. */
export function classifyDbError(error: unknown): QuarantineReason | null {
  const code = sqlState(error);
  if (code === null) return null;
  if (code === '23505') return 'duplicate_number';
  if (code.startsWith('22') || code.startsWith('23')) return 'invalid_payload';
  return null;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Replaces every lone UTF-16 surrogate with U+FFFD, as the UTF-8 encoder does for text columns.
 * Without it, jsonb rejects the `\udXXX` escape that JSON.stringify keeps (22P02).
 */
export function toWellFormedText(value: string): string {
  return value.replace(LONE_SURROGATE, '\uFFFD');
}

/** Makes every string, including object keys, storable in Postgres text/jsonb: NUL and lone surrogates become U+FFFD. */
export function sanitizeForPg(value: unknown): unknown {
  if (typeof value === 'string') return toWellFormedText(value).replaceAll('\u0000', '\uFFFD');
  if (Array.isArray(value)) return value.map(sanitizeForPg);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [sanitizeForPg(key) as string, sanitizeForPg(entry)]));
  }
  return value;
}
