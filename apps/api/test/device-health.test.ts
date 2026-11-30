import { eq } from 'drizzle-orm';
import { devices } from '@engaz/db';
import { newId, type Role } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

interface Health {
  code: string;
  kind: string;
  displayName: string;
  lastSeenAt: string | null;
  stale: boolean;
}

const health = (session: TestSession) =>
  env.app.inject({ method: 'GET', url: '/api/devices/health', headers: { authorization: `Bearer ${session.token}` } });

describe('device health for the accountant (spec 5.12, decision D9)', () => {
  it('lists each active device with its last contact and the 7-day flag, and nothing more', async () => {
    const company = await seedTestCompany(env.db, newId());
    const accountant = await loginAs(env.app, company, 'accountant', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    await env.db.update(devices).set({ lastSeenAt: new Date(Date.now() - 9 * 86_400_000) }).where(eq(devices.id, keeper.deviceId));
    const response = await health(accountant);
    expect(response.statusCode).toBe(200);
    const list = (response.json() as { devices: Health[] }).devices;
    expect(list.find((device) => device.code === keeper.code)).toMatchObject({ stale: true, kind: 'mobile' });
    expect(list.find((device) => device.code === accountant.code)).toMatchObject({ stale: false, kind: 'desktop' });
    for (const device of list) expect(Object.keys(device).sort()).toEqual(['code', 'displayName', 'kind', 'lastSeenAt', 'stale']);
  });

  it('leaves revoked devices out', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    await env.app.inject({ method: 'POST', url: `/api/admin/devices/${keeper.deviceId}/revoke`, headers: { authorization: `Bearer ${boss.token}` }, payload: { wipe: false } });
    const list = ((await health(boss)).json() as { devices: Health[] }).devices;
    expect(list.map((device) => device.code)).not.toContain(keeper.code);
  });

  it('refuses every role without devices.read', async () => {
    const company = await seedTestCompany(env.db, newId());
    for (const role of ['treasurer', 'storekeeper', 'engineer', 'auditor'] as Role[]) {
      const response = await health(await loginAs(env.app, company, role));
      expect(response.statusCode, role).toBe(403);
    }
  });
});
