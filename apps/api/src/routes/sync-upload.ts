import type { FastifyInstance } from 'fastify';
import type { Db } from '@engaz/db';
import { requireAuth } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadIngestContext, sendDeviceRefusal } from '../ingest/context';
import { ingestOps } from '../ingest/ingest';
import { uploadBodySchema } from '../ingest/types';

export function syncUploadRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/upload', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const body = uploadBodySchema.parse(request.body);
    // M0 report task 2.5: a token speaks for one device only.
    if (body.deviceId !== claims.device_id) return reply.code(403).send({ error: 'device_mismatch' });
    const result = await loadIngestContext(deps.db, claims.company_id, body.deviceId);
    if (result.kind !== 'ok') return sendDeviceRefusal(reply, result);
    if (result.context.principal.userId !== claims.sub) return reply.code(403).send({ error: 'device_mismatch' });
    return ingestOps(deps.db, result.context, body.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
  });
}
