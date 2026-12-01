import { createHash } from 'node:crypto';

/**
 * D1 (review I2): a short, stable name of a master key (SYNC_FILE_KEY_HEX or one of SYNC_FILE_KEY_PREVIOUS_HEX), never
 * the key: the first 16 hex characters of SHA-256 over "engaz-master-key-id-v1:" and the key in lowercase. The device
 * rows record it, and infra/server/master-key.sh computes the same id from the env file, so an operator names a key by it.
 */
export function masterKeyId(masterKeyHex: string): string {
  return createHash('sha256').update(`engaz-master-key-id-v1:${masterKeyHex.toLowerCase()}`).digest('hex').slice(0, 16);
}
