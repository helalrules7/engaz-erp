import { and, eq, sql } from 'drizzle-orm';
import { devices, type Tx } from '@engaz/db';
import { deviceCodeFor, newId, STALE_DEVICE_DAYS, type DeviceKind } from '@engaz/domain';

/**
 * Spec 5.12 / decision 17 (M1b T5-m1, one rule for both screens): an active device not heard from for more than
 * STALE_DEVICE_DAYS, or never heard from at all, shows as late.
 */
export function isSilent(lastSeenAt: Date | null, now: number): boolean {
  return lastSeenAt === null || now - lastSeenAt.getTime() > STALE_DEVICE_DAYS * 86_400_000;
}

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

/**
 * keys (D1, review I2): the masterKeyId behind the keys a session start hands out: the sync-file key at every login and
 * refresh, the escrow key too at a password login. The old-key check (scripts/master-keys.ts) reads them.
 */
export async function touchDevice(tx: Tx, deviceId: string, keys?: { fileKeyId: string; escrowKeyId?: string }): Promise<void> {
  await tx
    .update(devices)
    .set({ lastSeenAt: new Date(), ...keys })
    .where(eq(devices.id, deviceId));
}
