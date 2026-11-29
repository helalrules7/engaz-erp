import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@alatif/db';
import { decryptSyncFile, type SyncFilePayload } from '@alatif/sync';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';

const bodySchema = z.object({ file: z.string().min(1) });

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deps.cfg.syncFileKeyHex);
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    if (payload.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    const device = await loadActiveDevice(deps.db, claims.company_id, payload.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    // ingestOps validates each op on its own and quarantines bad ones (never rejects the whole file).
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, payload.ops);
  });
}
