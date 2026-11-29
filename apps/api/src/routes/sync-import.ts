import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { decryptSyncFile, deriveDeviceSyncKey, readSyncFileHeader, type SyncFileHeader, type SyncFilePayload } from '@engaz/sync';
import { requireAuth } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';

const bodySchema = z.object({ file: z.string().min(1) });

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    // The importing device itself must still be active: the token's device_id claim binds the caller to it.
    const importer = await loadActiveDevice(deps.db, claims.company_id, claims.device_id);
    if (!importer || importer.userId !== claims.sub) return reply.code(403).send({ error: 'device_not_active' });
    let header: SyncFileHeader;
    try {
      header = readSyncFileHeader(file);
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    if (header.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, header.companyId, header.deviceId));
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    const device = await loadActiveDevice(deps.db, claims.company_id, header.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    // ingestOps validates each op on its own and quarantines bad ones (never rejects the whole file).
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, payload.ops);
  });
}
