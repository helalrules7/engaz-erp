import { describe, expect, it } from 'vitest';
import { deviceView } from './device-view';

const at = '2026-11-20T09:00:00.000Z';
const active = { revokedAt: null, revokedReason: null, wipeRequested: false };
const stopped = { revokedAt: at, revokedReason: 'admin', wipeRequested: false };
const wiped = { revokedAt: at, revokedReason: 'admin', wipeRequested: true };
const signedOut = { revokedAt: at, revokedReason: 'signed_out', wipeRequested: false };

describe('device row on the owner devices screen (spec 5.12)', () => {
  it('lets the owner stop or revoke + wipe an active device, except the one in use', () => {
    expect(deviceView(active, false)).toEqual({ status: 'devices.active', tone: 'ok', canStop: true, canRevokeWipe: true });
    expect(deviceView(active, true)).toEqual({ status: 'devices.active', tone: 'ok', canStop: false, canRevokeWipe: false });
  });

  it('keeps revoke + wipe for a stopped device (final review M3) and no button once the wipe is asked', () => {
    expect(deviceView(stopped, false)).toEqual({ status: 'devices.revoked', tone: 'danger', canStop: false, canRevokeWipe: true });
    expect(deviceView(wiped, false)).toEqual({ status: 'devices.wiped', tone: 'danger', canStop: false, canRevokeWipe: false });
  });

  it('shows a signed-out device as signed out with no button, so its sync files keep applying (review m12, A7)', () => {
    expect(deviceView(signedOut, false)).toEqual({ status: 'devices.signedOut', tone: 'done', canStop: false, canRevokeWipe: false });
  });
});
