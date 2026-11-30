import { eq } from 'drizzle-orm';
import { auditLog, devices, journalEntries, withTenant, journalLines, paymentVouchers, periods, syncQuarantine } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, journalEntryId, journalLineId, newId, postPaymentVoucher } from '@engaz/domain';
import { writeVoucher } from '../src/ingest/vouchers';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCashBox, loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let device: TestSession;
let cashBoxId: string;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  await env.db.insert(periods).values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
  ]);
  device = await loginAs(env.app, seeded, 'treasurer');
  cashBoxId = await addCashBox(env.db, device);
});

afterAll(async () => {
  await env.stop();
});

function voucherData(overrides: Record<string, unknown> = {}, as: TestSession = device, boxId = cashBoxId): Record<string, unknown> {
  return {
    company_id: as.companyId,
    device_id: as.deviceId,
    doc_number: null,
    seq: null,
    status: 'draft',
    doc_date: '2026-11-28',
    amount: '48600.00',
    cash_box_id: boxId,
    cash_account: '1101-SITE',
    expense_account: '5201-LABOR',
    project_id: null,
    memo: 'يوميات',
    rev: 1,
    created_at: '2026-11-28T08:00:00.000Z',
    ...overrides,
  };
}

const posted = (seq: number, overrides: Record<string, unknown> = {}, as: TestSession = device, boxId = cashBoxId) =>
  voucherData({ status: 'posted', doc_number: formatDocNumber('PV', as.code, 2026, seq), seq, ...overrides }, as, boxId);

const put = (id: string, data: Record<string, unknown>) => ({ op: 'PUT', table: 'payment_vouchers', id, data });
const patch = (id: string, data: Record<string, unknown>) => ({ op: 'PATCH', table: 'payment_vouchers', id, data });

async function upload(ops: unknown[], as: Pick<TestSession, 'token' | 'deviceId'> = device) {
  return env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${as.token}` }, payload: { deviceId: as.deviceId, ops } });
}

async function stored(id: string) {
  const [row] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
  return row;
}

async function entriesOf(id: string) {
  return env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id));
}

async function quarantineReasons(id: string): Promise<string[]> {
  const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id));
  return rows.map((row) => row.reason);
}

describe('sync upload', () => {
  it('stores a draft, posts it, and stays idempotent when the same ops arrive twice', async () => {
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 1);
    const ops = [put(id, voucherData()), patch(id, { status: 'posted', doc_number: number, seq: 1, rev: 2 })];
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    expect(voucher?.rev).toBe(2);
    const entries = await entriesOf(id);
    expect(entries).toHaveLength(1);
    const lines = await env.db.select().from(journalLines).where(eq(journalLines.entryId, entries[0]!.id));
    lines.sort((a, b) => a.lineNo - b.lineNo);
    expect(lines.map((line) => [line.debit, line.credit])).toEqual([
      ['48600.00', '0.00'],
      ['0.00', '48600.00'],
    ]);
  });

  it('holds a posted voucher dated in a closed period, keeps its number, does not post it', async () => {
    const id = newId();
    expect((await upload([put(id, posted(2, { doc_date: '2026-10-30' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(voucher?.docNumber).toBe(formatDocNumber('PV', device.code, 2026, 2));
    expect(await entriesOf(id)).toHaveLength(0);
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('holds a voucher whose number does not match the device series, without the number', async () => {
    const id = newId();
    expect((await upload([put(id, posted(3, { doc_number: 'PV-M99-2026-000003' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('bad_number');
    expect(voucher?.docNumber).toBeNull();
  });

  it('drops a draft that claims another device', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const id = newId();
    expect((await upload([put(id, voucherData({ device_id: other.deviceId }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await stored(id)).toBeUndefined();
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('refuses to change a posted voucher', async () => {
    const id = newId();
    await upload([put(id, posted(4))]);
    expect((await upload([patch(id, { amount: '1.00', rev: 2 })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['immutable_document']);
  });

  it('accepts, without storing, a well-formed entry for a document the server lacks', async () => {
    const entryId = newId();
    const response = await upload([{ op: 'PUT', table: 'journal_entries', id: entryId, data: { company_id: device.companyId, document_id: newId(), posting_version: 1, entry_date: '2026-11-28' } }]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.id, entryId))).toHaveLength(0);
  });

  it('holds a malformed journal entry row as invalid_payload', async () => {
    const entryId = newId();
    expect((await upload([{ op: 'PUT', table: 'journal_entries', id: entryId, data: { company_id: device.companyId, posting_version: 1 } }])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(entryId)).toEqual(['invalid_payload']);
  });

  it('holds writes to read-only tables and unknown tables', async () => {
    const ops = ['periods', 'cash_boxes', 'users', 'projects', 'nope'].map((table) => ({ op: 'PATCH', table, id: newId(), data: { name: 'x' } }));
    expect((await upload(ops)).json()).toEqual({ applied: 0, quarantined: 5 });
    expect(await quarantineReasons(ops[4]!.id)).toEqual(['unknown_table']);
    expect(await quarantineReasons(ops[1]!.id)).toEqual(['read_only_table']);
  });

  // Factories, not rows: the table is built when describe() runs, before beforeAll has set `device` (review I2).
  it.each([
    ['a zero amount', () => posted(10, { amount: '0.00' })],
    ['a negative amount', () => posted(11, { amount: '-5.00' })],
    ['an impossible date', () => posted(12, { doc_date: '2026-02-30' })],
    ['month 13', () => posted(13, { doc_date: '2026-13-01' })],
    ['17 integer digits', () => posted(14, { amount: '12345678901234567.00' })],
    ['a date before 2000', () => posted(15, { doc_date: '1999-12-31' })],
    ['an out-of-range seq', () => voucherData({ status: 'posted', seq: 1_000_000, doc_number: 'PV-X' })],
  ])('keeps a posted voucher with %s as a quarantined row (M0 report task 1.7)', async (_label, data) => {
    const id = newId();
    const response = await upload([put(id, data())]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('invalid_payload');
    expect(await entriesOf(id)).toHaveLength(0);
  });

  it('keeps an invalid draft as a quarantined row with its valid fields, and records why (review I1)', async () => {
    const nul = newId();
    const zero = newId();
    expect((await upload([put(nul, voucherData({ memo: 'a\u0000b' })), put(zero, voucherData({ amount: '0' }))])).json()).toEqual({ applied: 0, quarantined: 2 });
    const held = await stored(nul);
    expect(held?.status).toBe('quarantined');
    expect(held?.heldStatus).toBe('draft');
    expect(held?.memo).toBeNull();
    expect(held?.amount).toBe('48600.00');
    expect((await stored(zero))?.amount).toBeNull();
    expect(await quarantineReasons(nul)).toEqual(['invalid_payload']);
  });

  it('stores two held vouchers that carry the same junk number, without the number (review M2)', async () => {
    const first = newId();
    const second = newId();
    const junk = { amount: '0.00', doc_number: 'PV-JUNK', seq: 7 };
    expect((await upload([put(first, posted(70, junk)), put(second, posted(71, junk))])).json()).toEqual({ applied: 0, quarantined: 2 });
    expect((await stored(first))?.docNumber).toBeNull();
    expect((await stored(second))?.status).toBe('quarantined');
  });

  it("stores a draft without a number even when it carries another voucher's number", async () => {
    const postedId = newId();
    const number = formatDocNumber('PV', device.code, 2026, 20);
    await upload([put(postedId, posted(20))]);
    expect((await stored(postedId))?.docNumber).toBe(number);
    const draftId = newId();
    expect((await upload([put(draftId, voucherData({ doc_number: number, seq: 20 }))])).json()).toEqual({ applied: 1, quarantined: 0 });
    const draft = await stored(draftId);
    expect(draft?.status).toBe('draft');
    expect(draft?.docNumber).toBeNull();
    expect(draft?.seq).toBeNull();
  });

  it('quarantines a malformed op and a null op, and still applies the rest of the batch', async () => {
    const good = newId();
    const response = await upload([put('not-a-uuid', voucherData()), null, put(good, voucherData())]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 2 });
    expect(await stored(good)).toBeDefined();
    expect(await quarantineReasons('not-a-uuid')).toEqual(['invalid_payload']);
  });

  it('quarantines a malformed op whose table has a lone surrogate without a 500', async () => {
    const rowId = `bad-${newId()}`;
    const response = await upload([{ op: 'PUT', table: 'x\ud800', id: rowId }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, rowId));
    expect(rows.map((row) => [row.reason, row.tableName])).toEqual([['invalid_payload', 'x�']]);
  });

  it('keeps a second device of the same company from overwriting a draft', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const response = await upload([put(id, voucherData({ amount: '1.00', rev: 2 }, other, otherBox))], other);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('keeps a device of another company from overwriting a row (RLS + primary key)', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const otherSeed = await seedTestCompany(env.db, newId());
    const other = await loginAs(env.app, otherSeed, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const response = await upload([put(id, voucherData({ amount: '1.00' }, other, otherBox))], other);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const row = await stored(id);
    expect(row?.companyId).toBe(DEV_COMPANY_ID);
    expect(row?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['id_conflict']);
  });

  it('holds a posted voucher with a lone surrogate in a closed period without a 500', async () => {
    const id = newId();
    const response = await upload([put(id, posted(30, { doc_date: '2026-10-15', memo: 'a\ud83db' }))]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(voucher?.memo).toBe('a�b');
  });

  it('replays a held voucher without a second quarantine', async () => {
    const id = newId();
    const ops = [put(id, posted(31, { doc_date: '2026-10-16', memo: 'a\ud83db' }))];
    expect((await upload(ops)).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await upload(ops)).json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('stores a draft whose NULL columns PowerSync dropped from the PUT, and applies its replay', async () => {
    const id = newId();
    const { doc_number: _number, seq: _seq, project_id: _project, memo: _memo, ...data } = voucherData();
    expect((await upload([put(id, data)])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await stored(id)).toMatchObject({ status: 'draft', docNumber: null, seq: null, projectId: null, memo: null });
    expect((await upload([put(id, data)])).json()).toEqual({ applied: 1, quarantined: 0 });
  });

  it('rejects uploads whose body names another device', async () => {
    expect((await upload([], { token: device.token, deviceId: newId() })).statusCode).toBe(403);
  });
});

describe('op identity: rev and tombstones (M0 report task 1.3)', () => {
  it('replays an edited draft after posting without a false quarantine', async () => {
    const id = newId();
    const created = put(id, voucherData({ amount: '100.00' }));
    const edited = patch(id, { amount: '200.00', rev: 2 });
    const posting = patch(id, { status: 'posted', doc_number: formatDocNumber('PV', device.code, 2026, 40), seq: 40, rev: 3 });
    expect((await upload([created, edited, posting])).json()).toEqual({ applied: 3, quarantined: 0 });
    expect((await upload([created, edited])).json()).toEqual({ applied: 2, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.amount).toBe('200.00');
    expect(await quarantineReasons(id)).toEqual([]);
  });

  it('ignores a stale draft from a late sync file after a newer edit', async () => {
    const id = newId();
    const created = put(id, voucherData({ amount: '100.00' }));
    await upload([created]);
    await upload([patch(id, { amount: '300.00', rev: 2 })]);
    expect((await upload([created])).json()).toEqual({ applied: 1, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.amount).toBe('300.00');
    expect(voucher?.rev).toBe(2);
  });

  it('keeps a discarded draft discarded when an older write arrives late', async () => {
    const id = newId();
    const created = put(id, voucherData());
    await upload([created, patch(id, { status: 'discarded', rev: 2 })]);
    expect((await upload([created])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await stored(id))?.status).toBe('discarded');
  });

  it('quarantines a raw DELETE without touching the row', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    expect((await upload([{ op: 'DELETE', table: 'payment_vouchers', id }])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.status).toBe('draft');
    expect(await quarantineReasons(id)).toEqual(['delete_not_allowed']);
  });

  it('flags the same rev with different content as rev_conflict', async () => {
    const id = newId();
    await upload([put(id, voucherData({ amount: '100.00' }))]);
    expect((await upload([put(id, voucherData({ amount: '999.00' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('100.00');
    expect(await quarantineReasons(id)).toEqual(['rev_conflict']);
  });

  it('flags the same rev with a different status as rev_conflict', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    expect((await upload([patch(id, { status: 'discarded', rev: 1 })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.status).toBe('draft');
    expect(await quarantineReasons(id)).toEqual(['rev_conflict']);
  });

  it('quarantines a write without rev', async () => {
    const id = newId();
    expect((await upload([put(id, voucherData({ rev: undefined }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['invalid_payload']);
  });

  it('stores the device created_at next to the server received_at', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const voucher = await stored(id);
    expect(voucher?.createdAt?.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    expect(Date.now() - (voucher?.receivedAt.getTime() ?? 0)).toBeLessThan(60_000);
  });
});

describe('permissions and ownership in ingest (spec 8.1, 5.4)', () => {
  it('holds a posted voucher from a box this device does not own, as a quarantined row with its number', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const id = newId();
    expect((await upload([put(id, posted(50, {}, device, otherBox))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('not_owner');
    expect(voucher?.docNumber).toBe(formatDocNumber('PV', device.code, 2026, 50));
  });

  it('holds an engineer voucher outside their projects and accepts one on their project (A9)', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const custody = await addCashBox(env.db, engineer, { kind: 'custody', accountCode: '1301-ENG', projectId: seeded.projects.p1 });
    const outside = newId();
    const inside = newId();
    const response = await upload(
      [
        put(outside, posted(1, { project_id: seeded.projects.p2, cash_account: '1301-ENG' }, engineer, custody)),
        put(inside, posted(2, { project_id: seeded.projects.p1, cash_account: '1301-ENG' }, engineer, custody)),
      ],
      engineer,
    );
    expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
    expect((await stored(outside))?.quarantineReason).toBe('out_of_scope');
    expect((await stored(inside))?.status).toBe('posted');
  });

  it('holds any voucher from an auditor device', async () => {
    const auditor = await loginAs(env.app, seeded, 'auditor');
    const box = await addCashBox(env.db, auditor);
    const id = newId();
    expect((await upload([put(id, posted(1, {}, auditor, box))], auditor)).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('forbidden');
  });

  it('holds a posted voucher whose cash account does not match its box', async () => {
    const id = newId();
    expect((await upload([put(id, posted(51, { cash_account: '1999-OTHER' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('invalid_payload');
  });

  it('holds a voucher on an unknown cash box', async () => {
    const id = newId();
    expect((await upload([put(id, posted(52, {}, device, newId()))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('unknown_cash_box');
  });

  it('holds a voucher whose project or cash box belongs to another company (Task 9 review)', async () => {
    const otherSeed = await seedTestCompany(env.db, newId());
    const otherBox = await addCashBox(env.db, await loginAs(env.app, otherSeed, 'treasurer'));
    const foreignProject = newId();
    const foreignBox = newId();
    const response = await upload([put(foreignProject, posted(54, { project_id: otherSeed.projects.p1 })), put(foreignBox, posted(55, {}, device, otherBox))]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    const project = await stored(foreignProject);
    expect(project?.status).toBe('quarantined');
    expect(project?.quarantineReason).toBe('out_of_scope');
    expect(project?.docNumber).toBe(formatDocNumber('PV', device.code, 2026, 54));
    expect(await entriesOf(foreignProject)).toHaveLength(0);
    expect((await stored(foreignBox))?.quarantineReason).toBe('unknown_cash_box');
    expect(await entriesOf(foreignBox)).toHaveLength(0);
  });

  it('keeps a held draft and its later posting as one quarantined row with amount and number (review I1)', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 53);
    expect((await upload([put(id, voucherData({}, device, otherBox))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await upload([patch(id, { status: 'posted', doc_number: number, seq: 53, rev: 2 })])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.heldStatus).toBe('posted');
    expect(voucher?.quarantineReason).toBe('not_owner');
    expect(voucher?.amount).toBe('48600.00');
    expect(voucher?.docNumber).toBe(number);
    expect(await quarantineReasons(id)).toEqual(['not_owner', 'not_owner']);
  });

  it('stores held vouchers without a number another voucher already has, so the unique number never drops the held row', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const appliedId = newId();
    const number = formatDocNumber('PV', device.code, 2026, 56);
    expect((await upload([put(appliedId, posted(56))])).json()).toEqual({ applied: 1, quarantined: 0 });
    const heldDraft = newId();
    const heldPosted = newId();
    const response = await upload([put(heldDraft, voucherData({ doc_number: number, seq: 56 }, device, otherBox)), put(heldPosted, posted(56, {}, device, otherBox))]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    for (const id of [heldDraft, heldPosted]) {
      const voucher = await stored(id);
      expect(voucher?.status).toBe('quarantined');
      expect(voucher?.quarantineReason).toBe('not_owner');
      expect(voucher?.docNumber).toBeNull();
    }
    expect((await stored(appliedId))?.docNumber).toBe(number);
  });

  it('keeps the project on a held engineer draft that is posted later (review I1, A15)', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const custody = await addCashBox(env.db, engineer, { kind: 'custody', accountCode: '1301-ENG2', projectId: seeded.projects.p1 });
    const id = newId();
    const draft = voucherData({ project_id: seeded.projects.p2, cash_account: '1301-ENG2' }, engineer, custody);
    expect((await upload([put(id, draft)], engineer)).json()).toEqual({ applied: 0, quarantined: 1 });
    const number = formatDocNumber('PV', engineer.code, 2026, 3);
    expect((await upload([patch(id, { status: 'posted', doc_number: number, seq: 3, rev: 2 })], engineer)).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.quarantineReason).toBe('out_of_scope');
    expect(voucher?.projectId).toBe(seeded.projects.p2);
    expect(voucher?.docNumber).toBe(number);
  });

  it('stores a posted voucher from the file of a device revoked without wipe as a quarantined row with its number (A6, C3)', async () => {
    const retired = await loginAs(env.app, seeded, 'treasurer');
    const box = await addCashBox(env.db, retired);
    const id = newId();
    const op: CrudOp = { op: 'PUT', table: 'payment_vouchers', id, data: posted(1, {}, retired, box) };
    const file = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: retired.deviceId, exportedAt: new Date().toISOString(), ops: [op] }, retired.syncFileKeyHex);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, retired.deviceId));
    const hq = await loginAs(env.app, seeded, 'accountant', 'desktop');
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${hq.token}` }, payload: { file } });
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('device_revoked');
    expect(voucher?.docNumber).toBe(formatDocNumber('PV', retired.code, 2026, 1));
    expect(await entriesOf(id)).toHaveLength(0);
  });
});

describe('held import and the append-only tables', () => {
  it('quarantines journal and audit ops from a device revoked without wipe and applies none', async () => {
    const retired = await loginAs(env.app, seeded, 'treasurer');
    const entryId = newId();
    const lineId = newId();
    const auditId = newId();
    const ops: CrudOp[] = [
      { op: 'PUT', table: 'journal_entries', id: entryId, data: { company_id: DEV_COMPANY_ID, document_id: newId(), posting_version: 1, entry_date: '2026-11-28' } },
      { op: 'PUT', table: 'journal_lines', id: lineId, data: { company_id: DEV_COMPANY_ID, entry_id: entryId, line_no: 1, account: '1101-SITE', project_id: null, debit: '1.00', credit: '0.00' } },
      {
        op: 'PUT',
        table: 'audit_log',
        id: auditId,
        data: { company_id: DEV_COMPANY_ID, user_id: retired.userId, device_id: retired.deviceId, action: 'pv.create', table_name: 'payment_vouchers', row_id: newId(), before: null, after: null, device_at: '2026-11-28T08:00:00.000Z', server_at: null },
      },
    ];
    const file = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: retired.deviceId, exportedAt: new Date().toISOString(), ops }, retired.syncFileKeyHex);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, retired.deviceId));
    const hq = await loginAs(env.app, seeded, 'accountant', 'desktop');
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${hq.token}` }, payload: { file } });
    expect(response.json()).toEqual({ applied: 0, quarantined: 3 });
    for (const id of [entryId, lineId, auditId]) expect(await quarantineReasons(id)).toEqual(['device_revoked']);
    expect(await env.db.select().from(auditLog).where(eq(auditLog.id, auditId))).toHaveLength(0);
  });
});

describe('per-device ingest serialization', () => {
  let hq: TestSession | undefined;

  async function importFile(ops: CrudOp[]) {
    const file = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops }, device.syncFileKeyHex);
    hq ??= await loginAs(env.app, seeded, 'accountant', 'desktop');
    return env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${hq.token}` }, payload: { file } });
  }

  function postingOps(id: string, seq: number): { number: string; draft: CrudOp; post: CrudOp } {
    const number = formatDocNumber('PV', device.code, 2026, seq);
    return {
      number,
      draft: { op: 'PUT', table: 'payment_vouchers', id, data: voucherData() },
      post: { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: number, seq, rev: 2 } },
    };
  }

  async function expectPostedOnce(id: string, number: string): Promise<void> {
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    expect(await entriesOf(id)).toHaveLength(1);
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

describe('Task 13 polish (fix round 1)', () => {
  it('keeps a held draft open when a later op carries an invalid status', async () => {
    const id = newId();
    expect((await upload([put(id, voucherData({ amount: '0' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await upload([patch(id, { status: 'quarantined', rev: 2 })])).json()).toEqual({ applied: 0, quarantined: 1 });
    const held = await stored(id);
    expect([held?.status, held?.heldStatus, held?.rev]).toEqual(['quarantined', 'draft', 2]);
    expect((await upload([patch(id, { amount: '100.00', rev: 3 })])).json()).toEqual({ applied: 1, quarantined: 0 });
    const fixed = await stored(id);
    expect([fixed?.status, fixed?.heldStatus, fixed?.quarantineReason, fixed?.amount]).toEqual(['draft', null, null, '100.00']);
  });

  it('applies a held draft on a newer valid rev, then posts it with one journal entry', async () => {
    const id = newId();
    expect((await upload([put(id, voucherData({ amount: '0' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('invalid_payload');
    expect((await upload([patch(id, { amount: '100.00', rev: 2 })])).json()).toEqual({ applied: 1, quarantined: 0 });
    const draft = await stored(id);
    expect([draft?.status, draft?.quarantineReason, draft?.heldStatus]).toEqual(['draft', null, null]);
    const number = formatDocNumber('PV', device.code, 2026, 80);
    expect((await upload([patch(id, { status: 'posted', doc_number: number, seq: 80, rev: 3 })])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await stored(id))?.status).toBe('posted');
    expect(await entriesOf(id)).toHaveLength(1);
  });

  it('ignores server-owned columns echoed from a downloaded row', async () => {
    const id = newId();
    const response = await upload([
      put(id, voucherData({ held_status: 'posted', quarantine_reason: 'period_closed', received_at: '2020-01-01T00:00:00.000Z' })),
    ]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 0 });
    const row = await stored(id);
    expect([row?.status, row?.heldStatus, row?.quarantineReason]).toEqual(['draft', null, null]);
    expect(row?.receivedAt?.getUTCFullYear()).not.toBe(2020);
  });

  it('writeVoucher throws when the guarded update matches no row', async () => {
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 81);
    expect((await upload([put(id, posted(81))])).json()).toEqual({ applied: 1, quarantined: 0 });
    const existing = (await stored(id))!;
    expect(number).toBe(existing.docNumber);
    const ctx = {
      companyId: device.companyId,
      deviceId: device.deviceId,
      deviceCode: device.code,
      principal: { userId: device.userId, companyId: device.companyId, deviceId: device.deviceId, role: 'treasurer' as const, projectIds: [], approvalLimit: '0.00' },
      holdReason: null,
    };
    const next = { ...existing, rev: existing.rev + 1 };
    delete (next as { id?: string }).id;
    await expect(withTenant(env.db, device.companyId, (tx) => writeVoucher(tx, ctx, id, existing, next))).rejects.toThrow();
  });
});

describe('device journal rows (spec 5.5, M0 report task 1.10)', () => {
  function journalOps(id: string, data: Record<string, unknown>, tamper?: (lines: Record<string, unknown>[]) => void): unknown[] {
    const entry = postPaymentVoucher({
      id,
      docDate: String(data.doc_date),
      amount: String(data.amount),
      cashAccount: String(data.cash_account),
      expenseAccount: String(data.expense_account),
      projectId: (data.project_id as string | null) ?? null,
    });
    const lines: Record<string, unknown>[] = entry.lines.map((line) => ({
      company_id: device.companyId,
      entry_id: line.entryId,
      line_no: line.lineNo,
      account: line.account,
      project_id: line.projectId,
      debit: line.debit,
      credit: line.credit,
    }));
    tamper?.(lines);
    return [
      { op: 'PUT', table: 'journal_entries', id: entry.id, data: { company_id: device.companyId, document_id: id, posting_version: 1, entry_date: entry.entryDate, created_at: '2026-11-28T08:00:00.000Z' } },
      ...entry.lines.map((line, index) => ({ op: 'PUT', table: 'journal_lines', id: line.id, data: lines[index] })),
    ];
  }

  it('accepts device journal rows that match the server entry', async () => {
    const id = newId();
    const data = posted(60);
    expect((await upload([put(id, data), ...journalOps(id, data)])).json()).toEqual({ applied: 4, quarantined: 0 });
  });

  it('quarantines a device journal line that differs from the server entry and keeps the server line', async () => {
    const id = newId();
    const data = posted(61);
    const response = await upload([put(id, data), ...journalOps(id, data, (lines) => { lines[0]!.debit = '1.00'; })]);
    expect(response.json()).toEqual({ applied: 3, quarantined: 1 });
    const lineId = journalLineId(journalEntryId(id, 1), 1);
    expect(await quarantineReasons(lineId)).toEqual(['entry_mismatch']);
    const [line] = await env.db.select().from(journalLines).where(eq(journalLines.id, lineId));
    expect(line?.debit).toBe('48600.00');
  });

  it('ignores journal rows of a voucher the server held', async () => {
    const id = newId();
    const data = posted(62, { doc_date: '2026-10-20' });
    expect((await upload([put(id, data), ...journalOps(id, data)])).json()).toEqual({ applied: 3, quarantined: 1 });
    expect(await entriesOf(id)).toHaveLength(0);
  });

  it('refuses to update or delete journal rows', async () => {
    const lineId = newId();
    const entryId = newId();
    const response = await upload([
      { op: 'PATCH', table: 'journal_lines', id: lineId, data: { debit: '1.00' } },
      { op: 'DELETE', table: 'journal_entries', id: entryId },
    ]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    expect(await quarantineReasons(lineId)).toEqual(['append_only']);
    expect(await quarantineReasons(entryId)).toEqual(['append_only']);
  });

  it('accepts device journal lines whose NULL project_id PowerSync dropped from the PUT', async () => {
    const id = newId();
    const data = posted(68);
    const ops = journalOps(id, data, (lines) => {
      for (const line of lines) delete line.project_id;
    });
    expect((await upload([put(id, data), ...ops])).json()).toEqual({ applied: 4, quarantined: 0 });
  });

  it('compares money exactly: 48600 equals 48600.00', async () => {
    const id = newId();
    const data = posted(63);
    expect((await upload([put(id, data), ...journalOps(id, data, (lines) => { lines[0]!.debit = '48600'; })])).json()).toEqual({ applied: 4, quarantined: 0 });
  });

  it('does not round a device amount into a match: 48600.004 is a mismatch', async () => {
    const id = newId();
    const data = posted(64);
    expect((await upload([put(id, data), ...journalOps(id, data, (lines) => { lines[0]!.debit = '48600.004'; })])).json()).toEqual({ applied: 3, quarantined: 1 });
    expect(await quarantineReasons(journalLineId(journalEntryId(id, 1), 1))).toEqual(['entry_mismatch']);
  });

  it('holds a journal entry header that differs from the server entry', async () => {
    const id = newId();
    const data = posted(65);
    const ops = journalOps(id, data) as { data: Record<string, unknown> }[];
    ops[0]!.data.entry_date = '2026-11-01';
    expect((await upload([put(id, data), ...ops])).json()).toEqual({ applied: 3, quarantined: 1 });
    expect(await quarantineReasons(journalEntryId(id, 1))).toEqual(['entry_mismatch']);
  });

  it('holds a device entry with a non-deterministic id for a posted voucher', async () => {
    const id = newId();
    const entryId = newId();
    const data = posted(66);
    const response = await upload([put(id, data), { op: 'PUT', table: 'journal_entries', id: entryId, data: { company_id: device.companyId, document_id: id, posting_version: 1, entry_date: '2026-11-28' } }]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
    expect(await quarantineReasons(entryId)).toEqual(['entry_mismatch']);
  });

  it('holds an unknown line on a known entry', async () => {
    const id = newId();
    const data = posted(67);
    const lineId = newId();
    const extra = { op: 'PUT', table: 'journal_lines', id: lineId, data: { company_id: device.companyId, entry_id: journalEntryId(id, 1), line_no: 3, account: '1101-SITE', project_id: null, debit: '1.00', credit: '0.00' } };
    expect((await upload([put(id, data), extra])).json()).toEqual({ applied: 1, quarantined: 1 });
    expect(await quarantineReasons(lineId)).toEqual(['entry_mismatch']);
  });

  it('reports company_mismatch for a journal row of another company', async () => {
    const entryId = newId();
    const lineId = newId();
    const other = newId();
    const response = await upload([
      { op: 'PUT', table: 'journal_entries', id: entryId, data: { company_id: other, document_id: newId(), posting_version: 1, entry_date: '2026-11-28' } },
      { op: 'PUT', table: 'journal_lines', id: lineId, data: { company_id: other, entry_id: entryId, line_no: 1, account: '1101-SITE', project_id: null, debit: '1.00', credit: '0.00' } },
    ]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    expect(await quarantineReasons(entryId)).toEqual(['company_mismatch']);
    expect(await quarantineReasons(lineId)).toEqual(['company_mismatch']);
  });
});

describe('audit log from devices (spec 8.3)', () => {
  const auditOp = (id: string, overrides: Record<string, unknown> = {}) => ({
    op: 'PUT',
    table: 'audit_log',
    id,
    data: {
      company_id: device.companyId,
      user_id: device.userId,
      device_id: device.deviceId,
      action: 'pv.create',
      table_name: 'payment_vouchers',
      row_id: '0193a0c4-0000-7000-8000-000000000001',
      before: null,
      after: '{"amount":"10.00"}',
      device_at: '2026-11-28T08:00:00.000Z',
      server_at: null,
      ...overrides,
    },
  });

  it('appends an entry and keeps both the device time and the server time', async () => {
    const id = newId();
    expect((await upload([auditOp(id)])).json()).toEqual({ applied: 1, quarantined: 0 });
    const [row] = await env.db.select().from(auditLog).where(eq(auditLog.id, id));
    expect(row?.after).toEqual({ amount: '10.00' });
    expect(row?.deviceAt?.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    expect(Date.now() - (row?.serverAt.getTime() ?? 0)).toBeLessThan(60_000);
  });

  it('is idempotent on replay and refuses a changed replay', async () => {
    const id = newId();
    await upload([auditOp(id)]);
    expect((await upload([auditOp(id)])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await upload([auditOp(id, { after: '{"amount":"99.00"}' })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['immutable_document']);
  });

  it('refuses PATCH and DELETE on the audit log', async () => {
    const id = newId();
    await upload([auditOp(id)]);
    const response = await upload([
      { op: 'PATCH', table: 'audit_log', id, data: { action: 'pv.discard' } },
      { op: 'DELETE', table: 'audit_log', id },
    ]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    expect(await quarantineReasons(id)).toEqual(['append_only', 'append_only']);
  });

  it('accepts an audit op carrying the device-only server_at key', async () => {
    const id = newId();
    expect((await upload([auditOp(id, { server_at: '2026-11-28T08:00:01.000Z' })])).json()).toEqual({ applied: 1, quarantined: 0 });
  });

  it('accepts an audit op whose NULL columns PowerSync dropped from the PUT, and treats a missing key as NULL on replay', async () => {
    const id = newId();
    const { before: _before, table_name: _table, row_id: _row, server_at: _serverAt, ...data } = auditOp(id).data;
    const dropped = { op: 'PUT', table: 'audit_log', id, data };
    expect((await upload([dropped])).json()).toEqual({ applied: 1, quarantined: 0 });
    const [row] = await env.db.select().from(auditLog).where(eq(auditLog.id, id));
    expect(row).toMatchObject({ before: null, tableName: null, rowId: null });
    expect((await upload([dropped, auditOp(id, { table_name: null, row_id: null })])).json()).toEqual({ applied: 2, quarantined: 0 });
  });

  it('refuses a replay with another device_at', async () => {
    const id = newId();
    await upload([auditOp(id)]);
    expect((await upload([auditOp(id, { device_at: '2026-11-28T09:00:00.000Z' })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['immutable_document']);
  });

  it('refuses an entry carrying another device id', async () => {
    const id = newId();
    expect((await upload([auditOp(id, { device_id: newId() })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('refuses an entry written for another user', async () => {
    const id = newId();
    expect((await upload([auditOp(id, { user_id: seeded.users.owner })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });
});
