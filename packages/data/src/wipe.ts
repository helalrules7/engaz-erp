import type { AbstractPowerSyncDatabase } from '@powersync/common';

/** The upload queue still holds work that never reached the server (binding rule: local work is never lost). */
export class PendingWorkError extends Error {
  override name = 'PendingWorkError';

  constructor(readonly pending: number) {
    super(`${pending} operations have not been uploaded yet`);
  }
}

/** powersync_clear flags as disconnectAndClear builds them: bit 1 = clearLocal (local-only tables too); bit 2 = soft, unused. */
const CLEAR_LOCAL = 1;

/**
 * Spec 5.12 remote wipe and sign-out: deletes synced rows, the upload queue and every local-only table
 * (device, session, counters, PIN, the record of exported sync files). The app then forgets the database key, so the file cannot be read again.
 * Refuses while ops wait to upload unless the caller passes discardPending: true, which the app does only after the
 * user exported a sync file and confirmed, or for the owner's revoke + wipe (A6). After an export the app also passes
 * expectedPending, the number of ops in that file: any other non-zero count refuses, because an op written after the
 * export is not in the file.
 *
 * Does what db.disconnectAndClear({ clearLocal: true }) does (disconnect, `SELECT powersync_clear(1)` in a write
 * transaction, re-read the offline sync status), but counts ps_crud inside that same write transaction, so an op
 * written while sync shuts down is refused, not wiped. If that late check refuses, sync stays disconnected: the caller
 * reconnects once the user has dealt with the pending work.
 */
export async function wipeLocalData(
  db: AbstractPowerSyncDatabase,
  options: { discardPending?: boolean; expectedPending?: number } = {},
): Promise<void> {
  const discard = options.discardPending === true;
  const { expectedPending } = options;
  const keeps = (pending: number) => pending > 0 && (!discard || (expectedPending !== undefined && pending !== expectedPending));
  const queued = (await db.getUploadQueueStats()).count; // fast refusal, before touching the connection
  if (keeps(queued)) throw new PendingWorkError(queued);
  await db.disconnect();
  await db.writeTransaction(async (tx) => {
    const { pending } = await tx.get<{ pending: number }>('SELECT count(*) AS pending FROM ps_crud');
    if (keeps(pending)) throw new PendingWorkError(pending);
    await tx.execute('SELECT powersync_clear(?)', [CLEAR_LOCAL]);
  });
  await resetSyncStatus(db);
}

/**
 * disconnectAndClear's last step: re-reads powersync_offline_sync_status() so currentStatus stops reporting the
 * cleared data as synced. The SDK keeps resolveOfflineSyncStatus protected (every platform database has it, from
 * BasePowerSyncDatabase), so it is reached through a narrow structural type.
 */
async function resetSyncStatus(db: AbstractPowerSyncDatabase): Promise<void> {
  await (db as unknown as { resolveOfflineSyncStatus?: () => Promise<void> }).resolveOfflineSyncStatus?.();
}
