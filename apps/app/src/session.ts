import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { AlatifConnector, createApiClient, getLocalDevice, saveLocalDevice, type LocalDevice } from '@alatif/data';
import { DEV_COMPANY_ID } from '@alatif/domain';
import { API_URL, DEV_SECRET, DEVICE_KIND, POWERSYNC_URL } from './config';

const api = createApiClient(API_URL, { devSecret: DEV_SECRET });

/** M0 login: one fixed dev user per platform. The first run must be online; later runs work offline. */
export async function startSession(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const userId = `spike-${DEVICE_KIND}`;
  let device = await getLocalDevice(db);
  if (!device) {
    const token = await api.devToken(userId, DEV_COMPANY_ID);
    const registration = await api.registerDevice(token, DEVICE_KIND);
    device = {
      deviceId: registration.deviceId,
      deviceCode: registration.code,
      companyId: registration.companyId,
      userId,
      syncFileKeyHex: registration.syncFileKeyHex,
    };
    await saveLocalDevice(db, device);
  }
  const deviceId = device.deviceId;
  const connector = new AlatifConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => api.devToken(userId, DEV_COMPANY_ID),
    getDeviceId: async () => deviceId,
  });
  // Keeps retrying in the background while offline; never blocks the UI.
  void db.connect(connector);
  return device;
}
