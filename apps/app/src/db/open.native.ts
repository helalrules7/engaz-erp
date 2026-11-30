import { isSQLCipher } from '@op-engineering/op-sqlite';
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from '@engaz/db/client-schema';

export async function openDb(key: string, dbFilename: string): Promise<PowerSyncDatabase> {
  if (!isSQLCipher()) throw new Error('This build has no SQLCipher; refusing to open an unencrypted database');
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename, sqliteOptions: { encryptionKey: key } } });
  await db.init();
  return db;
}
