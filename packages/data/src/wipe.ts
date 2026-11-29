import type { AbstractPowerSyncDatabase } from '@powersync/common';

/** The upload queue still holds work that never reached the server (binding rule: local work is never lost). */
export class PendingWorkError extends Error {
  override name = 'PendingWorkError';

  constructor(readonly pending: number) {
    super(`${pending} operations have not been uploaded yet`);
  }
}

/**
 * Spec 5.12 remote wipe and sign-out: deletes synced rows, the upload queue and every local-only table
 * (device, session, counters, PIN). The app then forgets the database key, so the file cannot be read again.
 * Refuses while ops wait to upload unless the caller passes discardPending: true, which the app does only after the
 * user exported a sync file and confirmed, or for the owner's revoke + wipe (A6).
 */
export async function wipeLocalData(db: AbstractPowerSyncDatabase, options: { discardPending?: boolean } = {}): Promise<void> {
  const pending = (await db.getUploadQueueStats()).count;
  if (pending > 0 && options.discardPending !== true) throw new PendingWorkError(pending);
  await db.disconnectAndClear({ clearLocal: true });
}
