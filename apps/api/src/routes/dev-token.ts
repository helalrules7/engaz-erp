import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTenant, type Db } from '@engaz/db';
import { issueAccessToken } from '../auth/tokens';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { loadUserProfile } from '../principal';

const bodySchema = z.object({ companyId: z.uuid(), deviceId: z.uuid() });

function secretMatches(provided: unknown, expected: string | undefined): boolean {
  if (typeof provided !== 'string' || expected === undefined) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Dev tooling only: an access token for an existing, active device with its real role. Registered only when cfg.devRoutes is set. */
export function devTokenRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/dev/token', async (request) => {
    if (!secretMatches(request.headers['x-dev-secret'], deps.cfg.devRoutes?.secret)) throw new HttpError(401, 'dev_secret_required');
    const { companyId, deviceId } = bodySchema.parse(request.body);
    return withTenant(deps.db, companyId, async (tx) => {
      const device = await loadDevice(tx, deviceId);
      if (!device || device.revokedAt) throw new HttpError(404, 'device_not_found');
      const profile = await loadUserProfile(tx, device.userId);
      if (!profile || profile.disabled) throw new HttpError(404, 'device_not_found');
      const { token } = await issueAccessToken(deps.cfg, {
        sub: profile.id,
        company_id: companyId,
        device_id: device.id,
        role: profile.role,
        project_ids: profile.projectIds,
      });
      return { token };
    });
  });
}
