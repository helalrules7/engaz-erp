import { describe, expect, it } from 'vitest';
import { decryptSyncFile, encryptSyncFile, type SyncFilePayload } from './sync-file';

const key = 'ab'.repeat(32);
const payload: SyncFilePayload = {
  v: 1,
  companyId: '00000000-0000-4000-8000-000000000001',
  deviceId: '0193a0c4-0000-7000-8000-0000000000d1',
  exportedAt: '2026-11-29T10:00:00.000Z',
  ops: [{ op: 'PUT', table: 'payment_vouchers', id: '0193a0c4-0000-7000-8000-000000000001', data: { amount: '48600.00' } }],
};

describe('sync file', () => {
  it('round-trips the payload', () => {
    expect(decryptSyncFile(encryptSyncFile(payload, key), key)).toEqual(payload);
  });

  it('does not leak plaintext', () => {
    expect(encryptSyncFile(payload, key)).not.toContain('48600');
  });

  it('fails with the wrong key', () => {
    expect(() => decryptSyncFile(encryptSyncFile(payload, key), 'cd'.repeat(32))).toThrow();
  });

  it('fails when the file was tampered with', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const data = envelope.data!;
    const tampered = { ...envelope, data: (data[0] === '0' ? '1' : '0') + data.slice(1) };
    expect(() => decryptSyncFile(JSON.stringify(tampered), key)).toThrow();
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptSyncFile(payload, 'ab')).toThrow();
  });
});
