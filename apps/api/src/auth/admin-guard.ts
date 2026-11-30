import type { FastifyRequest } from 'fastify';
import { withTenant, type Db } from '@engaz/db';
import { can, type Permission } from '@engaz/domain';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { loadUserProfile } from '../principal';
import { requireAuth } from './guard';
import type { AccessClaims } from './tokens';

/**
 * Admin routes trust the server's current view, not the token's (review M3): a revoked device, a disabled user or a
 * demoted owner loses admin power at once instead of when the 15-minute token runs out. The returned role is current.
 */
export async function requireAdmin(db: Db, request: FastifyRequest, cfg: ApiConfig, permission: Permission): Promise<AccessClaims> {
  const claims = await requireAuth(request, cfg);
  const role = await withTenant(db, claims.company_id, async (tx) => {
    const device = await loadDevice(tx, claims.device_id);
    if (!device || device.revokedAt || device.userId !== claims.sub) throw new HttpError(403, 'forbidden');
    const profile = await loadUserProfile(tx, claims.sub);
    if (!profile || profile.disabled) throw new HttpError(403, 'forbidden');
    return profile.role;
  });
  if (!can(role, permission)) throw new HttpError(403, 'forbidden');
  return { ...claims, role };
}
