import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { PowerSyncDatabase } from '@powersync/node';
import { describe, expect, it } from 'vitest';
import { openRegisteredDb, openTestDb } from './helpers';

async function dirOf(db: PowerSyncDatabase): Promise<string> {
  const [main] = await db.getAll<{ file: string }>('PRAGMA database_list');
  return dirname(main!.file);
}

// Final review: the helpers left an engaz-ps-* dir behind for every database (1,592 dirs, about 718 MB).
describe('test databases', () => {
  const dirs: string[] = [];

  it('open in fresh temp dirs, one of them left open', async () => {
    const closed = await openTestDb();
    dirs.push(await dirOf(closed));
    await closed.close();
    dirs.push(await dirOf(await openRegisteredDb()));
    for (const dir of dirs) expect(existsSync(dir), dir).toBe(true);
  });

  it('leave no temp dir behind once their test finished', () => {
    expect(dirs).toHaveLength(2);
    for (const dir of dirs) expect(existsSync(dir), dir).toBe(false);
  });
});
