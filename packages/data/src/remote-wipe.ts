import type { AbstractPowerSyncDatabase } from '@powersync/common';
import type { ApiClient } from './api-client';
import { getLocalDevice } from './device';
import { getSession, normalizeApiUrl } from './session';

export interface RemoteWipeCheckOptions {
  db: AbstractPowerSyncDatabase;
  api: ApiClient;
  /** The server this build talks to; a session of another server is never sent there. */
  apiUrl: string;
}

/**
 * Reviews I3 and R2: a stolen phone must wipe even if nobody unlocks it. On native the database opens before the PIN
 * (the key is in the keystore), so one call asks the server about this device while the PIN screen shows. It is the
 * non-rotating POST /api/auth/device-status, so it never spends the refresh token and never counts as reuse. true only
 * for revoked with wipe; every other answer (active, revoked without wipe, 401, 429, 5xx, offline, timeout) is false
 * and changes nothing.
 */
export async function checkRemoteWipe(options: RemoteWipeCheckOptions): Promise<boolean> {
  const [session, device] = await Promise.all([getSession(options.db), getLocalDevice(options.db)]);
  if (!session || !device || normalizeApiUrl(session.apiUrl) !== normalizeApiUrl(options.apiUrl)) return false;
  try {
    const status = await options.api.deviceStatus(session.refreshToken, device.deviceId);
    return status?.revoked === true && status.wipe === true;
  } catch {
    return false;
  }
}
