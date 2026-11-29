import { toWellFormedText } from '@engaz/domain';
import type { QuarantineReason } from './types';

function pgField(error: unknown, field: 'code' | 'constraint'): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as Record<string, unknown> & { cause?: unknown };
  if (typeof record[field] === 'string') return record[field] as string;
  return record.cause !== undefined && record.cause !== error ? pgField(record.cause, field) : null;
}

export function sqlState(error: unknown): string | null {
  return pgField(error, 'code');
}

/**
 * True when the node that carries SQLSTATE 42501 is Postgres refusing a row under row-level security.
 * Only that node's own message is tested: wrapper errors (drizzle's "Failed query: ... params: ...") embed
 * device-supplied values, which must not be able to steer the classification.
 * The match relies on the English server messages (lc_messages must stay en_US/C).
 */
function isRlsRefusal(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 10 && typeof current === 'object' && current !== null; depth += 1) {
    const node = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (node.code === '42501') return typeof node.message === 'string' && node.message.includes('row-level security');
    current = node.cause;
  }
  return false;
}

/** Maps a permanent database error (bad data) to a quarantine reason; null means transient, so rethrow. */
export function classifyDbError(error: unknown): QuarantineReason | null {
  const code = sqlState(error);
  if (code === null) return null;
  if (code === '23505') return pgField(error, 'constraint')?.endsWith('_pkey') ? 'id_conflict' : 'duplicate_number';
  // Review M11: only an RLS refusal means another company's row. A missing GRANT is a server fault: 5xx, the device retries.
  if (code === '42501') return isRlsRefusal(error) ? 'company_mismatch' : null;
  if (code.startsWith('22') || code.startsWith('23')) return 'invalid_payload';
  return null;
}

export { toWellFormedText };

/** Makes every string, including object keys, storable in Postgres text/jsonb: NUL and lone surrogates become U+FFFD. */
export function sanitizeForPg(value: unknown): unknown {
  if (typeof value === 'string') return toWellFormedText(value).replaceAll('\u0000', '\uFFFD');
  if (Array.isArray(value)) return value.map(sanitizeForPg);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [sanitizeForPg(key) as string, sanitizeForPg(entry)]));
  }
  return value;
}
