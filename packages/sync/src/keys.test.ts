import { describe, expect, it } from 'vitest';
import { deriveDeviceEscrowKey, deriveDeviceSyncKey } from './keys';

const master = 'ab'.repeat(32);
const company = '00000000-0000-4000-8000-000000000001';
const device = '0193a0c4-0000-7000-8000-0000000000d1';

describe('deriveDeviceSyncKey', () => {
  it('derives a stable 32-byte key per device (golden value pins the derivation)', () => {
    const key = deriveDeviceSyncKey(master, company, device);
    expect(key).toBe('283a8f46048811ed184e89c92650a3ff4b53eaddf9b42aa11e6e40454e6683b4');
    expect(deriveDeviceSyncKey(master, company, '0193a0c4-0000-7000-8000-0000000000d2')).not.toBe(key);
    expect(deriveDeviceSyncKey(master, '00000000-0000-4000-8000-000000000002', device)).not.toBe(key);
    expect(deriveDeviceSyncKey('cd'.repeat(32), company, device)).not.toBe(key);
  });

  it('rejects a short master key and ids that are not lowercase UUIDs', () => {
    expect(() => deriveDeviceSyncKey('ab', company, device)).toThrow();
    expect(() => deriveDeviceSyncKey(master, 'not-a-uuid', device)).toThrow();
    expect(() => deriveDeviceSyncKey(master, company, device.toUpperCase())).toThrow();
  });
});

describe('deriveDeviceEscrowKey (A5, C2)', () => {
  it('derives a stable per-device escrow key that differs from the sync-file key (golden value)', () => {
    const escrow = deriveDeviceEscrowKey(master, company, device);
    expect(escrow).toBe('d7ec705ae2b267d878aa16eda8dad290bee73561a3caa2088d5c1ec32b567e08');
    expect(escrow).not.toBe(deriveDeviceSyncKey(master, company, device));
    expect(deriveDeviceEscrowKey(master, company, '0193a0c4-0000-7000-8000-0000000000d2')).not.toBe(escrow);
    expect(() => deriveDeviceEscrowKey(master, company, device.toUpperCase())).toThrow();
  });
});
