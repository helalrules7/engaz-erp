import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema } from '@alatif/db/client-schema';
import { getOrCreateDbKey } from './key';

export async function openDb(): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'alatif.db', worker: '/@powersync/worker.js', encryptionKey: await getOrCreateDbKey() },
    sync: { worker: '/@powersync/worker.js' },
  });
  await db.init();
  return db;
}
