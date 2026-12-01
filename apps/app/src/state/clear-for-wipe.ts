import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ask } from '../ask';
import { t } from '../i18n/runtime';
import { saveSyncFile } from '../sync-files/export';
import { decideClearance } from './wipe-flow';
import type { WipeClearance } from './wipe-rules';

/** null: the database is locked (web PIN lockout) or unreadable (the error screen), so nobody can count what is inside. */
export async function countPending(opened: AbstractPowerSyncDatabase | null): Promise<number | null> {
  if (!opened) return null;
  return opened.getUploadQueueStats().then(
    (stats) => stats.count,
    () => null,
  );
}

/**
 * Every wipe except the owner's revoke + wipe (A6) comes through here. The decisions are in wipe-flow.ts
 * (decideClearance, unit-tested); this only connects them to the real database, dialogs and export.
 */
export async function clearForWipe(opened: AbstractPowerSyncDatabase | null, why: string): Promise<WipeClearance | null> {
  const open = (): AbstractPowerSyncDatabase => {
    if (!opened) throw new Error(t('state.dbNotOpen'));
    return opened;
  };
  return decideClearance({
    countPending: () => countPending(opened),
    askWipeLocked: () => ask(t('state.lockedTitle'), t('state.lockedBody', { why }), t('state.wipeForever')),
    askExportFirst: (pending) => ask(t('state.unsentTitle'), t('state.unsentBody', { why, count: pending }), t('state.exportSyncFile')),
    exportFile: async () => saveSyncFile(open()),
    askSentThenWipe: (exported) => ask(t('state.exportedTitle', { count: exported }), t('state.exportedBody'), t('state.sentWipe')),
    countNow: async () => (await open().getUploadQueueStats()).count,
    countChanged: (exported, now) => new Error(t('state.countChanged', { exported, now })),
  });
}
