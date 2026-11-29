import { createHash } from 'node:crypto';
import { syncQuarantine, type Tx } from '@engaz/db';
import { newId, truncateText } from '@engaz/domain';
import { sanitizeForPg, sqlState } from './db-errors';
import type { IngestContext, QuarantineReason } from './types';

/** Indexed text is cut so a hostile value can never exceed the btree row limit (54000 program_limit_exceeded). */
export const MAX_INDEXED_TEXT = 128;

export interface QuarantineEntry {
  tableName: string;
  rowId: string;
  op: string;
  payload: unknown;
  reason: QuarantineReason;
}

/** JSON with object keys sorted, so equal payloads always hash the same. Throws on BigInt like JSON.stringify. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function payloadHash(payload: unknown): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}

const indexed = (value: string): string => truncateText(sanitizeForPg(value) as string, MAX_INDEXED_TEXT);

/**
 * Review M1: the minimal row is only for a payload that can never be stored (bad data, or a non-database error such
 * as BigInt in JSON). A deadlock, lock timeout, cancel or lost connection goes up as 5xx, so the device keeps the op
 * and retries with the full payload instead of the server keeping a stub.
 */
export function canFallBackToMinimalRow(error: unknown): boolean {
  const code = sqlState(error);
  if (code === null) return true;
  return code.startsWith('22') || code.startsWith('23') || code.startsWith('54');
}

/**
 * Stores one quarantine row in its own savepoint. If the full row cannot be stored because of its data, a minimal row
 * records that it happened. A transient fault, or a failure of the minimal row too, escapes and the request answers 5xx.
 */
export async function recordQuarantine(tx: Tx, ctx: IngestContext, entry: QuarantineEntry): Promise<void> {
  try {
    await tx.transaction(async (savepoint) => {
      const payload = sanitizeForPg(entry.payload);
      await savepoint
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: indexed(entry.tableName),
          rowId: indexed(entry.rowId),
          op: indexed(entry.op),
          payload,
          payloadHash: payloadHash(payload),
          reason: entry.reason,
        })
        .onConflictDoNothing();
    });
  } catch (error) {
    if (!canFallBackToMinimalRow(error)) throw error;
    const minimal = { unstorable: true, sqlstate: sqlState(error), tableName: indexed(entry.tableName), rowId: indexed(entry.rowId), op: indexed(entry.op) };
    await tx.transaction(async (savepoint) => {
      await savepoint
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: 'unknown',
          rowId: '',
          op: 'unknown',
          payload: minimal,
          payloadHash: payloadHash(minimal),
          reason: entry.reason,
        })
        .onConflictDoNothing();
    });
  }
}
