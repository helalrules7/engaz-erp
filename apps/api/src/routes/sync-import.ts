import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { can } from '@engaz/domain';
import {
  decryptSyncFile,
  deriveDeviceSyncKey,
  InvalidSyncFileError,
  readSyncFileHeader,
  type SyncFileHeader,
  type SyncFilePayload,
} from '@engaz/sync';
import { requireAuth } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadIngestContext, sendDeviceRefusal, sendSourceRefusal, unknownDeviceContext } from '../ingest/context';
import { ingestOps } from '../ingest/ingest';

const bodySchema = z.object({ file: z.string().min(1) });

/** R-M6 + D1: a file exported before the master key rotated was sealed with the device's key from a previous master. */
function decryptWithKnownKeys(file: string, header: SyncFileHeader, cfg: ApiConfig): SyncFilePayload {
  let refusal: unknown;
  for (const master of [cfg.syncFileKeyHex, ...cfg.previousSyncFileKeysHex]) {
    try {
      return decryptSyncFile(file, deriveDeviceSyncKey(master, header.companyId, header.deviceId));
    } catch (error) {
      if (!(error instanceof InvalidSyncFileError)) throw error;
      refusal = error;
    }
  }
  throw refusal;
}

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    const importer = await loadIngestContext(deps.db, claims.company_id, claims.device_id);
    if (importer.kind !== 'ok') return sendDeviceRefusal(reply, importer);
    if (importer.context.principal.userId !== claims.sub) return reply.code(403).send({ error: 'device_mismatch' });
    if (!can(importer.context.principal.role, 'sync.import')) return reply.code(403).send({ error: 'forbidden' });

    let header: SyncFileHeader;
    try {
      header = readSyncFileHeader(file);
    } catch (error) {
      if (error instanceof InvalidSyncFileError) return reply.code(400).send({ error: 'invalid_sync_file' });
      throw error;
    }
    if (header.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    let payload: SyncFilePayload;
    try {
      payload = decryptWithKnownKeys(file, header, deps.cfg);
    } catch (error) {
      if (error instanceof InvalidSyncFileError) return reply.code(400).send({ error: 'invalid_sync_file' });
      throw error;
    }
    // The ops belong to the device that made the file, with its user's permissions (A13). A revoked-without-wipe
    // device or a disabled user still gets its file stored, every op held; a signed-out device is applied normally (A6, A7).
    const author = await loadIngestContext(deps.db, claims.company_id, header.deviceId, 'import');
    // M1c (restore plan): a device this server no longer knows. Its own key opened the file, so every op is kept, held.
    if (author.kind === 'not_found') {
      return ingestOps(deps.db, unknownDeviceContext(claims.company_id, header.deviceId), payload.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
    }
    if (author.kind !== 'ok') return sendSourceRefusal(reply, author);
    return ingestOps(deps.db, author.context, payload.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
  });
}
