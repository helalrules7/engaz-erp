import { and, eq, inArray, sql } from 'drizzle-orm';
import { auditLog, createDb, devices, refreshSessions } from '@engaz/db';
import { newId, type DeviceKind } from '@engaz/domain';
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
/** A dummy password for a login role in engaz_app, as the API's engaz_api is on a server. */
const MEMBER_PASSWORD = 'master-keys-member-test-password-0123';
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

/** The device holding the token an answer carried. Presenting it is what proves the answer arrived (fix round 1). */
const holding = (session: TestSession, answer: { json(): unknown }): TestSession => ({
  ...session,
  refreshToken: (answer.json() as { refreshToken: string }).refreshToken,
});

const passwordLogin = (app: FastifyInstance, email: string, kind: DeviceKind, deviceId?: string) =>
  app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifier: email, password: TEST_PASSWORD, device: { kind, ...(deviceId === undefined ? {} : { deviceId }) } },
  });

/** What devicesNeedingKey lists for the old key in one company, as "<code> <state>", sorted. */
async function listedOnOld(companyId: string): Promise<string[]> {
  return (await devicesNeedingKey(env.db, masterKeyId(OLD)))
    .filter((row) => row.companyId === companyId)
    .map((row) => `${row.code} ${row.state}`)
    .sort();
}

describe('which devices still need an old master key (D1, review I2)', () => {
  it('names a key by the id master-key.sh computes, whatever its letter case', () => {
    expect(masterKeyId('ab'.repeat(32))).toBe('19179fcec722c4db');
    expect(masterKeyId('AB'.repeat(32))).toBe('19179fcec722c4db');
  });

  it('records the keys of an answer once the device presents its token: a new device starts on its login master, a refresh file key counts from the next refresh (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // A device its first login registers starts on that login's master: it never held an older key.
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    const refreshed = await refreshOn(rotated, web);
    expect((refreshed.json() as { syncFileKeyHex: string }).syncFileKeyHex).toBe(deriveDeviceSyncKey(NEW, company.companyId, web.deviceId));
    // That answer may be lost on its way: the row records its file key only when the device presents its token.
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    expect((await refreshOn(rotated, holding(web, refreshed))).statusCode).toBe(200);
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
    // After the rotation the accountant's web device and the storekeeper's phone refresh, and each presents that
    // answer's token at its next refresh (fix round 1: only then does its row take the new file key); the treasurer's
    // phone is away.
    for (const session of [web, moved]) {
      const refreshed = await refreshOn(rotated, session);
      expect(refreshed.statusCode).toBe(200);
      expect((await refreshOn(rotated, holding(session, refreshed))).statusCode).toBe(200);
    }
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => row.code)
        .sort();
    // The web devices' escrow copies, the phone that never refreshed, and the device revoked without wipe (its files
    // are still taken, A6). Not the phone that refreshed (it keeps no escrow copy), not the device revoked with wipe.
    expect(await listed()).toEqual([owner.code, web.code, away.code, kept.code].sort());
    // A password login moves a web device's escrow copy too (the app wraps it again before it stores the token, Step 5),
    // from the refresh that presents that login's token.
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await listed()).toEqual([owner.code, away.code, kept.code].sort());
  });

  it('keeps listing a web device after a password login on the new master until it presents that login token, and a first login that never finished blocks no drop (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    // The answer may never have arrived (the client gave up after 15 s while the argon2 gate queued, or the tab closed
    // before the copy was wrapped again): the device may still hold its escrow copy under the old key.
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
    // It presents that login's token: it stored the answer, and the app wrapped the copy again before that.
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
    // A first login on the new master whose answer never arrived leaves its device row on that master, never one with
    // no key recorded, which would count for every key.
    const abandoned = await passwordLogin(rotated, company.emails.treasurer, 'web');
    expect(abandoned.statusCode).toBe(200);
    expect(await keyIdsOf((abandoned.json() as { device: { id: string } }).device.id)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
  });

  it('keeps listing a phone whose refresh answer on the new master it never used, across a retry, until it presents a token from the new master (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const phone = await loginAs(env.app, company, 'storekeeper');
    // The first refresh after the rotation: its answer is lost, so the phone may still seal its exports with the old key.
    expect((await refreshOn(rotated, phone)).statusCode).toBe(200);
    expect(await listedOnOld(company.companyId)).toEqual([`${phone.code} active`]);
    // It sends the token it holds again within the grace window (review I4): that token's answer arrived, the lost one not.
    const retried = await refreshOn(rotated, phone);
    expect(retried.statusCode).toBe(200);
    expect(await listedOnOld(company.companyId)).toEqual([`${phone.code} active`]);
    // Its next refresh presents the retried answer's token: the phone stored that answer and its file key.
    expect((await refreshOn(rotated, holding(phone, retried))).statusCode).toBe(200);
    expect(await keyIdsOf(phone.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(OLD) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
  });

  it('keeps a device that signed out online on the list for 30 days when its last file key is the old one (review N4)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const early = await loginAs(env.app, company, 'storekeeper');
    const late = await loginAs(env.app, company, 'treasurer');
    const logout = (session: { refreshToken: string; deviceId: string }) =>
      rotated.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: session.refreshToken, deviceId: session.deviceId } });
    // After the rotation, before its next refresh: the export that comes before the sign-out is sealed with the old key.
    expect((await logout(early)).statusCode).toBe(204);
    // This one refreshed first and presented that answer's token at its next refresh (it holds the new file key, fix
    // round 1), and only then signed out.
    const refreshed = await refreshOn(rotated, late);
    const proven = await refreshOn(rotated, holding(late, refreshed));
    expect((await logout(holding(late, proven))).statusCode).toBe(204);
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => `${row.code} ${row.state}`);
    expect(await listed()).toEqual([`${early.code} signed_out`]);
    // 31 days after the sign-out nobody is waiting for that file any more.
    await env.db.update(devices).set({ revokedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(devices.id, early.deviceId));
    expect(await listed()).toEqual([]);
  });

  it('counts a phone with no key recorded (a row from before M1c) for every key, active or signed out within 30 days', async () => {
    const company = await seedTestCompany(env.db, newId());
    const active = await loginAs(env.app, company, 'storekeeper');
    const gone = await loginAs(env.app, company, 'treasurer');
    expect((await rotated.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: gone.refreshToken, deviceId: gone.deviceId } })).statusCode).toBe(204);
    // Nobody knows which master their sync files are sealed with.
    await env.db
      .update(devices)
      .set({ fileKeyId: null, escrowKeyId: null })
      .where(inArray(devices.id, [active.deviceId, gone.deviceId]));
    expect(await listedOnOld(company.companyId)).toEqual([`${active.code} active`, `${gone.code} signed_out`].sort());
  });

  it('counts a web device whose escrow copy has no key recorded (a row from before M1c) for every key, though its file key is on the new master', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // It moved onto the new file key by refresh; its escrow copy is still wrapped as M1b wrapped it.
    await env.db.update(devices).set({ fileKeyId: masterKeyId(NEW), escrowKeyId: null }).where(eq(devices.id, web.deviceId));
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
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
    // The engineer's web device already did its password login after the rotation and presented that login's token at
    // its next refresh (fix round 1); the auditor's was revoked by the owner.
    const again = await passwordLogin(rotated, company.emails.engineer, 'web', moved.deviceId);
    expect(again.statusCode).toBe(200);
    expect((await refreshOn(rotated, holding(moved, again))).statusCode).toBe(200);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, gone.deviceId));
    const ended = (await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`).sort()).toEqual([`${web.code} web`, `${desktop.code} desktop`].sort());
    for (const device of [web, desktop]) {
      const rows = await sessionsOf(device.deviceId);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.revokedAt !== null && row.reason === 'admin_disable')).toBe(true);
    }
    // The phone (it moves by refresh), the device already on the new key and the device revoked earlier keep their
    // sessions (the engineer's three: its first login, the login after the rotation and the refresh after it).
    expect((await sessionsOf(phone.deviceId)).every((row) => row.revokedAt === null)).toBe(true);
    expect((await sessionsOf(moved.deviceId)).filter((row) => row.revokedAt === null)).toHaveLength(3);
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
    // One password login, naming the same device: the device goes on as itself.
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    const body = login.json() as { device: { id: string }; refreshToken: string };
    expect(body.device.id).toBe(web.deviceId);
    // Fix round 1: run again before the device's next refresh, end-sessions leaves it alone. It logged in on the new
    // master and only has not refreshed yet, so it sees the banner once, not twice.
    expect((await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId)).toEqual([]);
    // The refresh that presents this login's token records the new keys, and the device leaves the check.
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect((await devicesNeedingKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId)).toEqual([]);
  });

  it('ends the sessions of a desktop device whose escrow copy has no key recorded (a row from before M1c)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const desktop = await loginAs(env.app, company, 'treasurer', 'desktop');
    // It moved onto the new file key by refresh, but nobody knows which master wraps its escrow copy.
    await env.db.update(devices).set({ fileKeyId: masterKeyId(NEW), escrowKeyId: null }).where(eq(devices.id, desktop.deviceId));
    const ended = (await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`)).toEqual([`${desktop.code} desktop`]);
    expect((await sessionsOf(desktop.deviceId)).every((row) => row.revokedAt !== null && row.reason === 'admin_disable')).toBe(true);
  });

  it('after a second rotation ends a device that moved onto the middle key, though an older login session of it is still live: only its newest session counts (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    // Logged in on OLD and never refreshed with that token (its PIN locked out, say), then logged in on NEW and presented
    // that login's token: its rows are on NEW.
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    // A later rotation makes NEW a previous key too. The first login's session is still live and was started on another
    // master, but the device moved past it: end-sessions on NEW ends this device.
    const ended = (await endSessionsOnKey(env.db, masterKeyId(NEW))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`)).toEqual([`${web.code} web`]);
  });
});

describe('the old-key check under row security (fix round 1)', () => {
  it('refuses to run as an engaz_app member instead of reading "no device needs master key"', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // A login role in engaz_app, as the API's engaz_api is on a server: row security shows it no company's rows.
    await env.db.execute(sql.raw(`CREATE ROLE master_keys_member LOGIN PASSWORD '${MEMBER_PASSWORD}' IN ROLE engaz_app`));
    const url = new URL(env.container.getConnectionUri());
    url.username = 'master_keys_member';
    url.password = MEMBER_PASSWORD;
    const member = createDb(url.toString());
    try {
      for (const check of [devicesNeedingKey, endSessionsOnKey]) {
        await expect(check(member.db, masterKeyId(OLD))).rejects.toMatchObject({
          cause: { code: '42501', message: expect.stringMatching(/would be affected by row-level security policy/) },
        });
      }
    } finally {
      await member.pool.end();
    }
    // Nothing ran: the device is still listed, and its session still works.
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
    expect((await refreshOn(env.app, web)).statusCode).toBe(200);
  });
});
