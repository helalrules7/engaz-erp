import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { devices, refreshSessions, users, withTenant, type Db } from '@engaz/db';
import { STALE_DEVICE_DAYS } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';

const idParams = z.object({ id: z.uuid() });
const revokeBody = z.object({ wipe: z.boolean() });
/** Spec 5.12 / decision 17: a device silent this long is flagged for the user and the accountant (the screen is M1b). */
const STALE_AFTER_MS = STALE_DEVICE_DAYS * 86_400_000;

export interface AdminDevice {
  id: string;
  code: string;
  kind: string;
  userId: string;
  displayName: string;
  revokedAt: string | null;
  revokedReason: string | null;
  wipeRequested: boolean;
  lastSeenAt: string | null;
  /** Active and not seen for more than 7 days (review M16). */
  stale: boolean;
}

export function adminDeviceRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.get('/api/admin/devices', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'devices.manage');
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const rows = await tx
        .select({
          id: devices.id,
          code: devices.code,
          kind: devices.kind,
          userId: devices.userId,
          displayName: users.displayName,
          revokedAt: devices.revokedAt,
          revokedReason: devices.revokedReason,
          wipeRequestedAt: devices.wipeRequestedAt,
          lastSeenAt: devices.lastSeenAt,
        })
        .from(devices)
        .innerJoin(users, eq(users.id, devices.userId))
        .orderBy(devices.code);
      const now = Date.now();
      const list: AdminDevice[] = rows.map((row) => ({
        id: row.id,
        code: row.code,
        kind: row.kind,
        userId: row.userId,
        displayName: row.displayName,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        revokedReason: row.revokedReason,
        wipeRequested: row.wipeRequestedAt !== null,
        lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
        stale: row.revokedAt === null && (row.lastSeenAt === null || now - row.lastSeenAt.getTime() > STALE_AFTER_MS),
      }));
      return { devices: list };
    });
  });

  /** A6: revoke stops refresh, upload and import at once; PowerSync stops when the current token expires (<= 15 min). */
  app.post('/api/admin/devices/:id/revoke', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'devices.manage');
    const { id } = idParams.parse(request.params);
    const { wipe } = revokeBody.parse(request.body);
    // The owner signs out on this device, or revokes it from another one; revoking the caller's own device locks them out.
    if (id === claims.device_id) throw new HttpError(409, 'current_device');
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const device = await loadDevice(tx, id);
      if (!device) throw new HttpError(404, 'device_not_found');
      const now = new Date();
      await tx
        .update(devices)
        .set({ revokedAt: device.revokedAt ?? now, revokedReason: 'admin', ...(wipe ? { wipeRequestedAt: now } : {}) })
        .where(eq(devices.id, id));
      await tx
        .update(refreshSessions)
        .set({ revokedAt: now, revokedReason: 'device_revoked' })
        .where(and(eq(refreshSessions.deviceId, id), isNull(refreshSessions.revokedAt)));
      const wiping = wipe || device.wipeRequested;
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'device.revoke',
        tableName: 'devices',
        rowId: id,
        before: { revoked: device.revokedAt !== null, wipe: device.wipeRequested },
        after: { revoked: true, wipe: wiping },
      });
      return { revoked: true, wipe: wiping };
    });
  });
}
