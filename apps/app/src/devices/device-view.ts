import type { AdminDevice } from '@engaz/data';
import type { MessageKey } from '@engaz/i18n';
import type { StatusTone } from '@engaz/ui/tokens';

export interface DeviceView {
  status: MessageKey;
  tone: StatusTone;
  canStop: boolean;
  canRevokeWipe: boolean;
}

/**
 * One row of the owner's devices screen (spec 5.12). The device in use gets no button (the server answers
 * current_device). Final review M3: a stopped device that later turns out to be stolen can still get revoke + wipe.
 * Review m12 (owner, round 2): a device whose user signed out (revoked_reason 'signed_out') says so and gets no button.
 * Revoke + wipe would rewrite the reason to 'admin', and its later sync files would be held instead of applied (A7).
 * An owner who distrusts that user's files disables the user, which holds them.
 */
export function deviceView(device: Pick<AdminDevice, 'revokedAt' | 'revokedReason' | 'wipeRequested'>, thisDevice: boolean): DeviceView {
  if (device.revokedAt === null) return { status: 'devices.active', tone: 'ok', canStop: !thisDevice, canRevokeWipe: !thisDevice };
  if (device.wipeRequested) return { status: 'devices.wiped', tone: 'danger', canStop: false, canRevokeWipe: false };
  if (device.revokedReason === 'signed_out') return { status: 'devices.signedOut', tone: 'done', canStop: false, canRevokeWipe: false };
  return { status: 'devices.revoked', tone: 'danger', canStop: false, canRevokeWipe: !thisDevice };
}
