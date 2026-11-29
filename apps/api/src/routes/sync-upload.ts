import type { FastifyInstance } from 'fastify';
import type { Db } from '@alatif/db';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';
import { uploadBodySchema } from '../ingest/types';

export function syncUploadRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/upload', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const body = uploadBodySchema.parse(request.body);
    const device = await loadActiveDevice(deps.db, claims.company_id, body.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, body.ops);
  });
}
