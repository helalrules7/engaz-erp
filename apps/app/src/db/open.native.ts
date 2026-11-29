import { isSQLCipher } from '@op-engineering/op-sqlite';
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from '@alatif/db/client-schema';
import { getOrCreateDbKey } from './key';

export async function openDb(): Promise<PowerSyncDatabase> {
  if (!isSQLCipher()) {
    throw new Error('This build has no SQLCipher; refusing to open an unencrypted database');
  }
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'alatif.db', sqliteOptions: { encryptionKey: await getOrCreateDbKey() } },
  });
  await db.init();
  return db;
}
