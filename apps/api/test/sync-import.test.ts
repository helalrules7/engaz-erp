import { eq } from 'drizzle-orm';
import { journalEntries } from '@alatif/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@alatif/domain';
import { encryptSyncFile, type CrudOp } from '@alatif/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTestDevice, startTestEnv, testConfig, tokenFor, type TestDevice, type TestEnv } from './helpers';

let env: TestEnv;
let engineerToken: string;
let accountantToken: string;
let device: TestDevice;

beforeAll(async () => {
  env = await startTestEnv();
  engineerToken = await tokenFor(env.app, 'eng-sami');
  accountantToken = await tokenFor(env.app, 'acc-mahmoud');
  device = await registerTestDevice(env.app, engineerToken, 'mobile');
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

function fileFor(ops: CrudOp[], keyHex = testConfig.syncFileKeyHex): string {
  return encryptSyncFile({ v: 1, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops }, keyHex);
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
});
