import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { EXPORT_OP_LIMIT } from './export';

/** Tables whose rows are documents a person counts (decision D10). Each module adds its tables from M2 on. */
export const DOCUMENT_TABLES: readonly string[] = ['payment_vouchers'];

export interface PendingWork {
  /** Distinct documents waiting to upload: what the sync lamp shows. */
  documents: number;
  /** Every op waiting, journal and audit rows included: what the export and wipe checks count. */
  ops: number;
  /** More ops wait than were read: both numbers are a floor. */
  capped: boolean;
}

export function summarizePending(
  entries: readonly { table: string; id: string }[],
  capped: boolean,
  documentTables: readonly string[] = DOCUMENT_TABLES,
): PendingWork {
  const documents = new Set(entries.filter((entry) => documentTables.includes(entry.table)).map((entry) => `${entry.table}:${entry.id}`));
  return { documents: documents.size, ops: entries.length, capped };
}

/** M0 report task 8: the lamp counts documents, not ops. Reads at most `limit` ops (the export limit). */
export async function pendingWork(db: AbstractPowerSyncDatabase, limit = EXPORT_OP_LIMIT): Promise<PendingWork> {
  const batch = await db.getCrudBatch(limit);
  if (!batch) return { documents: 0, ops: 0, capped: false };
  return summarizePending(batch.crud, batch.haveMore);
}
