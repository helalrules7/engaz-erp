import { sql } from 'drizzle-orm';
import { withTenant, type Db, type Tx } from '@engaz/db';
import { crudOpSchema, type ApplyResult, type CrudOpInput, type IngestContext } from './types';
import { classifyDbError } from './db-errors';
import { recordQuarantine } from './quarantine';
import { applyAuditOp } from './audit-ops';
import { applyJournalEntryOp, applyJournalLineOp } from './journal';
import { applyVoucherOp } from './vouchers';

export interface IngestOptions {
  lockTimeoutMs: number;
}

async function applyOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  // A6 + C3: a sync file from a device revoked by the owner without wipe or from a disabled user is stored and held, never applied.
  // Vouchers go through applyVoucherOp, which stores them as quarantined rows with their numbers.
  if (ctx.holdReason !== null && op.table !== 'payment_vouchers') return { kind: 'quarantined', reason: ctx.holdReason };
  switch (op.table) {
    case 'payment_vouchers':
      return applyVoucherOp(tx, ctx, op);
    case 'journal_entries':
      return applyJournalEntryOp(tx, ctx, op);
    case 'journal_lines':
      return applyJournalLineOp(tx, ctx, op);
    case 'audit_log':
      return applyAuditOp(tx, ctx, op);
    case 'companies':
    case 'users':
    case 'user_projects':
    case 'projects':
    case 'cash_boxes':
    case 'warehouses':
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

export async function ingestOps(
  db: Db,
  ctx: IngestContext,
  ops: readonly unknown[],
  options: IngestOptions,
): Promise<{ applied: number; quarantined: number }> {
  return withTenant(db, ctx.companyId, async (tx) => {
    // A lock held too long answers 503 (transient, the device retries) instead of hanging the request.
    await tx.execute(sql`select set_config('lock_timeout', ${`${options.lockTimeoutMs}ms`}, true)`);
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
      await recordQuarantine(tx, ctx, {
        tableName: parsed.success ? parsed.data.table : str(rawRecord.table, 'unknown'),
        rowId: parsed.success ? parsed.data.id : str(rawRecord.id, ''),
        op: parsed.success ? parsed.data.op : str(rawRecord.op, 'unknown'),
        payload: parsed.success ? (parsed.data.data ?? {}) : (raw ?? { value: null }),
        reason: result.reason,
      });
    }
    return { applied, quarantined };
  });
}
