import { eq } from 'drizzle-orm';
import { devices } from '@engaz/db';
import { newId, STALE_DEVICE_DAYS } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isSilent } from '../src/devices';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('tenancy of the device routes (M1b triage T4-m2, T5-m1, T5-m3)', () => {
  it('answers 401 when the refresh token of one company names a device of another', async () => {
    const one = await seedTestCompany(env.db, newId());
    const two = await seedTestCompany(env.db, newId());
    const keeperOne = await loginAs(env.app, one, 'storekeeper');
    const keeperTwo = await loginAs(env.app, two, 'storekeeper');
    const response = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: { refreshToken: keeperOne.refreshToken, deviceId: keeperTwo.deviceId } });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'invalid_refresh' });
  });

  it("lists only the caller's company in device health, in code order, and a never-seen device as late", async () => {
    const one = await seedTestCompany(env.db, newId());
    const two = await seedTestCompany(env.db, newId());
    const accountant = await loginAs(env.app, one, 'accountant', 'desktop');
    const keeper = await loginAs(env.app, one, 'storekeeper');
    await loginAs(env.app, two, 'storekeeper');
    await env.db.update(devices).set({ lastSeenAt: null }).where(eq(devices.id, keeper.deviceId));
    const response = await env.app.inject({ method: 'GET', url: '/api/devices/health', headers: { authorization: `Bearer ${accountant.token}` } });
    const list = (response.json() as { devices: { code: string; stale: boolean }[] }).devices;
    expect(list.map((device) => device.code)).toEqual([accountant.code, keeper.code].sort());
    expect(list.find((device) => device.code === keeper.code)?.stale).toBe(true);
  });

  it('calls a device silent only after more than the stale days, or when it was never seen', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    const daysBefore = (days: number) => new Date(now - days * 86_400_000);
    expect(isSilent(null, now)).toBe(true);
    expect(isSilent(daysBefore(STALE_DEVICE_DAYS), now)).toBe(false);
    expect(isSilent(new Date(daysBefore(STALE_DEVICE_DAYS).getTime() - 1), now)).toBe(true);
  });
});
