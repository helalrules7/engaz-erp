import { describe, expect, it } from 'vitest';
import { deriveDeviceSyncKey } from './keys';
import { decryptSyncFile, encryptSyncFile, InvalidSyncFileError, readSyncFileHeader, type SyncFilePayload } from './sync-file';

const master = 'ab'.repeat(32);
const companyId = '00000000-0000-4000-8000-000000000001';
const deviceId = '0193a0c4-0000-7000-8000-0000000000d1';
const otherDevice = '0193a0c4-0000-7000-8000-0000000000d2';
const key = deriveDeviceSyncKey(master, companyId, deviceId);
const payload: SyncFilePayload = {
  v: 2,
  companyId,
  deviceId,
  exportedAt: '2026-11-29T10:00:00.000Z',
  ops: [{ op: 'PUT', table: 'payment_vouchers', id: '0193a0c4-0000-7000-8000-000000000001', data: { amount: '48600.00' } }],
};

describe('sync file v2', () => {
  it('round-trips the payload', () => {
    expect(decryptSyncFile(encryptSyncFile(payload, key), key)).toEqual(payload);
  });

  it('does not leak plaintext', () => {
    expect(encryptSyncFile(payload, key)).not.toContain('48600');
  });

  it('names the device in a cleartext header', () => {
    expect(readSyncFileHeader(encryptSyncFile(payload, key))).toEqual({ companyId, deviceId });
  });

  it('fails with another device key', () => {
    const file = encryptSyncFile(payload, key);
    expect(() => decryptSyncFile(file, deriveDeviceSyncKey(master, companyId, otherDevice))).toThrow(InvalidSyncFileError);
  });

  it('fails when the header is swapped to another device', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const swapped = JSON.stringify({ ...envelope, deviceId: otherDevice });
    expect(() => decryptSyncFile(swapped, key)).toThrow(InvalidSyncFileError);
    expect(() => decryptSyncFile(swapped, deriveDeviceSyncKey(master, companyId, otherDevice))).toThrow(InvalidSyncFileError);
  });

  it('fails when the ciphertext was tampered with', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const data = envelope.data!;
    const middle = Math.floor(data.length / 2);
    const flipped = data.slice(0, middle) + (data[middle] === '0' ? '1' : '0') + data.slice(middle + 1);
    expect(() => decryptSyncFile(JSON.stringify({ ...envelope, data: flipped }), key)).toThrow(InvalidSyncFileError);
  });

  it('rejects v1 files and malformed envelopes', () => {
    expect(() => readSyncFileHeader('{"v":1,"alg":"A256GCM","iv":"00","data":"00"}')).toThrow(InvalidSyncFileError);
    expect(() => readSyncFileHeader('garbage')).toThrow(InvalidSyncFileError);
    expect(() => readSyncFileHeader(JSON.stringify({ v: 2, alg: 'A256GCM', companyId, deviceId, iv: 'abcd', data: '00' }))).toThrow('12 bytes');
  });

  it('rejects a header whose companyId or deviceId is not a uuid', () => {
    const envelope = { v: 2, alg: 'A256GCM', companyId, deviceId, iv: '00'.repeat(12), data: '00' };
    expect(() => readSyncFileHeader(JSON.stringify({ ...envelope, deviceId: 'not-a-uuid' }))).toThrow(InvalidSyncFileError);
    expect(() => readSyncFileHeader(JSON.stringify({ ...envelope, companyId: 'x' }))).toThrow(InvalidSyncFileError);
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptSyncFile(payload, 'ab')).toThrow();
  });
});
