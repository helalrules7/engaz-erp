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
