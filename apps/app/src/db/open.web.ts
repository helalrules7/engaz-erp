import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema } from '@engaz/db/client-schema';

export async function openDb(key: string, dbFilename: string): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename, worker: '/@powersync/worker.js', encryptionKey: key },
    sync: { worker: '/@powersync/worker.js' },
  });
  await db.init();
  return db;
}
