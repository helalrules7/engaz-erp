import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { buildSyncFile, getLocalDevice } from '@engaz/data';
import { Platform } from 'react-native';
import { BACKUPS_SUPPORTED, pruneBackups, shareBackup } from './backups';
import { keepSyncFileCopy } from './copy';
import { syncFileName } from './names';

/**
 * Spec 5.11: the pending ops as one encrypted `.ezsync` file. First a copy that survives the wipe (native: the app
 * documents directory; web: the browser download), then, on the phone, the share sheet with the file itself, then the
 * older copies of this device code are pruned (review I1: the newest five, and the newest copy of every device code,
 * stay). Returns how many ops it holds.
 */
export async function saveSyncFile(opened: AbstractPowerSyncDatabase): Promise<number> {
  const now = new Date();
  const pending = (await opened.getUploadQueueStats()).count;
  const file = await buildSyncFile(opened, now);
  const deviceCode = (await getLocalDevice(opened))?.deviceCode ?? 'device';
  const name = syncFileName(deviceCode, now);
  await keepSyncFileCopy(name, file);
  if (Platform.OS === 'web' || !BACKUPS_SUPPORTED) return pending;
  await shareBackup(name);
  await pruneBackups(deviceCode);
  return pending;
}
