import { and, eq } from 'drizzle-orm';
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

const asOwner = (owner: TestSession, method: 'PATCH' | 'POST', url: string, payload: Record<string, unknown>) =>
  env.app.inject({ method, url, headers: { authorization: `Bearer ${owner.token}` }, payload });

const refresh = (refreshToken: string, deviceId: string) =>
  env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken, deviceId } });

const reuseRows = (companyId: string) =>
  env.db.select().from(auditLog).where(and(eq(auditLog.companyId, companyId), eq(auditLog.action, 'auth.refresh_reuse')));

async function reasons(deviceId: string): Promise<(string | null)[]> {
  const rows = await env.db.select({ reason: refreshSessions.revokedReason }).from(refreshSessions).where(eq(refreshSessions.deviceId, deviceId));
  return rows.map((row) => row.reason);
}

describe('why a refresh session ended (review R1)', () => {
  it('a token from before a disable says invalid_refresh after the user is enabled again, and raises no theft alarm', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const url = `/api/admin/users/${company.users.storekeeper}`;
    expect((await asOwner(boss, 'PATCH', url, { disabled: true })).statusCode).toBe(200);
    expect((await asOwner(boss, 'PATCH', url, { disabled: false })).statusCode).toBe(200);
    // Native asks at every cold start (review I3): each attempt must stay quiet.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await refresh(keeper.refreshToken, keeper.deviceId);
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'invalid_refresh' });
    }
    expect(await reuseRows(company.companyId)).toEqual([]);
    expect(await reasons(keeper.deviceId)).toEqual(['admin_disable']);
    await expect(loginAs(env.app, company, 'storekeeper')).resolves.toMatchObject({ role: 'storekeeper' });
  });

  it('a real reuse still ends every session of the device and leaves one audit row', async () => {
    const company = await seedTestCompany(env.db, newId());
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const second = await refresh(keeper.refreshToken, keeper.deviceId);
    expect(second.statusCode).toBe(200);
    const third = await refresh((second.json() as { refreshToken: string }).refreshToken, keeper.deviceId);
    expect(third.statusCode).toBe(200);
    // The first token comes back after its successor was used: two holders (A3).
    expect((await refresh(keeper.refreshToken, keeper.deviceId)).statusCode).toBe(401);
    expect(await reuseRows(company.companyId)).toHaveLength(1);
    // The newest token is dead too, and every session of the device carries the reason.
    expect((await refresh((third.json() as { refreshToken: string }).refreshToken, keeper.deviceId)).statusCode).toBe(401);
    const ended = await reasons(keeper.deviceId);
    expect(ended).toHaveLength(3);
    expect(ended.every((reason) => reason === 'reuse')).toBe(true);
  });

  it('a token rotated before a disable still counts as theft when it comes back after the user is enabled again (A3)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const url = `/api/admin/users/${company.users.storekeeper}`;
    expect((await refresh(keeper.refreshToken, keeper.deviceId)).statusCode).toBe(200);
    expect((await asOwner(boss, 'PATCH', url, { disabled: true })).statusCode).toBe(200);
    expect((await asOwner(boss, 'PATCH', url, { disabled: false })).statusCode).toBe(200);
    const response = await refresh(keeper.refreshToken, keeper.deviceId);
    expect(response.statusCode).toBe(401);
    expect(await reuseRows(company.companyId)).toHaveLength(1);
  });

  it("records the owner's device revoke as the reason", async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    expect((await asOwner(boss, 'POST', `/api/admin/devices/${keeper.deviceId}/revoke`, { wipe: false })).statusCode).toBe(200);
    expect(await reasons(keeper.deviceId)).toEqual(['device_revoked']);
  });
});
