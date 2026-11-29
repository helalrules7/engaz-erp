import { describe, expect, it } from 'vitest';
import { QUARANTINE_REASONS } from './quarantine';
import type { RoleApprovalLimits } from './roles';
import { auditEntryRowSchema, paymentVoucherRowSchema, roleApprovalLimitsSchema } from './schemas';

const row = {
  company_id: '00000000-0000-4000-8000-000000000001',
  device_id: '0193a0c4-0000-7000-8000-0000000000d1',
  doc_number: null,
  seq: null,
  status: 'draft',
  doc_date: '2026-11-28',
  amount: '48600',
  cash_box_id: '0193a0c4-0000-7000-8000-0000000000b1',
  cash_account: '1101-SITE',
  expense_account: '5201-LABOR',
  project_id: null,
  memo: 'يوميات',
  rev: 1,
  created_at: '2026-11-28T08:00:00.000Z',
};

describe('paymentVoucherRowSchema', () => {
  it('normalizes the amount and fills optional fields', () => {
    const parsed = paymentVoucherRowSchema.parse({ ...row, memo: undefined, project_id: undefined });
    expect(parsed.amount).toBe('48600.00');
    expect(parsed.memo).toBeNull();
    expect(parsed.project_id).toBeNull();
  });

  it.each([
    ['zero amount', { amount: '0.00' }],
    ['negative amount', { amount: '-5' }],
    ['17 integer digits', { amount: '12345678901234567' }],
    ['impossible date', { doc_date: '2026-02-30' }],
    ['year before 2000', { doc_date: '1999-12-31' }],
    ['unknown status', { status: 'approved' }],
    ['rev zero', { rev: 0 }],
    ['missing cash box', { cash_box_id: undefined }],
    ['NUL in memo', { memo: 'a\u0000b' }],
    ['memo over 500 chars', { memo: 'x'.repeat(501) }],
    ['created_at not ISO', { created_at: 'yesterday' }],
  ])('rejects %s', (_label, override) => {
    expect(paymentVoucherRowSchema.safeParse({ ...row, ...override }).success).toBe(false);
  });

  it('replaces lone surrogates in free text so a replay compares equal', () => {
    expect(paymentVoucherRowSchema.parse({ ...row, memo: 'a\ud83db' }).memo).toBe('a�b');
  });

  it('accepts a discarded tombstone', () => {
    expect(paymentVoucherRowSchema.parse({ ...row, status: 'discarded', rev: 3 }).status).toBe('discarded');
  });
});

describe('auditEntryRowSchema', () => {
  const entry = {
    company_id: row.company_id,
    user_id: '0193a0c4-0000-7000-8000-0000000000e1',
    device_id: row.device_id,
    action: 'pv.create',
    table_name: 'payment_vouchers',
    row_id: '0193a0c4-0000-7000-8000-000000000001',
    before: null,
    after: '{"amount":"48600.00"}',
    device_at: '2026-11-28T08:00:00.000Z',
  };

  it('parses before/after stored as JSON text on the device', () => {
    expect(auditEntryRowSchema.parse(entry).after).toEqual({ amount: '48600.00' });
  });

  it('rejects a JSON array or broken JSON in after', () => {
    expect(auditEntryRowSchema.safeParse({ ...entry, after: '[1]' }).success).toBe(false);
    expect(auditEntryRowSchema.safeParse({ ...entry, after: '{' }).success).toBe(false);
  });

  it('rejects an action outside the dotted lowercase form', () => {
    expect(auditEntryRowSchema.safeParse({ ...entry, action: 'DROP TABLE' }).success).toBe(false);
  });
});

describe('roleApprovalLimitsSchema (A10)', () => {
  it('needs every approving role in one set, zero or more, and nothing else', () => {
    const typed: RoleApprovalLimits = roleApprovalLimitsSchema.parse({ accountant: '100000', treasurer: '20000', storekeeper: '0', engineer: '5000.5' });
    expect(typed).toEqual({ accountant: '100000.00', treasurer: '20000.00', storekeeper: '0.00', engineer: '5000.50' });
    expect(roleApprovalLimitsSchema.safeParse({ accountant: '100000', treasurer: '20000', storekeeper: '0' }).success).toBe(false);
    expect(roleApprovalLimitsSchema.safeParse({ accountant: '-1', treasurer: '0', storekeeper: '0', engineer: '0' }).success).toBe(false);
    expect(roleApprovalLimitsSchema.safeParse({ accountant: '1', treasurer: '0', storekeeper: '0', engineer: '0', owner: '5' }).success).toBe(false);
  });
});

describe('quarantine reasons', () => {
  it('covers the reasons listed in spec 5.5 and the held files of A6', () => {
    for (const reason of ['period_closed', 'not_owner', 'entry_mismatch', 'duplicate_number', 'forbidden', 'device_revoked', 'user_disabled'] as const) {
      expect(QUARANTINE_REASONS).toContain(reason);
    }
  });
});
