import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import { newId } from '@engaz/domain';

export interface LocalDevice {
  deviceId: string;
  deviceCode: string;
  companyId: string;
  userId: string;
  syncFileKeyHex: string;
}

interface LocalDeviceRow {
  device_id: string;
  device_code: string;
  company_id: string;
  user_id: string;
  sync_file_key_hex: string;
}

export async function writeLocalDevice(tx: Transaction, device: LocalDevice): Promise<void> {
  await tx.execute('DELETE FROM local_device');
  await tx.execute(
    'INSERT INTO local_device (id, device_id, device_code, company_id, user_id, sync_file_key_hex) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), device.deviceId, device.deviceCode, device.companyId, device.userId, device.syncFileKeyHex],
  );
}

export async function saveLocalDevice(db: AbstractPowerSyncDatabase, device: LocalDevice): Promise<void> {
  await db.writeTransaction((tx) => writeLocalDevice(tx, device));
}

export async function getLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice | null> {
  const row = await db.getOptional<LocalDeviceRow>(
    'SELECT device_id, device_code, company_id, user_id, sync_file_key_hex FROM local_device LIMIT 1',
  );
  if (!row) return null;
  return {
    deviceId: row.device_id,
    deviceCode: row.device_code,
    companyId: row.company_id,
    userId: row.user_id,
    syncFileKeyHex: row.sync_file_key_hex,
  };
}

/** M1b final re-review: an export on an installation that never signed in; the screens show it from the catalog. */
export class NoLocalDeviceError extends Error {
  override name = 'NoLocalDeviceError';

  constructor() {
    super('This installation has no registered device yet');
  }
}

export async function requireLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const device = await getLocalDevice(db);
  if (!device) throw new NoLocalDeviceError();
  return device;
}
