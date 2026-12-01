import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The names apps/app/src/sync-files/names.ts gives an export; nothing else is written here. */
const BACKUP_NAME = /^engaz-sync-[DWM]\d{2,}-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.ezsync$/;
/** A sync file holds at most 10,000 ops (EXPORT_OP_LIMIT); 64 MiB of text is far above that. */
export const MAX_BACKUP_CHARS = 64 * 1024 * 1024;

export interface Backups {
  readonly dir: string;
  save(name: string, content: string): Promise<string>;
}

/**
 * M1b final review m8: on the desktop the copy kept after an export is a file the app writes itself, in
 * Documents/ENGAZ/backups, so "a copy stays on this device" is true. A copy is never overwritten.
 */
export function createBackups(resolveDir: () => string): Backups {
  return {
    get dir() {
      return resolveDir();
    },
    async save(name, content) {
      const dir = resolveDir();
      if (!BACKUP_NAME.test(name)) throw new Error('Not a sync-file name');
      if (content.length === 0 || content.length > MAX_BACKUP_CHARS) throw new Error('Not a sync file');
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, name);
      await writeFile(file, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      return file;
    },
  };
}
