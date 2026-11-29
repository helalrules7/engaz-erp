import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, syncQuarantine } from '@alatif/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@alatif/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTestDevice, startTestEnv, tokenFor, type TestDevice, type TestEnv } from './helpers';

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

  it('rejects uploads from unknown devices with 403', async () => {
    expect((await upload([], newId())).statusCode).toBe(403);
  });
});
