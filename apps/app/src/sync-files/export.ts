import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { buildSyncFile, recordSyncExport, requireLocalDevice } from '@engaz/data';
import { Platform } from 'react-native';
import { BACKUPS_SUPPORTED, pruneBackups, shareBackup } from './backups';
import { keepSyncFileCopy } from './copy';
import { syncFileName } from './names';

/**
 * Spec 5.11: the pending ops as one encrypted `.ezsync` file. First a copy that survives the wipe (native: the app
 * documents directory; web: the browser download), recorded as written by this registration; then, on the phone, the
 * share sheet with the file itself, then the older copies this registration wrote are pruned (controller decision,
 * Task 13 review: its newest five stay, and no other copy is ever touched). Returns how many ops it holds.
 */
export async function saveSyncFile(opened: AbstractPowerSyncDatabase): Promise<number> {
  const now = new Date();
  const pending = (await opened.getUploadQueueStats()).count;
  const file = await buildSyncFile(opened, now);
  const name = syncFileName((await requireLocalDevice(opened)).deviceCode, now);
  await keepSyncFileCopy(name, file);
  // A copy whose name could not be recorded stays outside the record: never pruned, never deletable by hand. Without
  // the fresh copy among them, the newest five recorded ones are not the right ones to keep, so nothing is pruned.
  const recorded = await recordSyncExport(opened, name).then(
    () => true,
    (cause) => {
      console.warn('sync file copy could not be recorded; nothing is pruned', cause);
      return false;
    },
  );
  if (Platform.OS === 'web' || !BACKUPS_SUPPORTED) return pending;
  await shareBackup(name);
  // A failed prune only leaves extra copies on the device; the export itself went through.
  if (recorded) {
    await pruneBackups(opened).catch((cause) => {
      console.warn('sync file prune failed; extra copies stay', cause);
      return 0;
    });
  }
  return pending;
}
