import { eq } from 'drizzle-orm';
import { devices, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { deriveDeviceEscrowKey, deriveDeviceSyncKey, encryptSyncFile } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, testConfig, type TestEnv } from './helpers';

/** D1 (review I2): two earlier rotations, newest first. */
const NEWER = '22'.repeat(32);
const OLDER = '44'.repeat(32);
let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv({ ...testConfig, previousSyncFileKeysHex: [NEWER, OLDER] });
});

afterAll(async () => {
  await env.stop();
});

async function emptyFileSealedWith(masterHex: string): Promise<{ file: string; importerToken: string }> {
  const company = await seedTestCompany(env.db, newId());
  const author = await loginAs(env.app, company, 'treasurer', 'mobile');
  const importer = await loginAs(env.app, company, 'accountant', 'desktop');
  const payload = { v: 2 as const, companyId: company.companyId, deviceId: author.deviceId, exportedAt: new Date().toISOString(), ops: [] };
  return { file: encryptSyncFile(payload, deriveDeviceSyncKey(masterHex, company.companyId, author.deviceId)), importerToken: importer.token };
}

describe('master key rotation (M1a re-review R-M6, D1)', () => {
  it('gives the escrow key of every previous master, newest first, beside the current one at a password login', async () => {
    const company = await seedTestCompany(env.db, newId());
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: company.emails.treasurer, password: TEST_PASSWORD, device: { kind: 'web' } },
    });
    const body = response.json() as { device: { id: string }; dbKeyEscrowHex: string; dbKeyEscrowPreviousHex?: string[] };
    expect(body.dbKeyEscrowHex).toBe(deriveDeviceEscrowKey(testConfig.syncFileKeyHex, company.companyId, body.device.id));
    expect(body.dbKeyEscrowPreviousHex).toEqual([NEWER, OLDER].map((master) => deriveDeviceEscrowKey(master, company.companyId, body.device.id)));
  });

  it('imports a file a device sealed before both rotations', async () => {
    const { file, importerToken } = await emptyFileSealedWith(OLDER);
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${importerToken}` }, payload: { file } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 0 });
  });

  it('still refuses a file sealed with any other key', async () => {
    const { file, importerToken } = await emptyFileSealedWith('33'.repeat(32));
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${importerToken}` }, payload: { file } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('gives the previous escrow keys in both refusals that carry an escrow key: a device revoked without wipe, a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    const revoked = await loginAs(env.app, company, 'accountant', 'web');
    const disabled = await loginAs(env.app, company, 'treasurer', 'web');
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, revoked.deviceId));
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.treasurer));
    const loginAgain = (email: string, deviceId: string) =>
      env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: TEST_PASSWORD, device: { kind: 'web', deviceId } } });
    const escrowFor = (deviceId: string) => ({
      dbKeyEscrowHex: deriveDeviceEscrowKey(testConfig.syncFileKeyHex, company.companyId, deviceId),
      dbKeyEscrowPreviousHex: [NEWER, OLDER].map((master) => deriveDeviceEscrowKey(master, company.companyId, deviceId)),
    });
    const refusedRevoked = await loginAgain(company.emails.accountant, revoked.deviceId);
    expect([refusedRevoked.statusCode, refusedRevoked.json()]).toEqual([403, { error: 'device_revoked', wipe: false, ...escrowFor(revoked.deviceId) }]);
    const refusedDisabled = await loginAgain(company.emails.treasurer, disabled.deviceId);
    expect([refusedDisabled.statusCode, refusedDisabled.json()]).toEqual([403, { error: 'user_disabled', ...escrowFor(disabled.deviceId) }]);
  });

  it('hands out the current sync-file key at every refresh, and never an escrow key (D1, A5)', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    const body = refreshed.json() as Record<string, unknown>;
    expect(body.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, keeper.companyId, keeper.deviceId));
    expect(Object.keys(body).filter((key) => key.startsWith('dbKeyEscrow'))).toEqual([]);
  });
});
