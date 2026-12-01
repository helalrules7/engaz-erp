import type { FastifyReply } from 'fastify';
import { withTenant, type Db } from '@engaz/db';
import { loadDevice, touchDevice } from '../devices';
import { loadUserProfile, principalFor } from '../principal';
import type { HoldAllReason, IngestContext } from './types';

export type DeviceContextResult =
  | { kind: 'ok'; context: IngestContext }
  | { kind: 'not_found' }
  | { kind: 'revoked'; wipe: boolean }
  | { kind: 'user_disabled' };

/**
 * Who wrote these ops: the device row, its user and that user's current role and scope (A15).
 * 'upload': the device itself is talking, so a revoked device or a disabled user is refused and told why.
 * 'import' (A6, C3, Ahmed's round-2 decision): a file from a device the owner revoked without wipe ('device_revoked') or from
 * a disabled user ('user_disabled') is still taken; every op is held under holdReason and the answer is 200. A device that
 * signed out normally (revoked_reason 'signed_out') is applied normally with its owner's permissions unless the user is
 * disabled. Only a wipe-requested (stolen) device is refused with 403.
 */
export async function loadIngestContext(db: Db, companyId: string, deviceId: string, mode: 'upload' | 'import' = 'upload'): Promise<DeviceContextResult> {
  return withTenant(db, companyId, async (tx): Promise<DeviceContextResult> => {
    const device = await loadDevice(tx, deviceId);
    if (!device) return { kind: 'not_found' };
    if (device.revokedAt && (mode === 'upload' || device.wipeRequested)) return { kind: 'revoked', wipe: device.wipeRequested };
    const profile = await loadUserProfile(tx, device.userId);
    if (!profile || (profile.disabled && mode === 'upload')) return { kind: 'user_disabled' };
    const ownerRevoked = device.revokedAt !== null && device.revokedReason !== 'signed_out';
    const holdReason: HoldAllReason | null = ownerRevoked ? 'device_revoked' : profile.disabled ? 'user_disabled' : null;
    if (mode === 'upload' && holdReason === null && device.revokedAt === null) await touchDevice(tx, device.id);
    return {
      kind: 'ok',
      context: { companyId, deviceId: device.id, deviceCode: device.code, principal: principalFor(profile, device.id), holdReason },
    };
  });
}

/** The caller's own device is refused: the app acts on these codes (A6 wipe, sign-out, unknown device). */
export function sendDeviceRefusal(reply: FastifyReply, result: Exclude<DeviceContextResult, { kind: 'ok' }>): FastifyReply {
  switch (result.kind) {
    case 'not_found':
      return reply.code(403).send({ error: 'device_not_found' });
    case 'revoked':
      return reply.code(403).send({ error: 'device_revoked', wipe: result.wipe });
    case 'user_disabled':
      return reply.code(403).send({ error: 'user_disabled' });
  }
}

/**
 * The device that made an imported file is refused (review I1). Its own codes, never the caller's: an importer whose app
 * read `device_revoked {wipe: true}` here would wipe itself, pending work included. In 'import' mode 'revoked' means
 * revoked with wipe, and 'user_disabled' means the device's user is missing (a disabled user's file is held, not refused).
 */
export function sendSourceRefusal(reply: FastifyReply, result: Exclude<DeviceContextResult, { kind: 'ok' }>): FastifyReply {
  switch (result.kind) {
    case 'not_found':
      return reply.code(403).send({ error: 'source_device_not_found' });
    case 'revoked':
      return reply.code(403).send({ error: 'source_device_revoked' });
    case 'user_disabled':
      return reply.code(403).send({ error: 'source_user_missing' });
  }
}

/** Never a real user: an unknown device's ops are all held, so no permission check ever reads this principal. */
const NO_USER = '00000000-0000-0000-0000-000000000000';

/**
 * M1c (restore plan): a file whose device this server does not know, for example after the server came back from a
 * backup older than the device. The file opened with that device's own key, so a device of this server made it.
 * Nothing in it applies: every op is held as device_unknown for the accountant (spec 5.5: a device's data is never
 * refused). No device code is known, so a held voucher row keeps no number; sync_quarantine keeps each op as it came.
 */
export function unknownDeviceContext(companyId: string, deviceId: string): IngestContext {
  return {
    companyId,
    deviceId,
    deviceCode: '',
    principal: { userId: NO_USER, companyId, deviceId, role: 'auditor', projectIds: [], approvalLimit: '0.00' },
    holdReason: 'device_unknown',
  };
}
