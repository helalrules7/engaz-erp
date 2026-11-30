import argon2 from 'argon2';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { createDb, auditLog, devices, refreshSessions, userCredentials, users, withTenant } from '@engaz/db';
import { newId } from '@engaz/domain';
import { deriveDeviceEscrowKey, deriveDeviceSyncKey } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { ARGON2_MAX_IN_FLIGHT, ARGON2_MAX_QUEUE, argon2Gate } from '../src/auth/argon2-gate';
import { hashRefreshToken, issueAccessToken, verifyAccessToken } from '../src/auth/tokens';
import { seedTestCompany, startTestEnv, TEST_DEV_SECRET, TEST_PASSWORD, testConfig, type SeededCompany, type TestEnv } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
});

afterAll(async () => {
  await env.stop();
});

type Kind = 'desktop' | 'web' | 'mobile';
const login = (identifier: string, password = TEST_PASSWORD, device: { kind: Kind; deviceId?: string } = { kind: 'mobile' }) =>
  env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier, password, device } });
const refresh = (refreshToken: string, deviceId: string) =>
  env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken, deviceId } });

const staleRotation = (token: string) =>
  env.db
    .update(refreshSessions)
    .set({ rotatedAt: new Date(Date.now() - 61_000) })
    .where(eq(refreshSessions.tokenHash, hashRefreshToken(token)));

interface LoginBody {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: { id: string; companyId: string; role: string; projectIds: string[]; approvalLimit: string | null };
  device: { id: string; code: string };
  syncFileKeyHex: string;
  dbKeyEscrowHex: string;
}

async function loggedIn(identifier: string, kind: Kind = 'mobile'): Promise<LoginBody> {
  const response = await login(identifier, TEST_PASSWORD, { kind });
  expect(response.statusCode).toBe(200);
  return response.json() as LoginBody;
}

describe('basics', () => {
  it('answers health', async () => {
    expect((await env.app.inject({ method: 'GET', url: '/api/health' })).json()).toEqual({ ok: true });
  });

  it('keeps client errors 4xx', async () => {
    const malformed = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json' }, payload: '{not json' });
    expect(malformed.statusCode).toBe(400);
    const textPlain = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'text/plain' }, payload: 'x' });
    expect(textPlain.statusCode).toBe(415);
  });

  it('rejects missing and garbage tokens on protected routes', async () => {
    const missing = await env.app.inject({ method: 'POST', url: '/api/sync/upload', payload: { deviceId: newId(), ops: [] } });
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toEqual({ error: 'missing_token' });
    const garbage = await env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: 'Bearer x' }, payload: { deviceId: newId(), ops: [] } });
    expect(garbage.json()).toEqual({ error: 'invalid_token' });
  });
});

describe('login', () => {
  it('logs in by email in any case and returns tokens, profile, device, its sync key and its escrow key', async () => {
    const body = await loggedIn(seeded.emails.engineer.toUpperCase());
    expect(body.user).toMatchObject({ id: seeded.users.engineer, role: 'engineer', projectIds: [seeded.projects.p1], approvalLimit: '0.00' });
    expect(body.device.code).toMatch(/^M\d{2,}$/);
    expect(body.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, seeded.companyId, body.device.id));
    expect(body.dbKeyEscrowHex).toBe(deriveDeviceEscrowKey(testConfig.syncFileKeyHex, seeded.companyId, body.device.id));
    expect(body.dbKeyEscrowHex).not.toBe(body.syncFileKeyHex);
    expect(await verifyAccessToken(testConfig, body.accessToken)).toEqual({
      sub: seeded.users.engineer,
      company_id: seeded.companyId,
      device_id: body.device.id,
      role: 'engineer',
      project_ids: [seeded.projects.p1],
    });
    expect(Date.parse(body.accessExpiresAt) - Date.now()).toBeGreaterThan(890_000);
    expect(Date.parse(body.refreshExpiresAt) - Date.now()).toBeGreaterThan(29 * 86_400_000);
  });

  it('answers the same 401 for a wrong password and an unknown user', async () => {
    const wrong = await login(seeded.emails.owner, 'not-the-password');
    const unknown = await login(`nobody-${newId()}@engaz.test`);
    expect([wrong.statusCode, unknown.statusCode]).toEqual([401, 401]);
    expect(wrong.json()).toEqual({ error: 'invalid_credentials' });
    expect(unknown.json()).toEqual({ error: 'invalid_credentials' });
  });

  it('locks the account for 15 minutes after five wrong passwords (A2)', async () => {
    const company = await seedTestCompany(env.db, newId());
    for (let i = 0; i < 4; i += 1) expect((await login(company.emails.treasurer, 'wrong-password')).statusCode).toBe(401);
    const locked = await login(company.emails.treasurer, 'wrong-password');
    expect(locked.statusCode).toBe(429);
    expect(locked.json()).toEqual({ error: 'too_many_attempts', retryAfterSeconds: 900 });
    expect((await login(company.emails.treasurer)).statusCode).toBe(429);
    await env.db.update(userCredentials).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(userCredentials.userId, company.users.treasurer));
    expect((await login(company.emails.treasurer)).statusCode).toBe(200);
  });

  it('writes auth.locked to the audit log when an attempt sets the lockout', async () => {
    const company = await seedTestCompany(env.db, newId());
    for (let i = 0; i < 5; i += 1) await login(company.emails.accountant, 'wrong-password');
    // A further attempt while locked does not write a second row.
    await login(company.emails.accountant, 'wrong-password');
    const rows = await env.db.select().from(auditLog).where(and(eq(auditLog.userId, company.users.accountant), eq(auditLog.action, 'auth.locked')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.companyId).toBe(company.companyId);
  });

  it('resets the failed-attempt counter on a successful login (4 wrong, 1 right, 4 wrong)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const wrong = async (): Promise<number[]> => {
      const codes: number[] = [];
      for (let i = 0; i < 4; i += 1) codes.push((await login(company.emails.engineer, 'wrong-password')).statusCode);
      return codes;
    };
    expect(await wrong()).toEqual([401, 401, 401, 401]);
    expect((await login(company.emails.engineer)).statusCode).toBe(200);
    expect(await wrong()).toEqual([401, 401, 401, 401]);
  });

  it('counts parallel wrong passwords one by one, so the lock still comes (review I5)', async () => {
    const company = await seedTestCompany(env.db, newId());
    await Promise.all(Array.from({ length: 10 }, () => login(company.emails.storekeeper, 'wrong-password')));
    const [credential] = await env.db.select().from(userCredentials).where(eq(userCredentials.userId, company.users.storekeeper));
    expect(credential?.lockedUntil?.getTime() ?? 0).toBeGreaterThan(Date.now());
    expect((await login(company.emails.storekeeper)).statusCode).toBe(429);
  });

  it('answers 5xx for an internal argon2 failure and does not count it toward the lockout', async () => {
    const company = await seedTestCompany(env.db, newId());
    const spy = vi.spyOn(argon2, 'verify').mockRejectedValueOnce(new Error('memory allocation failed'));
    try {
      const response = await login(company.emails.engineer, 'wrong-password');
      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({ error: 'internal_error' });
    } finally {
      spy.mockRestore();
    }
    const [credential] = await env.db.select().from(userCredentials).where(eq(userCredentials.userId, company.users.engineer));
    expect(credential?.failedAttempts).toBe(0);
  });

  it('refuses a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.auditor));
    expect((await login(company.emails.auditor)).statusCode).toBe(401);
  });

  it('writes auth.login to the audit log with the device', async () => {
    const body = await loggedIn(seeded.emails.accountant, 'desktop');
    const rows = await env.db.select().from(auditLog).where(and(eq(auditLog.deviceId, body.device.id), eq(auditLog.action, 'auth.login')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(seeded.users.accountant);
  });
});

describe('device registration through login (5.12, decision 16)', () => {
  it('assigns sequential codes per kind and never reuses a revoked code', async () => {
    const company = await seedTestCompany(env.db, newId());
    expect((await loggedIn(company.emails.engineer, 'mobile')).device.code).toBe('M01');
    const second = await loggedIn(company.emails.engineer, 'mobile');
    expect(second.device.code).toBe('M02');
    expect((await loggedIn(company.emails.engineer, 'desktop')).device.code).toBe('D01');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, second.device.id));
    expect((await loggedIn(company.emails.engineer, 'mobile')).device.code).toBe('M03');
  });

  it('assigns distinct codes under concurrent logins', async () => {
    const company = await seedTestCompany(env.db, newId());
    const results = await Promise.all(Array.from({ length: 10 }, () => login(company.emails.treasurer)));
    const codes = results.map((r) => (r.json() as LoginBody).device.code).sort();
    expect(codes).toEqual(Array.from({ length: 10 }, (_, i) => `M${String(i + 1).padStart(2, '0')}`));
  });

  it('reuses the device on re-login and refuses a foreign or revoked device', async () => {
    const first = await loggedIn(seeded.emails.engineer);
    const again = await login(seeded.emails.engineer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect((again.json() as LoginBody).device).toEqual(first.device);
    const foreign = await login(seeded.emails.treasurer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect(foreign.statusCode).toBe(409);
    expect(foreign.json()).toEqual({ error: 'device_unknown' });
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, first.device.id));
    const revoked = await login(seeded.emails.engineer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect(revoked.statusCode).toBe(403);
    expect(revoked.json()).toEqual({ error: 'device_revoked', wipe: true });
  });
});

describe('refresh (A3)', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(200);
    const next = response.json() as LoginBody;
    expect(next.refreshToken).not.toBe(body.refreshToken);
    expect((await verifyAccessToken(testConfig, next.accessToken)).device_id).toBe(body.device.id);
    // The escrow key leaves the server only after a password login (A5).
    expect(next).not.toHaveProperty('dbKeyEscrowHex');
  });

  it('answers a retried refresh within 60 s with fresh tokens and keeps the device usable (review I4)', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const first = await refresh(body.refreshToken, body.device.id);
    const retry = await refresh(body.refreshToken, body.device.id);
    expect([first.statusCode, retry.statusCode]).toEqual([200, 200]);
    const latest = retry.json() as LoginBody;
    expect((await refresh(latest.refreshToken, body.device.id)).statusCode).toBe(200);
    // The answer that got lost was replaced, so its token no longer works; that alone is not theft.
    expect((await refresh((first.json() as LoginBody).refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('treats a refresh token reused after 60 s as theft and ends every session of the device (A3)', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const next = (await refresh(body.refreshToken, body.device.id)).json() as LoginBody;
    await env.db
      .update(refreshSessions)
      .set({ rotatedAt: new Date(Date.now() - 61_000) })
      .where(eq(refreshSessions.tokenHash, hashRefreshToken(body.refreshToken)));
    const reused = await refresh(body.refreshToken, body.device.id);
    expect(reused.statusCode).toBe(401);
    expect(reused.json()).toEqual({ error: 'invalid_refresh' });
    expect((await refresh(next.refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('writes auth.refresh_reuse to the audit log when theft detection ends the device sessions', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await refresh(body.refreshToken, body.device.id);
    await staleRotation(body.refreshToken);
    expect((await refresh(body.refreshToken, body.device.id)).statusCode).toBe(401);
    const rows = await env.db.select().from(auditLog).where(and(eq(auditLog.deviceId, body.device.id), eq(auditLog.action, 'auth.refresh_reuse')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(seeded.users.treasurer);
  });

  it('with the same token sent concurrently, leaves exactly one returned refresh token working', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const results = await Promise.all([refresh(body.refreshToken, body.device.id), refresh(body.refreshToken, body.device.id)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    const tokens = results.map((r) => (r.json() as LoginBody).refreshToken);
    const live = await env.db
      .select()
      .from(refreshSessions)
      .where(and(eq(refreshSessions.deviceId, body.device.id), isNull(refreshSessions.revokedAt), isNull(refreshSessions.rotatedAt)));
    expect(live).toHaveLength(1);
    const working = tokens.filter((t) => hashRefreshToken(t) === live[0]?.tokenHash);
    expect(working).toHaveLength(1);
    expect((await refresh(working[0]!, body.device.id)).statusCode).toBe(200);
  });

  it('revokes a session minted concurrently while a stale token is presented (theft sweep is serialized per device)', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await refresh(body.refreshToken, body.device.id);
    await staleRotation(body.refreshToken);
    const insertedId = newId();
    let inserted!: () => void;
    const insertedSignal = new Promise<void>((resolve) => {
      inserted = resolve;
    });
    let commit!: () => void;
    const commitSignal = new Promise<void>((resolve) => {
      commit = resolve;
    });
    const manual = withTenant(env.db, seeded.companyId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('refresh:' || ${body.device.id}))`);
      await tx.insert(refreshSessions).values({
        id: insertedId,
        companyId: seeded.companyId,
        userId: seeded.users.treasurer,
        deviceId: body.device.id,
        tokenHash: hashRefreshToken(`manual-${insertedId}`),
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      inserted();
      await commitSignal;
    });
    await insertedSignal;
    const stale = refresh(body.refreshToken, body.device.id);
    // Let the stale refresh reach the advisory lock (without the fix it finishes its sweep right here).
    await new Promise((resolve) => setTimeout(resolve, 400));
    commit();
    await manual;
    expect((await stale).statusCode).toBe(401);
    const [row] = await env.db.select().from(refreshSessions).where(eq(refreshSessions.id, insertedId));
    expect(row?.revokedAt).not.toBeNull();
  });

  it('treats the old token coming back inside the 60 s window, after its retry swap, as theft (review R-M2)', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const first = (await refresh(body.refreshToken, body.device.id)).json() as LoginBody;
    const swapped = (await refresh(body.refreshToken, body.device.id)).json() as LoginBody;
    // The real client presents the token the retry swap revoked: two holders, so every session of the device ends.
    expect((await refresh(first.refreshToken, body.device.id)).statusCode).toBe(401);
    expect((await refresh(swapped.refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('refuses a refresh token sent with another device id', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    expect((await refresh(body.refreshToken, newId())).statusCode).toBe(401);
  });

  it('refuses an expired refresh token', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(refreshSessions.deviceId, body.device.id));
    expect((await refresh(body.refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('tells a revoked device whether to wipe itself (A6)', async () => {
    const body = await loggedIn(seeded.emails.storekeeper);
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, body.device.id));
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_revoked', wipe: true });
  });

  it('refuses a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    const body = await loggedIn(company.emails.accountant);
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.accountant));
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'user_disabled' });
  });
});

describe('disabled user (review R-M4)', () => {
  it('gives the escrow key only for the own device, so local work can be exported, and refuses everything else', async () => {
    const company = await seedTestCompany(env.db, newId());
    const body = await loggedIn(company.emails.auditor, 'web');
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.auditor));
    const own = await login(company.emails.auditor, TEST_PASSWORD, { kind: 'web', deviceId: body.device.id });
    expect(own.statusCode).toBe(403);
    expect(own.json()).toEqual({ error: 'user_disabled', dbKeyEscrowHex: body.dbKeyEscrowHex });
    expect((await login(company.emails.auditor)).statusCode).toBe(401);
    expect((await login(company.emails.auditor, 'not-the-password', { kind: 'web', deviceId: body.device.id })).statusCode).toBe(401);
  });
});

describe('logout (A7)', () => {
  it('ends the session and retires the device, and its data can still be opened after a password login', async () => {
    const body = await loggedIn(seeded.emails.owner, 'web');
    const response = await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: body.refreshToken, deviceId: body.device.id } });
    expect(response.statusCode).toBe(204);
    const [device] = await env.db.select().from(devices).where(eq(devices.id, body.device.id));
    expect(device?.revokedReason).toBe('signed_out');
    expect((await refresh(body.refreshToken, body.device.id)).json()).toEqual({ error: 'device_revoked', wipe: false });
    // C2 + C3: revoked without wipe, so a correct password still gets the escrow key and the local work can be exported.
    const again = await login(seeded.emails.owner, TEST_PASSWORD, { kind: 'web', deviceId: body.device.id });
    expect(again.statusCode).toBe(403);
    expect(again.json()).toEqual({ error: 'device_revoked', wipe: false, dbKeyEscrowHex: body.dbKeyEscrowHex });
  });
});

describe('logout with stale tokens', () => {
  const logoutWith = (token: string, deviceId: string) =>
    env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: token, deviceId } });
  const deviceRevoked = async (id: string) => (await env.db.select().from(devices).where(eq(devices.id, id)))[0]?.revokedAt ?? null;

  it('answers 204 like an unknown token and keeps the device when the session was rotated outside the grace window', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await refresh(body.refreshToken, body.device.id);
    await staleRotation(body.refreshToken);
    expect((await logoutWith(body.refreshToken, body.device.id)).statusCode).toBe(204);
    expect(await deviceRevoked(body.device.id)).toBeNull();
  });

  it('keeps the device when the session is revoked or expired', async () => {
    const revoked = await loggedIn(seeded.emails.treasurer);
    await env.db.update(refreshSessions).set({ revokedAt: new Date() }).where(eq(refreshSessions.deviceId, revoked.device.id));
    expect((await logoutWith(revoked.refreshToken, revoked.device.id)).statusCode).toBe(204);
    expect(await deviceRevoked(revoked.device.id)).toBeNull();
    const expired = await loggedIn(seeded.emails.treasurer);
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(refreshSessions.deviceId, expired.device.id));
    expect((await logoutWith(expired.refreshToken, expired.device.id)).statusCode).toBe(204);
    expect(await deviceRevoked(expired.device.id)).toBeNull();
  });

  it('still retires the device for a token rotated inside the grace window (lost response)', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await refresh(body.refreshToken, body.device.id);
    expect((await logoutWith(body.refreshToken, body.device.id)).statusCode).toBe(204);
    expect(await deviceRevoked(body.device.id)).not.toBeNull();
  });
});

describe('rate limit (A2)', () => {
  it('answers 429 past the per-minute limit', async () => {
    const app = buildApp({ db: env.db, cfg: { ...testConfig, authRateLimitPerMinute: 3 } });
    await app.ready();
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: 'x@engaz.test', password: 'nope-nope-1', device: { kind: 'web' } } })).statusCode);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    await app.close();
  });

  it('keys the limit on the address the trusted proxy saw, not on a spoofed X-Forwarded-For (review I6)', async () => {
    // inject() connects from 127.0.0.1, so 'loopback' plays the trusted proxy in front. IPv4 on purpose: the plugin keys IPv6 by /64.
    const app = buildApp({ db: env.db, cfg: { ...testConfig, authRateLimitPerMinute: 3, trustProxy: ['loopback'] } });
    await app.ready();
    const post = async (forwarded: string): Promise<number> =>
      (
        await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: { 'x-forwarded-for': forwarded },
          payload: { identifier: 'x@engaz.test', password: 'nope-nope-1', device: { kind: 'web' } },
        })
      ).statusCode;
    // The client writes the first entry and varies it; the proxy-seen entry is constant, so one bucket.
    const spoofed: number[] = [];
    for (let i = 0; i < 4; i += 1) spoofed.push(await post(`198.51.${i + 1}.9, 203.0.113.77`));
    expect(spoofed).toEqual([401, 401, 401, 429]);
    // The proxy-seen entry varies (different real clients), so no shared bucket.
    const distinct: number[] = [];
    for (let i = 0; i < 4; i += 1) distinct.push(await post(`198.51.100.9, 203.0.${i + 1}.77`));
    expect(distinct).toEqual([401, 401, 401, 401]);
    await app.close();
  });

  it('answers a throttled request with the rate_limited code and Retry-After', async () => {
    const app = buildApp({ db: env.db, cfg: { ...testConfig, authRateLimitPerMinute: 1 } });
    await app.ready();
    const payload = { identifier: 'x@engaz.test', password: 'nope-nope-1', device: { kind: 'web' } };
    await app.inject({ method: 'POST', url: '/api/auth/login', payload });
    const throttled = await app.inject({ method: 'POST', url: '/api/auth/login', payload });
    expect(throttled.statusCode).toBe(429);
    expect(throttled.json()).toEqual({ error: 'rate_limited' });
    expect(Number(throttled.headers['retry-after'])).toBeGreaterThan(0);
    await app.close();
  });
});

describe('dev token', () => {
  it('is not registered when dev routes are off', async () => {
    const { db, pool } = createDb('postgres://unused:unused@127.0.0.1:1/unused');
    const app = buildApp({ db, cfg: { ...testConfig, devRoutes: null } });
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload: {} })).statusCode).toBe(404);
    await app.close();
    await pool.end();
  });

  it('requires the secret and mints a token only for an existing device', async () => {
    const body = await loggedIn(seeded.emails.engineer);
    const payload = { companyId: seeded.companyId, deviceId: body.device.id };
    for (const headers of [{}, { 'x-dev-secret': 'wrong!' }]) {
      expect((await env.app.inject({ method: 'POST', url: '/api/dev/token', payload, headers })).statusCode).toBe(401);
    }
    const ok = await env.app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': TEST_DEV_SECRET } });
    expect((await verifyAccessToken(testConfig, (ok.json() as { token: string }).token)).role).toBe('engineer');
    const unknown = await env.app.inject({
      method: 'POST',
      url: '/api/dev/token',
      payload: { companyId: seeded.companyId, deviceId: newId() },
      headers: { 'x-dev-secret': TEST_DEV_SECRET },
    });
    expect(unknown.statusCode).toBe(404);
  });
});

describe('device binding on authenticated routes (the device_id claim)', () => {
  const upload = (token: string, deviceId: string) =>
    env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${token}` }, payload: { deviceId, ops: [] } });
  const importFile = (token: string) =>
    env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${token}` }, payload: { file: 'not-a-sync-file' } });

  it('refuses an upload whose body names another device than the token', async () => {
    const mine = await loggedIn(seeded.emails.treasurer);
    const other = await loggedIn(seeded.emails.treasurer);
    expect((await upload(mine.accessToken, mine.device.id)).statusCode).toBe(200);
    const mismatch = await upload(mine.accessToken, other.device.id);
    expect(mismatch.statusCode).toBe(403);
    expect(mismatch.json()).toEqual({ error: 'device_mismatch' });
  });

  it('refuses upload and import with a token whose device_id belongs to another user of the company', async () => {
    const theirs = await loggedIn(seeded.emails.treasurer);
    const { token } = await issueAccessToken(testConfig, {
      sub: seeded.users.owner,
      company_id: seeded.companyId,
      device_id: theirs.device.id,
      role: 'owner',
      project_ids: [],
    });
    const uploaded = await upload(token, theirs.device.id);
    expect(uploaded.statusCode).toBe(403);
    expect(uploaded.json()).toEqual({ error: 'device_mismatch' });
    const imported = await importFile(token);
    expect(imported.statusCode).toBe(403);
    expect(imported.json()).toEqual({ error: 'device_mismatch' });
  });

  it('refuses upload and import once the token device is revoked, while its access token is still valid', async () => {
    const body = await loggedIn(seeded.emails.accountant, 'desktop');
    expect((await upload(body.accessToken, body.device.id)).statusCode).toBe(200);
    // A garbage file gets past the device check and fails on the file itself.
    expect((await importFile(body.accessToken)).statusCode).toBe(400);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, body.device.id));
    expect((await upload(body.accessToken, body.device.id)).statusCode).toBe(403);
    expect((await importFile(body.accessToken)).statusCode).toBe(403);
  });
});

describe('argon2 gate (DoS hardening)', () => {
  it('answers 503 busy when the verify queue is full and does not count it as a failed attempt', async () => {
    const company = await seedTestCompany(env.db, newId());
    let open!: () => void;
    const gateOpen = new Promise<void>((resolve) => {
      open = resolve;
    });
    const blockers = Array.from({ length: ARGON2_MAX_IN_FLIGHT + ARGON2_MAX_QUEUE }, () => argon2Gate.run(() => gateOpen));
    try {
      const busy = await login(company.emails.engineer, 'wrong-password');
      expect(busy.statusCode).toBe(503);
      expect(busy.json()).toEqual({ error: 'busy' });
      expect(busy.headers['retry-after']).toBe('1');
      // The unknown-user path waits for the same gate, so a busy answer reveals nothing about accounts.
      expect((await login(`nobody-${newId()}@engaz.test`)).statusCode).toBe(503);
    } finally {
      open();
      await Promise.all(blockers);
    }
    const [credential] = await env.db.select().from(userCredentials).where(eq(userCredentials.userId, company.users.engineer));
    expect(credential?.failedAttempts).toBe(0);
    expect((await login(company.emails.engineer)).statusCode).toBe(200);
  });
});
