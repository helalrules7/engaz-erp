import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { listSyncExports } from '@engaz/data';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SyncFileError } from './errors';
import { compareNewestFirst, hasNewerCopy, parseSyncFileName, planPrune } from './names';

export const BACKUPS_SUPPORTED = true;

function documents(): Directory {
  return new Directory(Paths.document);
}

export async function listBackups(): Promise<string[]> {
  return documents()
    .list()
    .filter((entry): entry is File => entry instanceof File && parseSyncFileName(entry.name) !== null)
    .map((entry) => entry.name)
    .sort(compareNewestFirst);
}

/**
 * Final review T20: share the file itself. Sharing its text went through the Android Binder, which fails at about 1 MB.
 * The share sheet closing proves nothing about delivery; the copy stays.
 */
export async function shareBackup(name: string): Promise<void> {
  if (parseSyncFileName(name) === null) throw new SyncFileError('syncFiles.notBackup');
  if (!(await Sharing.isAvailableAsync())) throw new SyncFileError('syncFiles.shareUnavailable');
  const file = new File(Paths.document, name);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/octet-stream', dialogTitle: name, UTI: 'public.data' });
}

/**
 * Controller decision (Task 13 review): checked here too, not only by the screen, against the record of this
 * registration's exports and the real directory. A copy it did not write is never deleted; neither is its newest one.
 */
export async function deleteBackup(db: AbstractPowerSyncDatabase, name: string): Promise<void> {
  const present = await listBackups();
  if (!present.includes(name)) throw new SyncFileError('syncFiles.notBackup');
  const written = await listSyncExports(db);
  if (!written.includes(name)) throw new SyncFileError('syncFiles.notOwnCopy');
  if (!hasNewerCopy(written, present, name)) throw new SyncFileError('syncFiles.lastOfDevice');
  new File(Paths.document, name).delete();
}

export async function pruneBackups(db: AbstractPowerSyncDatabase): Promise<number> {
  const doomed = planPrune(await listSyncExports(db), await listBackups());
  for (const name of doomed) new File(Paths.document, name).delete();
  return doomed.length;
}
