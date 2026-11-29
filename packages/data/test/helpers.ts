import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/node';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID } from '@engaz/domain';
import { saveLocalDevice } from '../src/device';

/** A fresh database in a new temp folder, or the one already in dbLocation (to reopen it). */
export async function openTestDb(dbLocation = mkdtempSync(join(tmpdir(), 'engaz-ps-'))): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'test.db', dbLocation },
  });
  await db.init();
  return db;
}

export async function openRegisteredDb(deviceCode = 'M01'): Promise<PowerSyncDatabase> {
  const db = await openTestDb();
  await saveLocalDevice(db, {
    deviceId: '0193a0c4-0000-7000-8000-0000000000d1',
    deviceCode,
    companyId: DEV_COMPANY_ID,
    userId: 'eng-karim',
    syncFileKeyHex: '22'.repeat(32),
  });
  return db;
}

export const voucherInput = {
  docDate: '2026-11-28',
  amount: '48600',
  cashAccount: '1101-SITE',
  expenseAccount: '5201-LABOR',
  projectId: null,
  memo: 'يوميات',
};
