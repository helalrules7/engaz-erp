import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ask } from '../ask';
import { t } from '../i18n/runtime';
import { saveSyncFile } from '../sync-files/export';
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
 * The binding rule "local work is never lost": every wipe except the owner's revoke + wipe (A6) comes through here.
 * Nothing pending: go ahead, but the wipe still refuses an op written after this count (PendingWorkError). Work
 * pending: export a sync file first (a copy stays on the device), then a second, explicit yes; then count again, and
 * only the exported ops may be discarded. A locked or unreadable database: only an explicit choice after a warning that
 * unuploaded work will be lost (unreadable, so a failed wipe may still drop the key). null: keep everything.
 */
export async function clearForWipe(opened: AbstractPowerSyncDatabase | null, why: string): Promise<WipeClearance | null> {
  const pending = await countPending(opened);
  if (!opened || pending === null) {
    const confirmed = await ask(t('state.lockedTitle'), t('state.lockedBody', { why }), t('state.wipeForever'));
    return confirmed ? { discardPending: false, unreadable: true } : null;
  }
  if (pending === 0) return { discardPending: false };
  const exportFirst = await ask(t('state.unsentTitle'), t('state.unsentBody', { why, count: pending }), t('state.exportSyncFile'));
  if (!exportFirst) return null;
  const exported = await saveSyncFile(opened);
  const confirmed = await ask(t('state.exportedTitle', { count: exported }), t('state.exportedBody'), t('state.sentWipe'));
  if (!confirmed) return null;
  const now = (await opened.getUploadQueueStats()).count;
  if (now !== exported) throw new Error(t('state.countChanged', { exported, now }));
  return { discardPending: true, expectedPending: exported };
}
