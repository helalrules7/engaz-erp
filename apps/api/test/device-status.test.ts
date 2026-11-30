import { and, eq, like } from 'drizzle-orm';
import { auditLog, refreshSessions } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

const status = (refreshToken: string, deviceId: string) =>
  env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: { refreshToken, deviceId } });

const refresh = (refreshToken: string, deviceId: string) =>
  env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken, deviceId } });

const revoke = (owner: TestSession, deviceId: string, wipe: boolean) =>
  env.app.inject({ method: 'POST', url: `/api/admin/devices/${deviceId}/revoke`, headers: { authorization: `Bearer ${owner.token}` }, payload: { wipe } });

/** Every auth.* audit row of the company: login, refresh_reuse and the rest. */
const authAuditRows = (companyId: string) =>
  env.db.select().from(auditLog).where(and(eq(auditLog.companyId, companyId), like(auditLog.action, 'auth.%')));

describe('device status before the PIN (review R2)', () => {
  it('answers an active device and rotates nothing: the same refresh token still works after it', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const answer = await status(keeper.refreshToken, keeper.deviceId);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ revoked: false });
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    expect(refreshed.statusCode).toBe(200);
  });

  it('says revoked with the wipe flag after the revoke ended every session, and logs no theft', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const engineer = await loginAs(env.app, company, 'engineer');
    expect((await revoke(boss, keeper.deviceId, false)).statusCode).toBe(200);
    expect((await revoke(boss, engineer.deviceId, true)).statusCode).toBe(200);
    expect((await status(keeper.refreshToken, keeper.deviceId)).json()).toEqual({ revoked: true, wipe: false });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect((await status(engineer.refreshToken, engineer.deviceId)).json()).toEqual({ revoked: true, wipe: true });
    }
    const reuse = await env.db.select().from(auditLog).where(and(eq(auditLog.companyId, company.companyId), eq(auditLog.action, 'auth.refresh_reuse')));
    expect(reuse).toEqual([]);
  });

  it('answers 401 for an unknown token or for the token of another device', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const treasurer = await loginAs(env.app, company, 'treasurer');
    for (const [token, deviceId] of [
      ['x'.repeat(43), keeper.deviceId],
      [keeper.refreshToken, treasurer.deviceId],
    ] as const) {
      const answer = await status(token, deviceId);
      expect(answer.statusCode).toBe(401);
      expect(answer.json()).toEqual({ error: 'invalid_refresh' });
    }
  });

  // Review I8: the security properties of the design, pinned. The risky case is a rotated token: /refresh treats it as a
  // second holder and sweeps the device; /device-status must not.
  it('answers a rotated token as a plain status: no sweep, no auth row, and the newest token still refreshes', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const second = await refresh(keeper.refreshToken, keeper.deviceId);
    expect(second.statusCode).toBe(200);
    const third = await refresh((second.json() as { refreshToken: string }).refreshToken, keeper.deviceId);
    expect(third.statusCode).toBe(200);
    const before = (await authAuditRows(company.companyId)).length;
    const answer = await status(keeper.refreshToken, keeper.deviceId);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ revoked: false });
    expect(await authAuditRows(company.companyId)).toHaveLength(before);
    expect((await refresh((third.json() as { refreshToken: string }).refreshToken, keeper.deviceId)).statusCode).toBe(200);
  });

  it('still answers when the session behind the token expired', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 60_000) }).where(eq(refreshSessions.deviceId, keeper.deviceId));
    const answer = await status(keeper.refreshToken, keeper.deviceId);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ revoked: false });
  });

  it('says revoked: false for the device of a disabled user: it asks about a wipe only, and a disable never wipes', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const disabled = await env.app.inject({
      method: 'PATCH',
      url: `/api/admin/users/${company.users.storekeeper}`,
      headers: { authorization: `Bearer ${boss.token}` },
      payload: { disabled: true },
    });
    expect(disabled.statusCode).toBe(200);
    const answer = await status(keeper.refreshToken, keeper.deviceId);
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ revoked: false });
  });

  it('refuses a body with a key it does not know (strict body)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const answer = await env.app.inject({
      method: 'POST',
      url: '/api/auth/device-status',
      payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId, rotate: true },
    });
    expect(answer.statusCode).toBe(400);
    expect(answer.json()).toMatchObject({ error: 'invalid_request' });
  });
});
