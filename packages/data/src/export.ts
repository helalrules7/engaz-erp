import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { toCrudOps } from './crud';
import { requireLocalDevice } from './device';

export class SyncFileTooLargeError extends Error {
  override name = 'SyncFileTooLargeError';
}

/** The most ops one sync file (and the pending count) reads. */
export const EXPORT_OP_LIMIT = 10_000;

export async function exportPendingOps(db: AbstractPowerSyncDatabase, limit = EXPORT_OP_LIMIT): Promise<CrudOp[]> {
  const batch = await db.getCrudBatch(limit);
  if (!batch) return [];
  if (batch.haveMore) {
    throw new SyncFileTooLargeError(`More than ${limit} pending ops: a single sync file cannot hold all of them`);
  }
  return toCrudOps(batch.crud);
}

export async function buildSyncFile(db: AbstractPowerSyncDatabase, now: Date = new Date()): Promise<string> {
  const device = await requireLocalDevice(db);
  const ops = await exportPendingOps(db);
  return encryptSyncFile(
    { v: 2, companyId: device.companyId, deviceId: device.deviceId, exportedAt: now.toISOString(), ops },
    device.syncFileKeyHex,
  );
}

/**
 * Controller decision (Task 13 review): the app prunes or deletes by hand only the copies this registration wrote.
 * Each export's file name gets the next number of the table's own counter, never the clock (a device clock can be
 * wrong). Local-only, so nothing uploads, and the wipe that ends the registration empties it.
 */
export async function recordSyncExport(db: AbstractPowerSyncDatabase, name: string): Promise<void> {
  await db.writeTransaction(async (tx) => {
    const { last } = await tx.get<{ last: number | null }>('SELECT max(seq) AS last FROM local_sync_exports');
    await tx.execute('INSERT INTO local_sync_exports (id, name, seq) VALUES (?, ?, ?)', [newId(), name, (last ?? 0) + 1]);
  });
}

/** The file names this registration exported, oldest first (write order). */
export async function listSyncExports(db: AbstractPowerSyncDatabase): Promise<string[]> {
  const rows = await db.getAll<{ name: string }>('SELECT name FROM local_sync_exports ORDER BY seq');
  return rows.map((row) => row.name);
}
