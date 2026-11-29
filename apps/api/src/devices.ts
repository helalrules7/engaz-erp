import { and, eq, sql } from 'drizzle-orm';
import { devices, withTenant, type Db, type Tx } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';

export interface DeviceRecord {
  id: string;
  companyId: string;
  userId: string;
  kind: DeviceKind;
  code: string;
  revokedAt: Date | null;
  /** 'admin' or 'signed_out' (A7); null while the device is active. */
  revokedReason: string | null;
  wipeRequested: boolean;
}

/** New devices join without approval (decision 16) and get the next code of their kind; codes are never reused. */
export async function registerDevice(tx: Tx, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<DeviceRecord> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.companyId} || ':' || ${input.kind}))`);
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(devices)
    .where(and(eq(devices.companyId, input.companyId), eq(devices.kind, input.kind)));
  const code = deviceCodeFor(input.kind, (rows[0]?.count ?? 0) + 1);
  const id = newId();
  await tx.insert(devices).values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code });
  return { id, companyId: input.companyId, userId: input.userId, kind: input.kind, code, revokedAt: null, revokedReason: null, wipeRequested: false };
}

export async function loadDevice(tx: Tx, deviceId: string): Promise<DeviceRecord | null> {
  const [row] = await tx.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    companyId: row.companyId,
    userId: row.userId,
    kind: row.kind as DeviceKind,
    code: row.code,
    revokedAt: row.revokedAt,
    revokedReason: row.revokedReason,
    wipeRequested: row.wipeRequestedAt !== null,
  };
}

export async function touchDevice(tx: Tx, deviceId: string): Promise<void> {
  await tx.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, deviceId));
}

/** Upload and import still use this until Task 11 replaces it with loadIngestContext. */
export async function loadActiveDevice(db: Db, companyId: string, deviceId: string): Promise<DeviceRecord | null> {
  return withTenant(db, companyId, async (tx) => {
    const device = await loadDevice(tx, deviceId);
    return device && !device.revokedAt ? device : null;
  });
}
