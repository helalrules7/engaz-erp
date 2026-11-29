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

type QuarantineValues = Omit<typeof syncQuarantine.$inferInsert, 'id' | 'companyId' | 'deviceId'>;

/**
 * One row in its own savepoint, so a failed insert cannot abort the surrounding transaction (25P02).
 * Dedupe is content based (unique on device, table, row, op, payload hash): the same op with the same payload is
 * stored once. That collapses an A -> B -> A sequence on tables without `rev`; document tables are safe because
 * every write bumps `rev`, so each step has a different payload.
 */
async function insertQuarantineRow(tx: Tx, ctx: IngestContext, values: QuarantineValues): Promise<void> {
  await tx.transaction(async (savepoint) => {
    await savepoint
      .insert(syncQuarantine)
      .values({ id: newId(), companyId: ctx.companyId, deviceId: ctx.deviceId, ...values })
      .onConflictDoNothing();
  });
}

/**
 * Stores one quarantine row in its own savepoint. If the full row cannot be stored because of its data, a minimal row
 * records that it happened. A transient fault, or a failure of the minimal row too, escapes and the request answers 5xx.
 * The hash covers the full sanitized identifiers plus the payload, so a cut to 128 characters never merges two ops.
 */
export async function recordQuarantine(tx: Tx, ctx: IngestContext, entry: QuarantineEntry): Promise<void> {
  const tableName = sanitizeForPg(entry.tableName) as string;
  const rowId = sanitizeForPg(entry.rowId) as string;
  const op = sanitizeForPg(entry.op) as string;
  try {
    const payload = sanitizeForPg(entry.payload);
    await insertQuarantineRow(tx, ctx, {
      tableName: indexed(tableName),
      rowId: indexed(rowId),
      op: indexed(op),
      payload,
      payloadHash: payloadHash([tableName, rowId, op, payload]),
      reason: entry.reason,
    });
  } catch (error) {
    if (!canFallBackToMinimalRow(error)) throw error;
    // Error name only: drizzle messages embed device-supplied params.
    const errorKind = error instanceof Error ? error.name : typeof error;
    console.warn(`quarantine: stored minimal row table=${indexed(tableName)} error=${errorKind} sqlstate=${sqlState(error) ?? 'none'}`);
    const minimal = { unstorable: true, sqlstate: sqlState(error), error: errorKind, tableName, rowId, op };
    await insertQuarantineRow(tx, ctx, { tableName: 'unknown', rowId: '', op: 'unknown', payload: minimal, payloadHash: payloadHash(minimal), reason: entry.reason });
  }
}
