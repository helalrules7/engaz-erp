import { auditLog, type Tx } from '@engaz/db';
import { newId } from '@engaz/domain';

export interface ServerAuditEntry {
  companyId: string;
  userId: string;
  deviceId: string | null;
  action: string;
  tableName?: string | null;
  rowId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/** Server-side actions (login, admin changes) go to the same append-only log devices write to; device_at stays null. */
export async function writeAudit(tx: Tx, entry: ServerAuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId(),
    companyId: entry.companyId,
    userId: entry.userId,
    deviceId: entry.deviceId,
    action: entry.action,
    tableName: entry.tableName ?? null,
    rowId: entry.rowId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}
