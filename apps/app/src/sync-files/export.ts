import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { buildSyncFile, getLocalDevice } from '@engaz/data';
import { Platform, Share } from 'react-native';
import { t } from '../i18n/runtime';
import { keepSyncFileCopy } from '../sync-file-copy';
import { syncFileName } from './names';

/**
 * Spec 5.11: the pending ops as one encrypted `.ezsync` file. First a copy that survives the wipe (native: the app
 * documents directory; web: the browser download), then the share sheet on the phone. Returns how many ops it holds.
 */
export async function saveSyncFile(opened: AbstractPowerSyncDatabase): Promise<number> {
  const now = new Date();
  const pending = (await opened.getUploadQueueStats()).count;
  const file = await buildSyncFile(opened, now);
  const name = syncFileName((await getLocalDevice(opened))?.deviceCode ?? 'device', now);
  await keepSyncFileCopy(name, file);
  if (Platform.OS === 'web') return pending;
  // Android reports sharedAction as soon as the chooser opens, so this proves nothing; the copy above is the safety net.
  const result = await Share.share({ title: name, message: file });
  if (result.action !== Share.sharedAction) throw new Error(t('state.syncFileNotSent'));
  return pending;
}
