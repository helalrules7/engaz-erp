import { eq } from 'drizzle-orm';
import { journalEntries } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@engaz/domain';
import { deriveDeviceSyncKey, encryptSyncFile, type CrudOp, type SyncFilePayload } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, testConfig, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let engineerToken: string;
let accountantToken: string;
let device: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  device = await loginAs(env.app, seeded, 'engineer');
  engineerToken = device.token;
  accountantToken = (await loginAs(env.app, seeded, 'accountant', 'desktop')).token;
});

afterAll(async () => {
  await env.stop();
});

function postedVoucherOps(id: string): CrudOp[] {
  return [
    {
      op: 'PUT',
      table: 'payment_vouchers',
      id,
      data: {
        company_id: DEV_COMPANY_ID,
        device_id: device.deviceId,
        doc_number: formatDocNumber('PV', device.code, 2026, 1),
        seq: 1,
        status: 'posted',
        doc_date: '2026-11-20',
        amount: '1250.50',
        cash_account: '1101-SITE',
        expense_account: '5101-MATERIALS',
        project_id: null,
        memo: 'from a site without internet',
      },
    },
  ];
}

function fileFor(ops: CrudOp[], keyHex = device.syncFileKeyHex, deviceId = device.deviceId): string {
  return encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId, exportedAt: new Date().toISOString(), ops }, keyHex);
}

describe('sync file import', () => {
  it('applies ops from a file and stays idempotent when the same ops later arrive online', async () => {
    const id = newId();
    const ops = postedVoucherOps(id);
    const imported = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor(ops) },
    });
    expect(imported.json()).toEqual({ applied: 1, quarantined: 0 });

    const online = await env.app.inject({
      method: 'POST',
      url: '/api/sync/upload',
      headers: { authorization: `Bearer ${engineerToken}` },
      payload: { deviceId: device.deviceId, ops },
    });
    expect(online.json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(1);
  });

  it('rejects files encrypted with another key', async () => {
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor(postedVoucherOps(newId()), '22'.repeat(32)) },
    });
    expect(response.statusCode).toBe(400);
  });

  it('refuses a file whose header names another device, even with a valid key', async () => {
    const other = await loginAs(env.app, seeded, 'engineer');
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor([], device.syncFileKeyHex, other.deviceId) },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
    expect(deriveDeviceSyncKey(testConfig.syncFileKeyHex, DEV_COMPANY_ID, other.deviceId)).toBe(other.syncFileKeyHex);
  });
});

describe('sync file import: malformed input', () => {
  const post = (file: string) =>
    env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file },
    });
  const encrypt = (overrides: Record<string, unknown>) =>
    encryptSyncFile(
      { v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops: [], ...overrides } as unknown as SyncFilePayload,
      device.syncFileKeyHex,
    );

  it('returns 400 when ops is missing', async () => {
    const response = await post(encrypt({ ops: undefined }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 when deviceId is not a uuid', async () => {
    const response = await post(encrypt({ deviceId: 'not-a-uuid' }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 for garbage input', async () => {
    expect((await post('garbage')).statusCode).toBe(400);
  });

  it('returns 403 for another company', async () => {
    const response = await post(encrypt({ companyId: '00000000-0000-4000-8000-000000000002' }));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'company_mismatch' });
  });
});
