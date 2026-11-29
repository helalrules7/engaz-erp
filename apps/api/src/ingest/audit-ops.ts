import { eq } from 'drizzle-orm';
import { auditLog, type Tx } from '@engaz/db';
import { auditEntryRowSchema } from '@engaz/domain';
import { sanitizeForPg } from './db-errors';
import { stableStringify } from './quarantine';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';

/** Append-only (spec 8.3): PUT once; a replay must match exactly; nobody updates or deletes. */
export async function applyAuditOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return { kind: 'quarantined', reason: 'append_only' };
  // server_at exists on the device row only; the server stamps its own time.
  const { server_at: _serverAt, ...data } = (op.data ?? {}) as Record<string, unknown>;
  const parsed = auditEntryRowSchema.safeParse(data);
  if (!parsed.success) return { kind: 'quarantined', reason: 'invalid_payload' };
  const entry = parsed.data;
  if (entry.company_id !== ctx.companyId) return { kind: 'quarantined', reason: 'company_mismatch' };
  if (entry.device_id !== ctx.deviceId || entry.user_id !== ctx.principal.userId) return { kind: 'quarantined', reason: 'device_mismatch' };
  const before = sanitizeForPg(entry.before) as Record<string, unknown> | null;
  const after = sanitizeForPg(entry.after) as Record<string, unknown> | null;
  const deviceAt = new Date(entry.device_at);
  const inserted = await tx
    .insert(auditLog)
    .values({
      id: op.id,
      companyId: ctx.companyId,
      userId: entry.user_id,
      deviceId: entry.device_id,
      action: entry.action,
      tableName: entry.table_name,
      rowId: entry.row_id,
      before,
      after,
      deviceAt,
    })
    .onConflictDoNothing()
    .returning({ id: auditLog.id });
  if (inserted.length > 0) return { kind: 'applied' };
  const [stored] = await tx.select().from(auditLog).where(eq(auditLog.id, op.id)).limit(1);
  if (!stored) return { kind: 'quarantined', reason: 'id_conflict' };
  const same =
    stored.action === entry.action &&
    stored.userId === entry.user_id &&
    stored.deviceId === entry.device_id &&
    stored.tableName === entry.table_name &&
    stored.rowId === entry.row_id &&
    stored.deviceAt?.getTime() === deviceAt.getTime() &&
    stableStringify(stored.before) === stableStringify(before) &&
    stableStringify(stored.after) === stableStringify(after);
  return same ? { kind: 'applied' } : { kind: 'quarantined', reason: 'immutable_document' };
}
