import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { clientTables, LOCAL_ONLY_TABLES } from './client-schema';
import * as serverSchema from './schema';
import { SYNCED_TABLES } from './schema';

const serverTables = new Map(
  (Object.values(serverSchema) as unknown[])
    .filter((value): value is PgTable => is(value, PgTable))
    .map((table) => [getTableConfig(table).name, table]),
);

describe('schemas', () => {
  it('device tables are exactly the synced server tables plus local-only tables', () => {
    expect(Object.keys(clientTables).sort()).toEqual([...SYNCED_TABLES, ...LOCAL_ONLY_TABLES].sort());
  });

  it('every synced table has the same columns on the device and on the server', () => {
    for (const name of SYNCED_TABLES) {
      const table = serverTables.get(name);
      expect(table, name).toBeDefined();
      const server = getTableConfig(table!).columns.map((column) => column.name).filter((column) => column !== 'id').sort();
      const client = clientTables[name].columns.map((column) => column.name).sort();
      expect(client, name).toEqual(server);
    }
  });
});
