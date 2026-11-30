import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromHex, toHex } from './hex';

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Per-device sync-file key = HKDF-SHA256(master, salt "engaz-sync-file-v2", info "<company>:<device>").
 * The server keeps only the master key and re-derives this on import; a leaked device key forges files for that device only.
 */
function deriveDeviceKey(masterKeyHex: string, salt: string, companyId: string, deviceId: string): string {
  const master = fromHex(masterKeyHex);
  if (master.length !== 32) throw new Error('Sync file master key must be 32 bytes');
  if (!UUID.test(companyId) || !UUID.test(deviceId)) throw new Error('companyId and deviceId must be lowercase UUIDs');
  return toHex(hkdf(sha256, master, encoder.encode(salt), encoder.encode(`${companyId}:${deviceId}`), 32));
}

export function deriveDeviceSyncKey(masterKeyHex: string, companyId: string, deviceId: string): string {
  return deriveDeviceKey(masterKeyHex, 'engaz-sync-file-v2', companyId, deviceId);
}

/**
 * A5 + C2: the key behind the second copy of a web device's database key. Derived like the sync-file key under its
 * own salt, so the server stores nothing new; it is handed out only in a password-login response for that device.
 */
export function deriveDeviceEscrowKey(masterKeyHex: string, companyId: string, deviceId: string): string {
  return deriveDeviceKey(masterKeyHex, 'engaz-db-escrow-v1', companyId, deviceId);
}
