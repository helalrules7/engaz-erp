import { DEV_COMPANY_ID } from '@engaz/domain';
import { describe, expect, it, vi } from 'vitest';
import {
  companyDisplayName,
  companyIdentityFromRow,
  DRAFT_VOUCHERS_SQL,
  HELD_VOUCHERS_SQL,
  paidByBox,
  POSTED_PAYMENTS_SQL,
  readCompanyIdentity,
  RECENT_VOUCHERS_SQL,
  type CountRow,
  type PaymentRow,
  type RecentVoucherRow,
} from '../src/home';
import { createApiClient } from '../src/api-client';
import { createDraftVoucher, finalizeVoucher } from '../src/vouchers';
import { openRegisteredDb, TEST_CASH_BOX_ID, voucherInput } from './helpers';

describe('home data', () => {
  it('sums posted payments per cash box with decimal math', () => {
    const rows: PaymentRow[] = [
      { cash_box_id: 'a', amount: '0.10' },
      { cash_box_id: 'a', amount: '0.20' },
      { cash_box_id: 'b', amount: '48600.00' },
    ];
    expect([...paidByBox(rows)]).toEqual([
      ['a', '0.30'],
      ['b', '48600.00'],
    ]);
    expect(paidByBox([]).size).toBe(0);
  });

  it('shows neutral defaults until the company row syncs, and the English name only when there is one', () => {
    expect(companyIdentityFromRow(null)).toEqual({ name: null, nameEn: null, logoDataUrl: null, limitsConfigured: false });
    const view = companyIdentityFromRow({ id: 'c', name: ' شركة التطوير ', name_en: '', logo_data_url: null, approval_limits_set_at: '2026-11-30T10:00:00Z' });
    expect(view).toEqual({ name: 'شركة التطوير', nameEn: null, logoDataUrl: null, limitsConfigured: true });
    expect(companyDisplayName(view, 'en')).toBe('شركة التطوير');
    expect(companyDisplayName({ ...view, nameEn: 'Dev Co' }, 'en')).toBe('Dev Co');
    expect(companyDisplayName({ ...view, nameEn: 'Dev Co' }, 'ar')).toBe('شركة التطوير');
  });

  it('reads the synced company row and the posted payments from the local database', async () => {
    const db = await openRegisteredDb();
    await db.execute('INSERT INTO companies (id, name, created_at) VALUES (?, ?, ?)', [DEV_COMPANY_ID, 'شركة التطوير', '2026-11-01T00:00:00.000Z']);
    expect(await readCompanyIdentity(db)).toMatchObject({ name: 'شركة التطوير', limitsConfigured: false });
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    await createDraftVoucher(db, { ...voucherInput, amount: '10' });
    expect(paidByBox(await db.getAll<PaymentRow>(POSTED_PAYMENTS_SQL)).get(TEST_CASH_BOX_ID)).toBe('48600.00');
    expect((await db.get<CountRow>(DRAFT_VOUCHERS_SQL)).count).toBe(1);
  });

  it('treats an empty or blank logo like a missing one', () => {
    expect(companyIdentityFromRow({ id: 'c', name: 'x', name_en: null, logo_data_url: '', approval_limits_set_at: null }).logoDataUrl).toBeNull();
    expect(companyIdentityFromRow({ id: 'c', name: 'x', name_en: null, logo_data_url: '  ', approval_limits_set_at: null }).logoDataUrl).toBeNull();
    expect(companyIdentityFromRow({ id: 'c', name: 'x', name_en: null, logo_data_url: 'data:image/png;base64,AA', approval_limits_set_at: null }).logoDataUrl).toBe('data:image/png;base64,AA');
  });

  it('returns a held voucher with no date or amount without throwing', async () => {
    const db = await openRegisteredDb();
    await db.execute(
      "INSERT INTO payment_vouchers (id, company_id, device_id, status, doc_date, amount, quarantine_reason) VALUES (?, ?, ?, 'quarantined', NULL, NULL, 'rejected')",
      ['0193a0c4-0000-7000-8000-0000000000f1', DEV_COMPANY_ID, 'd'],
    );
    const recent = await db.getAll<RecentVoucherRow>(RECENT_VOUCHERS_SQL);
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({ status: 'quarantined', doc_date: null, amount: null });
    expect((await db.get<CountRow>(HELD_VOUCHERS_SQL)).count).toBe(1);
  });

  it('setCompanyIdentity sends all three keys, null included', async () => {
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ name: 'x', nameEn: null, logoDataUrl: null }), { status: 200, headers: { 'content-type': 'application/json' } }));
    await createApiClient('http://api.test', { fetchImpl }).setCompanyIdentity('tok', { name: 'x', nameEn: null, logoDataUrl: null });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ name: 'x', nameEn: null, logoDataUrl: null });
    expect(String(init?.body)).toContain('"nameEn":null');
    expect(String(init?.body)).toContain('"logoDataUrl":null');
  });
});
