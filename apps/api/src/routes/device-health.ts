import { asc, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { devices, users, withTenant, type Db } from '@engaz/db';
import { STALE_DEVICE_DAYS } from '@engaz/domain';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';

export interface DeviceHealth {
  code: string;
  kind: string;
  displayName: string;
  lastSeenAt: string | null;
  /**
   * Never seen, or silent for more than STALE_DEVICE_DAYS (spec 5.12). Unlike the device's own isStale(null) = false
   * (its first login was online), the server marks a device it never heard from as stale: nothing says it ever worked.
   */
  stale: boolean;
}

const STALE_AFTER_MS = STALE_DEVICE_DAYS * 86_400_000;

/** Spec 5.12 + decision D9: the accountant and the owner see which active devices went quiet. Read-only, no ids. */
export function deviceHealthRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.get('/api/devices/health', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'devices.read');
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const rows = await tx
        .select({ code: devices.code, kind: devices.kind, displayName: users.displayName, lastSeenAt: devices.lastSeenAt })
        .from(devices)
        .innerJoin(users, eq(users.id, devices.userId))
        .where(isNull(devices.revokedAt))
        .orderBy(asc(devices.code));
      const now = Date.now();
      const list: DeviceHealth[] = rows.map((row) => ({
        code: row.code,
        kind: row.kind,
        displayName: row.displayName,
        lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
        stale: row.lastSeenAt === null || now - row.lastSeenAt.getTime() > STALE_AFTER_MS,
      }));
      return { devices: list };
    });
  });
}
