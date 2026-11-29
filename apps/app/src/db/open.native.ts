import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from '@alatif/db/client-schema';
import { getOrCreateDbKey } from './key';

export async function openDb(): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'alatif.db', sqliteOptions: { encryptionKey: await getOrCreateDbKey() } },
  });
  await db.init();
  return db;
}
