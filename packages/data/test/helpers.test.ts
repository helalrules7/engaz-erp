import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { PowerSyncDatabase } from '@powersync/node';
import { describe, expect, it, onTestFinished } from 'vitest';
import { openRegisteredDb, openTestDb } from './helpers';

async function dirOf(db: PowerSyncDatabase): Promise<string> {
  const [main] = await db.getAll<{ file: string }>('PRAGMA database_list');
  return dirname(main!.file);
}

// Final review: the helpers left an engaz-ps-* dir behind for every database. Review R4: one test, any order.
describe('test databases', () => {
  it('open in fresh temp dirs and leave none behind once the test finished, even the one left open', async () => {
    const dirs: string[] = [];
    // onTestFinished hooks run in reverse order: this one, registered first, runs after the helpers' removals.
    onTestFinished(() => {
      expect(dirs).toHaveLength(2);
      for (const dir of dirs) expect(existsSync(dir), dir).toBe(false);
    });
    const closed = await openTestDb();
    dirs.push(await dirOf(closed));
    await closed.close();
    dirs.push(await dirOf(await openRegisteredDb()));
    for (const dir of dirs) expect(existsSync(dir), dir).toBe(true);
  });
});
