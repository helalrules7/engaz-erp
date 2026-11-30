import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { SyncFileError } from './errors';
import { hasNewerCopy, parseSyncFileName, planPrune } from './names';

export const BACKUPS_SUPPORTED = true;

function documents(): Directory {
  return new Directory(Paths.document);
}

export async function listBackups(): Promise<string[]> {
  return documents()
    .list()
    .filter((entry): entry is File => entry instanceof File && parseSyncFileName(entry.name) !== null)
    .map((entry) => entry.name)
    .sort((a, b) => (parseSyncFileName(b)?.at ?? '').localeCompare(parseSyncFileName(a)?.at ?? ''));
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

/** Review I1: checked here too, not only by the screen: the newest copy of a device code is never deleted by hand. */
export async function deleteBackup(name: string): Promise<void> {
  if (parseSyncFileName(name) === null) throw new SyncFileError('syncFiles.notBackup');
  if (!hasNewerCopy(await listBackups(), name)) throw new SyncFileError('syncFiles.lastOfDevice');
  new File(Paths.document, name).delete();
}

export async function pruneBackups(currentDeviceCode: string): Promise<number> {
  const doomed = planPrune(await listBackups(), currentDeviceCode);
  for (const name of doomed) new File(Paths.document, name).delete();
  return doomed.length;
}
