import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clientTables, LOCAL_ONLY_TABLES } from './client-schema';
import { SYNCED_TABLES } from './schema';

describe('schemas', () => {
  it('device tables are exactly the synced server tables plus local-only tables', () => {
    expect(Object.keys(clientTables).sort()).toEqual([...SYNCED_TABLES, ...LOCAL_ONLY_TABLES].sort());
  });

  it('publishes every synced table to PowerSync', () => {
    const sql = readFileSync(new URL('../migrations/0001_powersync_publication.sql', import.meta.url), 'utf8');
    for (const table of SYNCED_TABLES) expect(sql).toContain(table);
  });
});
