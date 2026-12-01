import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { devices, refreshSessions, userCredentials, withAppRole, withTenant, type Db, type RefreshRevokeReason, type Tx } from '@engaz/db';
import { newId, type DeviceKind } from '@engaz/domain';
import { deriveDeviceEscrowKey, deriveDeviceSyncKey } from '@engaz/sync';
import { writeAudit } from '../audit';
import type { ApiConfig } from '../config';
import { loadDevice, registerDevice, touchDevice, type DeviceRecord } from '../devices';
import { masterKeyId } from '../master-keys';
import { loadUserProfile, publicUser, type PublicUser, type UserProfile } from '../principal';
import { argon2Gate } from './argon2-gate';
import { verifyDummyPassword, verifyPassword } from './passwords';
import { hashRefreshToken, issueAccessToken, newRefreshToken } from './tokens';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
/** Review I4: a rotated refresh token used again within this window is a retry (lost response, second tab), not theft. */
export const REFRESH_RETRY_GRACE_MS = 60_000;

export type { RefreshRevokeReason };

export type DeviceStatusOutcome = { kind: 'unknown' } | { kind: 'active' } | { kind: 'revoked'; wipe: boolean };

export interface SessionTokens {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

/** A5 + C2: what unwraps the escrow copy of a device's database key (web; the desktop from M1c). Only a password login hands it out. */
export interface EscrowKeys {
  dbKeyEscrowHex: string;
  /** R-M6 + D1: one per SYNC_FILE_KEY_PREVIOUS_HEX entry, newest first, for a copy wrapped before a rotation; absent when that list is empty. */
  dbKeyEscrowPreviousHex?: string[];
}

export interface LoginResult extends SessionTokens, EscrowKeys {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
}

export type LoginOutcome =
  | { kind: 'ok'; result: LoginResult }
  | { kind: 'invalid' }
  | { kind: 'locked'; retryAfterSeconds: number }
  // The escrow keys only without wipe: the password is proven, so the user can still open and export the local work (C2, C3).
  | { kind: 'device_revoked'; wipe: boolean; escrow?: EscrowKeys }
  // R-M4: the account is disabled; the escrow keys let the user open and export the local work of their own device.
  | { kind: 'user_disabled'; escrow: EscrowKeys }
  | { kind: 'device_unknown' };

export type RefreshOutcome =
  // D1 (review I2): the current sync-file key at every refresh, so the device seals its exports with the current master
  // soon after a rotation. Never an escrow key: that one stays behind a password login (A5).
  | { kind: 'ok'; result: SessionTokens & { user: PublicUser; syncFileKeyHex: string } }
  | { kind: 'invalid' }
  | { kind: 'device_revoked'; wipe: boolean }
  | { kind: 'user_disabled' };

type RefreshSession = typeof refreshSessions.$inferSelect;

/**
 * escrow: true when the answer hands out the escrow keys too (a password login), false for a refresh (the sync-file key
 * only). D1 (review I2, Task 6 fix round 1): the NEW session row records the master behind them. The device row takes
 * them only when the device presents this session's token (refresh), so an answer lost on its way never moves it.
 */
async function startSession(
  tx: Tx,
  cfg: ApiConfig,
  profile: UserProfile,
  deviceId: string,
  now: Date,
  escrow: boolean,
): Promise<{ sessionId: string; tokens: SessionTokens }> {
  const sessionId = newId();
  const refreshToken = newRefreshToken();
  const refreshExpiresAt = new Date(now.getTime() + cfg.refreshTokenTtlDays * 86_400_000);
  const keyId = masterKeyId(cfg.syncFileKeyHex);
  await tx.insert(refreshSessions).values({
    id: sessionId,
    companyId: profile.companyId,
    userId: profile.id,
    deviceId,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: refreshExpiresAt,
    fileKeyId: keyId,
    escrowKeyId: escrow ? keyId : null,
  });
  const access = await issueAccessToken(
    cfg,
    { sub: profile.id, company_id: profile.companyId, device_id: deviceId, role: profile.role, project_ids: profile.projectIds },
    now,
  );
  return {
    sessionId,
    tokens: { accessToken: access.token, accessExpiresAt: access.expiresAt.toISOString(), refreshToken, refreshExpiresAt: refreshExpiresAt.toISOString() },
  };
}

async function revokeDeviceSessions(tx: Tx, deviceId: string, now: Date, reason: RefreshRevokeReason): Promise<void> {
  await tx
    .update(refreshSessions)
    .set({ revokedAt: now, revokedReason: reason })
    .where(and(eq(refreshSessions.deviceId, deviceId), isNull(refreshSessions.revokedAt)));
}

/** Serializes refresh, theft sweeps and logout of one device, so a session minted meanwhile cannot slip past a sweep. */
async function lockDevice(tx: Tx, deviceId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('refresh:' || ${deviceId}))`);
}

/** Two holders of one refresh chain: end every session of the device and leave an audit row. */
async function revokeForReuse(tx: Tx, session: RefreshSession, now: Date): Promise<void> {
  await revokeDeviceSessions(tx, session.deviceId, now, 'reuse');
  await writeAudit(tx, {
    companyId: session.companyId,
    userId: session.userId,
    deviceId: session.deviceId,
    action: 'auth.refresh_reuse',
    tableName: 'devices',
    rowId: session.deviceId,
  });
}

function retryAfterSeconds(lockedUntil: Date, now: Date): number {
  return Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000);
}

function escrowKeys(cfg: ApiConfig, companyId: string, deviceId: string): EscrowKeys {
  const dbKeyEscrowHex = deriveDeviceEscrowKey(cfg.syncFileKeyHex, companyId, deviceId);
  if (cfg.previousSyncFileKeysHex.length === 0) return { dbKeyEscrowHex };
  return { dbKeyEscrowHex, dbKeyEscrowPreviousHex: cfg.previousSyncFileKeysHex.map((previous) => deriveDeviceEscrowKey(previous, companyId, deviceId)) };
}

export async function login(
  db: Db,
  cfg: ApiConfig,
  input: { identifier: string; password: string; kind: DeviceKind; deviceId?: string },
  now: Date = new Date(),
): Promise<LoginOutcome> {
  const found = await withAppRole(db, async (tx) => {
    const result = await tx.execute<{ user_id: string; company_id: string }>(sql`select * from engaz_login_lookup(${input.identifier})`);
    return result.rows[0] ?? null;
  });
  if (!found) {
    await argon2Gate.run(() => verifyDummyPassword(input.password));
    return { kind: 'invalid' };
  }
  // Review M6: a short read, then argon2 with no transaction open, so a burst of logins cannot hold the whole pool.
  const { credential, profile } = await withTenant(db, found.company_id, async (tx) => {
    const [row] = await tx.select().from(userCredentials).where(eq(userCredentials.userId, found.user_id)).limit(1);
    return { credential: row ?? null, profile: await loadUserProfile(tx, found.user_id) };
  });
  // Review R-M4: a disabled user who names a device may still prove the password below, to open and export local work.
  if (!credential || !profile || (profile.disabled && !input.deviceId)) {
    await argon2Gate.run(() => verifyDummyPassword(input.password));
    return { kind: 'invalid' };
  }
  if (credential.lockedUntil && credential.lockedUntil > now) {
    return { kind: 'locked', retryAfterSeconds: retryAfterSeconds(credential.lockedUntil, now) };
  }
  // The gate may answer 503 busy, and an argon2 fault propagates as a 5xx: neither reaches the failed-attempt counter below.
  const passwordOk = await argon2Gate.run(() => verifyPassword(credential.passwordHash, input.password));

  return withTenant(db, found.company_id, async (tx): Promise<LoginOutcome> => {
    if (!passwordOk) {
      // Review I5: one atomic UPDATE per wrong guess, so parallel guesses each count and the fifth always locks (A2).
      const lockUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60_000);
      const [row] = await tx
        .update(userCredentials)
        .set({
          failedAttempts: sql`CASE WHEN ${userCredentials.failedAttempts} + 1 >= ${MAX_FAILED_LOGINS} THEN 0 ELSE ${userCredentials.failedAttempts} + 1 END`,
          lockedUntil: sql`CASE WHEN ${userCredentials.failedAttempts} + 1 >= ${MAX_FAILED_LOGINS} THEN ${lockUntil.toISOString()}::timestamptz ELSE ${userCredentials.lockedUntil} END`,
        })
        .where(eq(userCredentials.userId, profile.id))
        .returning({ lockedUntil: userCredentials.lockedUntil });
      const lockedUntil = row?.lockedUntil ?? null;
      // Only the attempt that sets the lock writes the row; later attempts see the same or an older lockedUntil.
      if (lockedUntil && lockedUntil.getTime() === lockUntil.getTime()) {
        await writeAudit(tx, { companyId: profile.companyId, userId: profile.id, deviceId: null, action: 'auth.locked', tableName: 'users', rowId: profile.id });
      }
      return lockedUntil && lockedUntil > now ? { kind: 'locked', retryAfterSeconds: retryAfterSeconds(lockedUntil, now) } : { kind: 'invalid' };
    }
    // A parallel wrong guess may have locked the account while argon2 ran: clear the counter only if it is still unlocked.
    const [unlocked] = await tx
      .update(userCredentials)
      .set({ failedAttempts: 0, lockedUntil: null })
      .where(and(eq(userCredentials.userId, profile.id), or(isNull(userCredentials.lockedUntil), lte(userCredentials.lockedUntil, now))))
      .returning({ userId: userCredentials.userId });
    if (!unlocked) return { kind: 'locked', retryAfterSeconds: LOCKOUT_MINUTES * 60 };

    if (profile.disabled) {
      // R-M4: right password, but the account is stopped. Only the user's own device gets the escrow key (no session, no data sync).
      const own = input.deviceId ? await loadDevice(tx, input.deviceId) : null;
      if (!own || own.userId !== profile.id) return { kind: 'invalid' };
      if (own.wipeRequested) return { kind: 'device_revoked', wipe: true };
      return { kind: 'user_disabled', escrow: escrowKeys(cfg, profile.companyId, own.id) };
    }

    let device: DeviceRecord;
    if (input.deviceId) {
      const existing = await loadDevice(tx, input.deviceId);
      if (!existing || existing.userId !== profile.id) return { kind: 'device_unknown' };
      if (existing.revokedAt) {
        return existing.wipeRequested
          ? { kind: 'device_revoked', wipe: true }
          : { kind: 'device_revoked', wipe: false, escrow: escrowKeys(cfg, profile.companyId, existing.id) };
      }
      device = existing;
    } else {
      device = await registerDevice(tx, { companyId: profile.companyId, userId: profile.id, kind: input.kind, keyId: masterKeyId(cfg.syncFileKeyHex) });
    }
    const { tokens } = await startSession(tx, cfg, profile, device.id, now, true);
    await touchDevice(tx, device.id);
    await writeAudit(tx, {
      companyId: profile.companyId,
      userId: profile.id,
      deviceId: device.id,
      action: 'auth.login',
      tableName: 'devices',
      rowId: device.id,
      after: { kind: device.kind, code: device.code },
    });
    return {
      kind: 'ok',
      result: {
        ...tokens,
        user: publicUser(profile),
        device: { id: device.id, code: device.code },
        syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, device.id),
        ...escrowKeys(cfg, profile.companyId, device.id),
      },
    };
  });
}

/**
 * Review I4: the same token again within 60 s, while the session it rotated into was never used, is a lost response
 * or a second tab. That unused session is revoked and the caller gets a fresh pair. The first rotation time stays,
 * so the window never stretches.
 */
async function isRetry(tx: Tx, session: RefreshSession, now: Date): Promise<boolean> {
  if (!session.rotatedAt || session.replacedBy === null) return false;
  if (now.getTime() - session.rotatedAt.getTime() > REFRESH_RETRY_GRACE_MS) return false;
  const [successor] = await tx.select().from(refreshSessions).where(eq(refreshSessions.id, session.replacedBy)).limit(1).for('update');
  if (!successor || successor.rotatedAt !== null || successor.revokedAt !== null) return false;
  await tx.update(refreshSessions).set({ revokedAt: now, revokedReason: 'retry' }).where(eq(refreshSessions.id, successor.id));
  return true;
}

/** Cross-tenant lookup of the session a refresh token belongs to (runs as the app role, before any tenant is known). */
async function findRefreshSession(db: Db, refreshToken: string): Promise<{ session_id: string; company_id: string } | null> {
  const tokenHash = hashRefreshToken(refreshToken);
  return withAppRole(db, async (tx) => {
    const result = await tx.execute<{ session_id: string; company_id: string }>(sql`select * from engaz_refresh_lookup(${tokenHash})`);
    return result.rows[0] ?? null;
  });
}

export async function refresh(db: Db, cfg: ApiConfig, input: { refreshToken: string; deviceId: string }, now: Date = new Date()): Promise<RefreshOutcome> {
  const found = await findRefreshSession(db, input.refreshToken);
  if (!found) return { kind: 'invalid' };
  return withTenant(db, found.company_id, async (tx): Promise<RefreshOutcome> => {
    await lockDevice(tx, input.deviceId);
    const [session] = await tx.select().from(refreshSessions).where(eq(refreshSessions.id, found.session_id)).limit(1).for('update');
    if (!session || session.deviceId !== input.deviceId) return { kind: 'invalid' };
    const device = await loadDevice(tx, session.deviceId);
    if (!device) return { kind: 'invalid' };
    if (device.revokedAt) return { kind: 'device_revoked', wipe: device.wipeRequested };
    // Review I2: before the reuse checks. Disabling a user revokes all their sessions, so the token is revoked too; that is
    // the admin's doing, not a second holder, and must neither log a false auth.refresh_reuse nor hide user_disabled.
    const profile = await loadUserProfile(tx, session.userId);
    if (!profile || profile.disabled) return { kind: 'user_disabled' };
    if (session.expiresAt <= now) return { kind: 'invalid' };
    if (session.revokedAt) {
      // Review R1: the owner disabled this user (and may have enabled them again since). The token is dead, but nobody
      // else holds it: no sweep and no auth.refresh_reuse row. The device answers with a password login. Only for a token
      // that was never rotated: a rotated one (the disable stamps those rows too) coming back is still theft (A3).
      if (session.revokedReason === 'admin_disable' && session.rotatedAt === null) return { kind: 'invalid' };
      // A token revoked by a retry swap (or anything else) coming back means two holders: end the device's sessions (A3, review R-M2).
      await revokeForReuse(tx, session, now);
      return { kind: 'invalid' };
    }
    if (session.rotatedAt && !(await isRetry(tx, session, now))) {
      // A rotated token came back after the grace window, or after its successor was used: someone else holds a copy (A3).
      await revokeForReuse(tx, session, now);
      return { kind: 'invalid' };
    }
    // D1 (Task 6 fix round 1): the device presented this token, so the answer that carried it arrived, and the app stored
    // that answer's keys with the token in one transaction (completeLogin, applyRefresh). Only now does the device row
    // take them; a lost answer leaves it on the keys the device proved before. On a retry too: the token presented again
    // is the one whose answer arrived, not the unused successor's.
    await touchDevice(tx, session.deviceId, { fileKeyId: session.fileKeyId, escrowKeyId: session.escrowKeyId });
    const { sessionId, tokens } = await startSession(tx, cfg, profile, session.deviceId, now, false);
    await tx
      .update(refreshSessions)
      .set({ rotatedAt: session.rotatedAt ?? now, replacedBy: sessionId })
      .where(eq(refreshSessions.id, session.id));
    return { kind: 'ok', result: { ...tokens, user: publicUser(profile), syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, session.deviceId) } };
  });
}

/** Sign-out retires the device: the app wipes its data after the local-work check, and its code is never used again (A7). */
export async function logout(db: Db, input: { refreshToken: string; deviceId: string }, now: Date = new Date()): Promise<void> {
  const found = await findRefreshSession(db, input.refreshToken);
  if (!found) return;
  await withTenant(db, found.company_id, async (tx) => {
    await lockDevice(tx, input.deviceId);
    const [session] = await tx.select().from(refreshSessions).where(eq(refreshSessions.id, found.session_id)).limit(1).for('update');
    if (!session || session.deviceId !== input.deviceId) return;
    // A stale token (revoked, expired, or rotated beyond the retry window) must not retire the device: answer as for an unknown token.
    if (session.revokedAt || session.expiresAt <= now) return;
    if (session.rotatedAt && now.getTime() - session.rotatedAt.getTime() > REFRESH_RETRY_GRACE_MS) return;
    await revokeDeviceSessions(tx, session.deviceId, now, 'logout');
    await tx
      .update(devices)
      .set({ revokedAt: now, revokedReason: 'signed_out' })
      .where(and(eq(devices.id, session.deviceId), isNull(devices.revokedAt)));
    await writeAudit(tx, { companyId: session.companyId, userId: session.userId, deviceId: session.deviceId, action: 'auth.logout', tableName: 'devices', rowId: session.deviceId });
  });
}

/**
 * Review R2: the native pre-PIN check asks only whether this device was revoked, and with wipe. Any refresh token the
 * device ever held answers it (rotated, revoked or expired too, so a stolen phone still learns about its wipe). Nothing
 * rotates, nothing is revoked and no audit row is written, so it can neither spend a token nor raise a false reuse alarm.
 */
export async function deviceStatus(db: Db, input: { refreshToken: string; deviceId: string }): Promise<DeviceStatusOutcome> {
  const found = await findRefreshSession(db, input.refreshToken);
  if (!found) return { kind: 'unknown' };
  return withTenant(db, found.company_id, async (tx): Promise<DeviceStatusOutcome> => {
    const [session] = await tx.select({ deviceId: refreshSessions.deviceId }).from(refreshSessions).where(eq(refreshSessions.id, found.session_id)).limit(1);
    if (!session || session.deviceId !== input.deviceId) return { kind: 'unknown' };
    const device = await loadDevice(tx, session.deviceId);
    if (!device) return { kind: 'unknown' };
    return device.revokedAt ? { kind: 'revoked', wipe: device.wipeRequested } : { kind: 'active' };
  });
}
