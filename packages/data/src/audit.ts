import type { Transaction } from '@powersync/common';
import { auditEntryRowSchema, newId, type Principal } from '@engaz/domain';

export interface DeviceAuditEntry {
  action: string;
  tableName: string | null;
  rowId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Spec 8.3: written in the same transaction as the change it describes; it syncs like any data. */
export async function recordAudit(tx: Transaction, principal: Principal, entry: DeviceAuditEntry, now: Date = new Date()): Promise<void> {
  const row = auditEntryRowSchema.parse({
    company_id: principal.companyId,
    user_id: principal.userId,
    device_id: principal.deviceId,
    action: entry.action,
    table_name: entry.tableName,
    row_id: entry.rowId,
    before: entry.before === null ? null : JSON.stringify(entry.before),
    after: entry.after === null ? null : JSON.stringify(entry.after),
    device_at: now.toISOString(),
  });
  await tx.execute(
    `INSERT INTO audit_log (id, company_id, user_id, device_id, action, table_name, row_id, before, after, device_at, server_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      newId(),
      row.company_id,
      row.user_id,
      row.device_id,
      row.action,
      row.table_name,
      row.row_id,
      row.before === null ? null : JSON.stringify(row.before),
      row.after === null ? null : JSON.stringify(row.after),
      row.device_at,
    ],
  );
}
