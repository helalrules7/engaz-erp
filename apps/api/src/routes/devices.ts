import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { deriveDeviceSyncKey } from '@engaz/sync';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { registerDevice } from '../devices';

const bodySchema = z.object({ kind: z.enum(['desktop', 'web', 'mobile']) });

export function devicesRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/devices/register', async (request) => {
    const claims = await requireAuth(request, deps.cfg);
    const { kind } = bodySchema.parse(request.body);
    const device = await registerDevice(deps.db, { companyId: claims.company_id, userId: claims.sub, kind });
    return {
      deviceId: device.id,
      code: device.code,
      companyId: device.companyId,
      syncFileKeyHex: deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, device.companyId, device.id),
    };
  });
}
