import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { encryptSyncFile, type CrudOp } from '@alatif/sync';
import { toCrudOps } from './crud';
import { requireLocalDevice } from './device';

export async function exportPendingOps(db: AbstractPowerSyncDatabase, limit = 10_000): Promise<CrudOp[]> {
  const batch = await db.getCrudBatch(limit);
  return batch ? toCrudOps(batch.crud) : [];
}

export async function buildSyncFile(db: AbstractPowerSyncDatabase, now: Date = new Date()): Promise<string> {
  const device = await requireLocalDevice(db);
  const ops = await exportPendingOps(db);
  return encryptSyncFile(
    { v: 1, companyId: device.companyId, deviceId: device.deviceId, exportedAt: now.toISOString(), ops },
    device.syncFileKeyHex,
  );
}
