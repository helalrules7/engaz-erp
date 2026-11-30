import type { AbstractPowerSyncDatabase } from '@powersync/common';
import type { ApiClient } from './api-client';
import { getSession, normalizeApiUrl } from './session';
import { createTokenManager, type RefreshLock } from './token-manager';

export interface RemoteWipeCheckOptions {
  db: AbstractPowerSyncDatabase;
  api: ApiClient;
  /** The server this build talks to; a session of another server is never sent there. */
  apiUrl: string;
  /** Native: the lock its token managers use, so the refresh after the PIN sends the token this one rotated. */
  lock?: RefreshLock;
}

/**
 * Review I3: a stolen phone must wipe even if nobody unlocks it. On native the database opens before the PIN (the key is
 * in the keystore), so one refresh asks the server about this device while the PIN screen shows. true only for the
 * owner's revoke + wipe (403 device_revoked, wipe true). Every other answer (offline, timeout, 401, 429, 5xx, revoked
 * without wipe, disabled user, unknown device) is false and changes nothing: the PIN screen goes on, and the token
 * manager deals with it after unlock, as before. A successful refresh is stored like any other.
 */
export async function checkRemoteWipe(options: RemoteWipeCheckOptions): Promise<boolean> {
  const session = await getSession(options.db);
  if (!session || normalizeApiUrl(session.apiUrl) !== normalizeApiUrl(options.apiUrl)) return false;
  let wipe = false;
  const probe = createTokenManager({
    db: options.db,
    api: options.api,
    ...(options.lock ? { lock: options.lock } : {}),
    onAuthFailure: (failure) => {
      wipe = failure.kind === 'device_revoked' && failure.wipe;
    },
  });
  await probe.getAccessToken().catch(() => undefined);
  return wipe;
}
