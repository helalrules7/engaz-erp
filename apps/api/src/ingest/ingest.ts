import { sql } from 'drizzle-orm';
import { syncQuarantine, withTenant, type Db, type Tx } from '@engaz/db';
import { newId } from '@engaz/domain';
import { crudOpSchema, type ApplyResult, type CrudOpInput, type IngestContext } from './types';
import { classifyDbError, sanitizeForPg } from './db-errors';
import { applyVoucherOp } from './vouchers';

async function applyOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  // A6 + C3: a sync file from a device revoked by the owner without wipe or from a disabled user is stored and held, never applied.
  if (ctx.holdReason !== null) return { kind: 'quarantined', reason: ctx.holdReason };
  switch (op.table) {
    case 'payment_vouchers':
      return applyVoucherOp(tx, ctx, op);
    case 'journal_entries':
    case 'journal_lines':
      // The server recomputes postings from documents; deterministic ids make the rows identical.
      return { kind: 'applied' };
    case 'periods':
      return { kind: 'quarantined', reason: 'read_only_table' };
    default:
      return { kind: 'quarantined', reason: 'unknown_table' };
  }
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

async function applyGuarded(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  try {
    return await tx.transaction((savepoint) => applyOp(savepoint, ctx, op));
  } catch (error) {
    const reason = classifyDbError(error);
    if (reason === null) throw error;
    return { kind: 'quarantined', reason };
  }
}

export async function ingestOps(db: Db, ctx: IngestContext, ops: readonly unknown[]): Promise<{ applied: number; quarantined: number }> {
  return withTenant(db, ctx.companyId, async (tx) => {
    // One ingest per device at a time: a stale sync-file import must not interleave with the same device's upload.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.deviceId}))`);
    let applied = 0;
    let quarantined = 0;
    for (const raw of ops) {
      const parsed = crudOpSchema.safeParse(raw);
      const result: ApplyResult = parsed.success ? await applyGuarded(tx, ctx, parsed.data) : { kind: 'quarantined', reason: 'invalid_payload' };
      if (result.kind === 'applied') {
        applied += 1;
        continue;
      }
      quarantined += 1;
      const rawRecord = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      await tx
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: sanitizeForPg(parsed.success ? parsed.data.table : str(rawRecord.table, 'unknown')) as string,
          rowId: sanitizeForPg(parsed.success ? parsed.data.id : str(rawRecord.id, '')) as string,
          op: sanitizeForPg(parsed.success ? parsed.data.op : str(rawRecord.op, 'unknown')) as string,
          payload: sanitizeForPg(parsed.success ? (parsed.data.data ?? {}) : (raw ?? { value: null })),
          reason: result.reason,
        })
        .onConflictDoNothing();
    }
    return { applied, quarantined };
  });
}
