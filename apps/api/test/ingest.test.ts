import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, syncQuarantine } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTestDevice, startTestEnv, testConfig, tokenFor, type TestDevice, type TestEnv } from './helpers';

let env: TestEnv;
let token: string;
let device: TestDevice;

beforeAll(async () => {
  env = await startTestEnv();
  await env.db.insert(periods).values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
  ]);
  token = await tokenFor(env.app, 'eng-karim');
  device = await registerTestDevice(env.app, token, 'mobile');
});

afterAll(async () => {
  await env.stop();
});

function voucherData(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    company_id: DEV_COMPANY_ID,
    device_id: device.deviceId,
    doc_number: null,
    seq: null,
    status: 'draft',
    doc_date: '2026-11-28',
    amount: '48600.00',
    cash_account: '1101-SITE',
    expense_account: '5201-LABOR',
    project_id: null,
    memo: 'يوميات',
    ...overrides,
  };
}

async function upload(ops: unknown[], deviceId = device.deviceId) {
  return env.app.inject({
    method: 'POST',
    url: '/api/sync/upload',
    headers: { authorization: `Bearer ${token}` },
    payload: { deviceId, ops },
  });
}

describe('sync upload', () => {
  it('stores a draft, posts it, and stays idempotent when the same ops arrive twice', async () => {
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 1);
    const ops = [
      { op: 'PUT', table: 'payment_vouchers', id, data: voucherData() },
      { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: number, seq: 1 } },
    ];
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });

    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    const entries = await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id));
    expect(entries).toHaveLength(1);
    const lines = await env.db.select().from(journalLines).where(eq(journalLines.entryId, entries[0]!.id));
    lines.sort((a, b) => a.lineNo - b.lineNo);
    expect(lines.map((line) => [line.debit, line.credit])).toEqual([
      ['48600.00', '0.00'],
      ['0.00', '48600.00'],
    ]);
  });

  it('quarantines a posted voucher dated in a closed period and does not post it', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_date: '2026-10-30', doc_number: formatDocNumber('PV', device.code, 2026, 2), seq: 2 });
    expect((await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }])).json()).toEqual({ applied: 0, quarantined: 1 });

    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(0);
    const held = await env.db
      .select()
      .from(syncQuarantine)
      .where(and(eq(syncQuarantine.rowId, id), eq(syncQuarantine.reason, 'period_closed')));
    expect(held).toHaveLength(1);
  });

  it('quarantines a voucher whose number does not match the device series', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_number: 'PV-M99-2026-000003', seq: 3 });
    expect((await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }])).json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.quarantineReason).toBe('bad_number');
    expect(voucher?.docNumber).toBeNull();
  });

  it('quarantines rows that claim to come from another device and does not store them', async () => {
    const other = await registerTestDevice(env.app, token, 'mobile');
    const id = newId();
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ device_id: other.deviceId }) }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id))).toHaveLength(0);
  });

  it('refuses to change a posted voucher', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_number: formatDocNumber('PV', device.code, 2026, 4), seq: 4 });
    await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }]);
    const response = await upload([{ op: 'PATCH', table: 'payment_vouchers', id, data: { amount: '1.00' } }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.amount).toBe('48600.00');
  });

  it('ignores client journal rows because the server recomputes postings', async () => {
    const response = await upload([{ op: 'PUT', table: 'journal_entries', id: newId(), data: { document_id: newId() } }]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 0 });
  });

  it('holds writes to read-only tables', async () => {
    const response = await upload([{ op: 'PATCH', table: 'periods', id: newId(), data: { status: 'open' } }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
  });

  async function quarantineReasons(id: string): Promise<string[]> {
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id));
    return rows.map((row) => row.reason);
  }

  async function expectInvalid(overrides: Record<string, unknown>): Promise<void> {
    const id = newId();
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData(overrides) }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id))).toHaveLength(0);
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(0);
    expect(await quarantineReasons(id)).toEqual(['invalid_payload']);
  }

  const posted = (seq: number, overrides: Record<string, unknown> = {}) =>
    voucherData({ status: 'posted', doc_number: formatDocNumber('PV', device.code, 2026, seq), seq, ...overrides });

  it('quarantines zero and negative amounts', async () => {
    await expectInvalid(posted(10, { amount: '0.00' }));
    await expectInvalid(posted(11, { amount: '-5.00' }));
  });

  it('quarantines an out-of-range seq', async () => {
    await expectInvalid({ status: 'posted', seq: 1000000, doc_number: 'PV-X' });
  });

  it('quarantines impossible calendar dates without a 500', async () => {
    await expectInvalid(posted(12, { doc_date: '2026-02-30' }));
    await expectInvalid(posted(13, { doc_date: '2026-13-01' }));
  });

  it('quarantines an amount with 17 integer digits', async () => {
    await expectInvalid(posted(14, { amount: '12345678901234567.00' }));
  });

  it('stores a draft without a number even when it carries another voucher\'s number', async () => {
    const postedId = newId();
    const number = formatDocNumber('PV', device.code, 2026, 20);
    await upload([{ op: 'PUT', table: 'payment_vouchers', id: postedId, data: posted(20) }]);
    const [setup] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, postedId));
    expect(setup?.status).toBe('posted');
    expect(setup?.docNumber).toBe(number);
    const draftId = newId();
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id: draftId, data: voucherData({ doc_number: number, seq: 20 }) }]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 0 });
    const [draft] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, draftId));
    expect(draft?.status).toBe('draft');
    expect(draft?.docNumber).toBeNull();
    expect(draft?.seq).toBeNull();
  });

  it('quarantines a malformed op and still applies the rest of the batch', async () => {
    const good = newId();
    const response = await upload([
      { op: 'PUT', table: 'payment_vouchers', id: 'not-a-uuid', data: voucherData() },
      { op: 'PUT', table: 'payment_vouchers', id: good, data: voucherData() },
    ]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, good))).toHaveLength(1);
    expect(await quarantineReasons('not-a-uuid')).toEqual(['invalid_payload']);
  });

  it('keeps a second device of the same company from overwriting a draft', async () => {
    const id = newId();
    await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData() }]);
    const other = await registerTestDevice(env.app, token, 'mobile');
    const response = await upload(
      [{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ device_id: other.deviceId, amount: '1.00' }) }],
      other.deviceId,
    );
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [row] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(row?.amount).toBe('48600.00');
    expect(row?.deviceId).toBe(device.deviceId);
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('keeps a device of another company from overwriting a row', async () => {
    const id = newId();
    await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData() }]);
    const otherCompany = newId();
    const otherToken = await tokenFor(env.app, 'eng-karim', otherCompany);
    const otherDevice = await registerTestDevice(env.app, otherToken, 'mobile');
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/sync/upload',
      headers: { authorization: `Bearer ${otherToken}` },
      payload: {
        deviceId: otherDevice.deviceId,
        ops: [{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ company_id: otherCompany, device_id: otherDevice.deviceId, amount: '1.00' }) }],
      },
    });
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [row] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(row?.companyId).toBe(DEV_COMPANY_ID);
    expect(row?.amount).toBe('48600.00');
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id));
    // RLS hides company A's row, so the insert hits the primary key: the id belongs to a row this company cannot see.
    expect(rows.map((r) => r.reason)).toEqual(['id_conflict']);
  });

  it('quarantines a null op and still applies the rest of the batch', async () => {
    const good = newId();
    const response = await upload([null, { op: 'PUT', table: 'payment_vouchers', id: good, data: voucherData() }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, good))).toHaveLength(1);
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, ''));
    expect(rows.some((row) => row.reason === 'invalid_payload' && row.tableName === 'unknown')).toBe(true);
  });

  it('quarantines a NUL character in a draft without failing the batch', async () => {
    const id = newId();
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ memo: 'a\u0000b' }) }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id))).toHaveLength(0);
    expect(await quarantineReasons(id)).toEqual(['invalid_payload']);
  });

  it('quarantines a posted voucher dated before year 2000', async () => {
    await expectInvalid(posted(15, { doc_date: '1999-12-31' }));
  });

  it('quarantines a posted voucher with a lone surrogate in a closed period without a 500', async () => {
    const id = newId();
    const data = posted(30, { doc_date: '2026-10-15', memo: 'a\ud83db' });
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(voucher?.memo).toBe('a\uFFFDb');
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('replays a posted voucher with a lone surrogate without an immutable_document quarantine', async () => {
    const id = newId();
    const ops = [{ op: 'PUT', table: 'payment_vouchers', id, data: posted(31, { doc_date: '2026-10-16', memo: 'a\ud83db' }) }];
    expect((await upload(ops)).json()).toEqual({ applied: 0, quarantined: 1 });
    const replay = await upload(ops);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('quarantines a malformed op whose table has a lone surrogate without a 500', async () => {
    const rowId = `bad-${newId()}`;
    const response = await upload([{ op: 'PUT', table: 'x\ud800', id: rowId }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, rowId));
    expect(rows.map((row) => [row.reason, row.tableName])).toEqual([['invalid_payload', 'x\uFFFD']]);
  });

  it('rejects uploads from unknown devices with 403', async () => {
    expect((await upload([], newId())).statusCode).toBe(403);
  });
});

describe('per-device ingest serialization', () => {
  async function importFile(ops: CrudOp[]) {
    const file = encryptSyncFile(
      { v: 1, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops },
      testConfig.syncFileKeyHex,
    );
    return env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${token}` }, payload: { file } });
  }

  function postingOps(id: string, seq: number): { number: string; draft: CrudOp; post: CrudOp } {
    const number = formatDocNumber('PV', device.code, 2026, seq);
    return {
      number,
      draft: { op: 'PUT', table: 'payment_vouchers', id, data: voucherData() },
      post: { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: number, seq } },
    };
  }

  async function expectPostedOnce(id: string, number: string): Promise<void> {
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(1);
  }

  it('keeps a voucher posted when a stale sync-file draft races the online upload', async () => {
    for (let round = 0; round < 10; round += 1) {
      const id = newId();
      const { number, draft, post } = postingOps(id, 100 + round);
      const [online, imported] = await Promise.all([upload([draft, post]), importFile([draft])]);
      expect(online.json()).toEqual({ applied: 2, quarantined: 0 });
      expect(imported.json()).toEqual({ applied: 1, quarantined: 0 });
      await expectPostedOnce(id, number);
    }
  });

  it('keeps a voucher posted when a stale sync-file draft arrives after posting', async () => {
    const id = newId();
    const { number, draft, post } = postingOps(id, 120);
    expect((await upload([draft, post])).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await importFile([draft])).json()).toEqual({ applied: 1, quarantined: 0 });
    await expectPostedOnce(id, number);
  });
});
