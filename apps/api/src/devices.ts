import { and, eq, isNull, sql } from 'drizzle-orm';
import { devices, withTenant, type Db } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';

export interface ActiveDevice {
  id: string;
  code: string;
  companyId: string;
}

export async function registerDevice(db: Db, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<ActiveDevice> {
  return withTenant(db, input.companyId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.companyId} || ':' || ${input.kind}))`);
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(devices)
      .where(and(eq(devices.companyId, input.companyId), eq(devices.kind, input.kind)));
    const code = deviceCodeFor(input.kind, (rows[0]?.count ?? 0) + 1);
    const id = newId();
    await tx.insert(devices).values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code });
    return { id, code, companyId: input.companyId };
  });
}

export async function loadActiveDevice(db: Db, companyId: string, deviceId: string): Promise<ActiveDevice | null> {
  return withTenant(db, companyId, async (tx) => {
    const rows = await tx
      .select({ id: devices.id, code: devices.code, companyId: devices.companyId })
      .from(devices)
      .where(and(eq(devices.id, deviceId), isNull(devices.revokedAt)))
      .limit(1);
    return rows[0] ?? null;
  });
}
