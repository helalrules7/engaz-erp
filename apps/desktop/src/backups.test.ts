import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createBackups } from './backups';

const NAME = 'engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync';
const root = mkdtempSync(path.join(tmpdir(), 'engaz-backups-'));
const backups = createBackups(() => path.join(root, 'ENGAZ', 'backups'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('desktop backups (M1b final review m8)', () => {
  it('writes the copy into the backups folder and returns its path', async () => {
    const file = await backups.save(NAME, '{"v":2}');
    expect(file).toBe(path.join(root, 'ENGAZ', 'backups', NAME));
    expect(readFileSync(file, 'utf8')).toBe('{"v":2}');
  });

  it('never writes over a copy, and refuses an empty file', async () => {
    await expect(backups.save(NAME, '{"v":2,"other":true}')).rejects.toThrow();
    await expect(backups.save('engaz-sync-D01-2026-11-30T10-16-00-000Z.ezsync', '')).rejects.toThrow('Not a sync file');
  });

  it('refuses any name that is not a sync file of this app', async () => {
    for (const name of [`../${NAME}`, 'engaz-sync-D01.txt', 'notes.ezsync']) {
      await expect(backups.save(name, 'x')).rejects.toThrow('Not a sync-file name');
    }
  });

  it('asks for the folder only when it saves, never at startup (review m4)', async () => {
    const resolve = vi.fn(() => path.join(root, 'late'));
    const lazy = createBackups(resolve);
    expect(resolve).not.toHaveBeenCalled();
    await lazy.save('engaz-sync-D01-2026-11-30T10-17-00-000Z.ezsync', '{}');
    expect(resolve).toHaveBeenCalled();
  });
});
