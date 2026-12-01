import { and, eq } from 'drizzle-orm';
import { auditLog, devices, refreshSessions } from '@engaz/db';
import { newId } from '@engaz/domain';
import { deriveDeviceSyncKey } from '@engaz/sync';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devicesNeedingKey, endSessionsOnKey } from '../scripts/master-keys';
import { buildApp } from '../src/app';
import { masterKeyId } from '../src/master-keys';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, testConfig, type TestEnv, type TestSession } from './helpers';

/** Before the rotation the master is testConfig's; after it NEW is the master and OLD the previous one. */
const OLD = testConfig.syncFileKeyHex;
const NEW = '55'.repeat(32);
let env: TestEnv;
let rotated: FastifyInstance;

beforeAll(async () => {
  env = await startTestEnv();
  // The same database once SYNC_FILE_KEY_HEX changed (D1): what the API answers after the rotation.
  rotated = buildApp({ db: env.db, cfg: { ...testConfig, syncFileKeyHex: NEW, previousSyncFileKeysHex: [OLD] } });
  await rotated.ready();
});

afterAll(async () => {
  await rotated.close();
  await env.stop();
});

async function keyIdsOf(deviceId: string): Promise<{ file: string | null; escrow: string | null } | undefined> {
  const [row] = await env.db.select({ file: devices.fileKeyId, escrow: devices.escrowKeyId }).from(devices).where(eq(devices.id, deviceId));
  return row;
}

const refreshOn = (app: FastifyInstance, session: TestSession) =>
  app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: session.refreshToken, deviceId: session.deviceId } });

describe('which devices still need an old master key (D1, review I2)', () => {
  it('names a key by the id master-key.sh computes, whatever its letter case', () => {
    expect(masterKeyId('ab'.repeat(32))).toBe('19179fcec722c4db');
    expect(masterKeyId('AB'.repeat(32))).toBe('19179fcec722c4db');
  });

  it('records the master of the keys each answer hands out: both at a password login, the file key at a refresh', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    const refreshed = await refreshOn(rotated, web);
    expect((refreshed.json() as { syncFileKeyHex: string }).syncFileKeyHex).toBe(deriveDeviceSyncKey(NEW, company.companyId, web.deviceId));
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(OLD) });
  });

  it('lists every device that can still bring a file or an escrow copy of the old key, until each one moved on', async () => {
    const company = await seedTestCompany(env.db, newId());
    const owner = await loginAs(env.app, company, 'owner', 'web');
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const away = await loginAs(env.app, company, 'treasurer');
    const moved = await loginAs(env.app, company, 'storekeeper');
    const kept = await loginAs(env.app, company, 'engineer');
    const wiped = await loginAs(env.app, company, 'auditor');
    for (const [device, wipe] of [
      [kept, false],
      [wiped, true],
    ] as const) {
      const revoked = await env.app.inject({ method: 'POST', url: `/api/admin/devices/${device.deviceId}/revoke`, headers: { authorization: `Bearer ${owner.token}` }, payload: { wipe } });
      expect(revoked.statusCode).toBe(200);
    }
    // After the rotation the accountant's web device and the storekeeper's phone refresh; the treasurer's phone is away.
    for (const session of [web, moved]) expect((await refreshOn(rotated, session)).statusCode).toBe(200);
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => row.code)
        .sort();
    // The web devices' escrow copies, the phone that never refreshed, and the device revoked without wipe (its files
    // are still taken, A6). Not the phone that refreshed (it keeps no escrow copy), not the device revoked with wipe.
    expect(await listed()).toEqual([owner.code, web.code, away.code, kept.code].sort());
    // A password login moves a web device's escrow copy too (the app wraps it again, Step 5).
    const login = await rotated.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: company.emails.accountant, password: TEST_PASSWORD, device: { kind: 'web', deviceId: web.deviceId } },
    });
    expect(login.statusCode).toBe(200);
    expect(await listed()).toEqual([owner.code, away.code, kept.code].sort());
  });

  it('keeps a device that signed out online on the list for 30 days when its last file key is the old one (review N4)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const early = await loginAs(env.app, company, 'storekeeper');
    const late = await loginAs(env.app, company, 'treasurer');
    const logout = (session: { refreshToken: string; deviceId: string }) =>
      rotated.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: session.refreshToken, deviceId: session.deviceId } });
    // After the rotation, before its next refresh: the export that comes before the sign-out is sealed with the old key.
    expect((await logout(early)).statusCode).toBe(204);
    // This one refreshed first (it holds the new file key), and only then signed out.
    const refreshed = await refreshOn(rotated, late);
    expect((await logout({ refreshToken: (refreshed.json() as { refreshToken: string }).refreshToken, deviceId: late.deviceId })).statusCode).toBe(204);
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => `${row.code} ${row.state}`);
    expect(await listed()).toEqual([`${early.code} signed_out`]);
    // 31 days after the sign-out nobody is waiting for that file any more.
    await env.db.update(devices).set({ revokedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(devices.id, early.deviceId));
    expect(await listed()).toEqual([]);
  });
});

describe('moving web and desktop devices off an old master key (D-R1, review N1)', () => {
  const sessionsOf = (deviceId: string) =>
    env.db.select({ revokedAt: refreshSessions.revokedAt, reason: refreshSessions.revokedReason }).from(refreshSessions).where(eq(refreshSessions.deviceId, deviceId));

  it('ends the refresh sessions of the listed web and desktop devices only, with the reason a user disable uses, and never the device', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const desktop = await loginAs(env.app, company, 'treasurer', 'desktop');
    const phone = await loginAs(env.app, company, 'storekeeper');
    const moved = await loginAs(env.app, company, 'engineer', 'web');
    const gone = await loginAs(env.app, company, 'auditor', 'web');
    // The engineer's web device already did its password login after the rotation; the auditor's was revoked by the owner.
    const again = await rotated.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: company.emails.engineer, password: TEST_PASSWORD, device: { kind: 'web', deviceId: moved.deviceId } },
    });
    expect(again.statusCode).toBe(200);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, gone.deviceId));
    const ended = (await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`).sort()).toEqual([`${web.code} web`, `${desktop.code} desktop`].sort());
    for (const device of [web, desktop]) {
      const rows = await sessionsOf(device.deviceId);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.revokedAt !== null && row.reason === 'admin_disable')).toBe(true);
    }
    // The phone (it moves by refresh), the device already on the new key and the device revoked earlier keep their sessions.
    expect((await sessionsOf(phone.deviceId)).every((row) => row.revokedAt === null)).toBe(true);
    expect((await sessionsOf(moved.deviceId)).filter((row) => row.revokedAt === null)).toHaveLength(2);
    expect((await sessionsOf(gone.deviceId)).every((row) => row.revokedAt === null)).toBe(true);
    // No device is revoked or wiped by it.
    const rows = await env.db.select({ id: devices.id, revokedAt: devices.revokedAt }).from(devices).where(eq(devices.companyId, company.companyId));
    expect(rows.filter((row) => row.revokedAt !== null).map((row) => row.id)).toEqual([gone.deviceId]);
  });

  it('gives a refresh the quiet refusal, and one password login resumes the same device and moves its escrow key id', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    await endSessionsOnKey(env.db, masterKeyId(OLD));
    // The same answer as after a disable and an enable (sessions.ts, review R1): no wipe, no theft alarm, no sweep.
    const refused = await refreshOn(rotated, web);
    expect([refused.statusCode, refused.json()]).toEqual([401, { error: 'invalid_refresh' }]);
    expect(await env.db.select().from(auditLog).where(and(eq(auditLog.companyId, company.companyId), eq(auditLog.action, 'auth.refresh_reuse')))).toHaveLength(0);
    // One password login, naming the same device: the device goes on as itself, and the server records the new key.
    const login = await rotated.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: company.emails.accountant, password: TEST_PASSWORD, device: { kind: 'web', deviceId: web.deviceId } },
    });
    expect(login.statusCode).toBe(200);
    const body = login.json() as { device: { id: string }; refreshToken: string };
    expect(body.device.id).toBe(web.deviceId);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect((await rotated.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: body.refreshToken, deviceId: web.deviceId } })).statusCode).toBe(200);
    expect((await devicesNeedingKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId)).toEqual([]);
  });
});
