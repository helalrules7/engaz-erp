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

function firstIssue(result: { success: boolean; error?: { issues: { path: PropertyKey[]; code: string }[] } }) {
  expect(result.success).toBe(false);
  return result.error!.issues[0]!;
}

describe('paymentVoucherRowSchema', () => {
  it('normalizes the amount and fills optional fields', () => {
    const parsed = paymentVoucherRowSchema.parse({ ...row, memo: undefined, project_id: undefined });
    expect(parsed.amount).toBe('48600.00');
    expect(parsed.memo).toBeNull();
    expect(parsed.project_id).toBeNull();
  });

  it.each([
    ['zero amount', { amount: '0.00' }, 'amount'],
    ['negative amount', { amount: '-5' }, 'amount'],
    ['17 integer digits', { amount: '12345678901234567' }, 'amount'],
    ['third decimal', { amount: '1.005' }, 'amount'],
    ['exponent', { amount: '1e5' }, 'amount'],
    ['leading space', { amount: ' 5' }, 'amount'],
    ['trailing dot', { amount: '5.' }, 'amount'],
    ['trailing newline', { amount: '5\n' }, 'amount'],
    ['Arabic-Indic digits', { amount: '٥٠٠' }, 'amount'],
    ['impossible date', { doc_date: '2026-02-30' }, 'doc_date'],
    ['29 Feb in a non-leap year', { doc_date: '2026-02-29' }, 'doc_date'],
    ['month 00', { doc_date: '2026-00-10' }, 'doc_date'],
    ['month 13', { doc_date: '2026-13-10' }, 'doc_date'],
    ['year before 2000', { doc_date: '1999-12-31' }, 'doc_date'],
    ['unknown status', { status: 'approved' }, 'status'],
    ['rev zero', { rev: 0 }, 'rev'],
    ['missing cash box', { cash_box_id: undefined }, 'cash_box_id'],
    ['NUL in memo', { memo: 'a\u0000b' }, 'memo'],
    ['memo over 500 chars', { memo: 'x'.repeat(501) }, 'memo'],
    ['created_at not ISO', { created_at: 'yesterday' }, 'created_at'],
    ['whitespace-only cash_account', { cash_account: '   ' }, 'cash_account'],
    ['empty expense_account', { expense_account: '' }, 'expense_account'],
    ['empty doc_number', { doc_number: '' }, 'doc_number'],
    ['NUL in doc_number', { doc_number: 'PV-M03-2026-000412\u0000' }, 'doc_number'],
    ['lone surrogate in doc_number', { doc_number: 'PV-M03-2026-00041\ud83d' }, 'doc_number'],
    ['free text as doc_number', { doc_number: 'whatever' }, 'doc_number'],
    ['bad device code in doc_number', { doc_number: 'PV-X-2026-000412' }, 'doc_number'],
    ['zero sequence in doc_number', { doc_number: 'PV-M03-2026-000000' }, 'doc_number'],
    ['short sequence in doc_number', { doc_number: 'PV-M03-2026-412' }, 'doc_number'],
    ['year out of range in doc_number', { doc_number: 'PV-M03-1999-000412' }, 'doc_number'],
  ])('rejects %s', (_label, override, field) => {
    const issue = firstIssue(paymentVoucherRowSchema.safeParse({ ...row, ...override }));
    expect(issue.path).toEqual([field]);
  });

  it('accepts amounts and dates at their boundaries', () => {
    expect(paymentVoucherRowSchema.parse({ ...row, amount: '9999999999999999' }).amount).toBe('9999999999999999.00');
    expect(paymentVoucherRowSchema.parse({ ...row, doc_date: '2028-02-29' }).doc_date).toBe('2028-02-29');
    expect(paymentVoucherRowSchema.parse({ ...row, doc_date: '2999-12-31' }).doc_date).toBe('2999-12-31');
    expect(paymentVoucherRowSchema.parse({ ...row, memo: 'x'.repeat(500) }).memo).toHaveLength(500);
  });

  it('accepts a null or a well-formed document number', () => {
    expect(paymentVoucherRowSchema.parse(row).doc_number).toBeNull();
    expect(paymentVoucherRowSchema.parse({ ...row, doc_number: 'PV-M03-2026-000412' }).doc_number).toBe('PV-M03-2026-000412');
    expect(paymentVoucherRowSchema.parse({ ...row, doc_number: 'SIPC-D12-2999-999999' }).doc_number).toBe('SIPC-D12-2999-999999');
  });

  it('rejects a key the table does not have', () => {
    const issue = firstIssue(paymentVoucherRowSchema.safeParse({ ...row, id: '0193a0c4-0000-7000-8000-000000000001' }));
    expect(issue.code).toBe('unrecognized_keys');
    expect((issue as { keys?: string[] }).keys).toEqual(['id']);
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

  it('accepts before/after as an object', () => {
    expect(auditEntryRowSchema.parse({ ...entry, before: { amount: '1.00' }, after: { amount: '2.00' } }).before).toEqual({ amount: '1.00' });
  });

  it('rejects a JSON array or broken JSON in after', () => {
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, after: '[1]' })).path).toEqual(['after']);
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, after: '{' })).path).toEqual(['after']);
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, before: [1] })).path).toEqual(['before']);
  });

  it('rejects an action outside the dotted lowercase form', () => {
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, action: 'DROP TABLE' })).path).toEqual(['action']);
  });

  it.each([
    ['empty', ''],
    ['NUL', 'a\u0000b'],
    ['lone surrogate', 'a\ud83db'],
    ['over 64 chars', 'x'.repeat(65)],
  ])('rejects a %s row_id', (_label, rowId) => {
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, row_id: rowId })).path).toEqual(['row_id']);
  });

  it('accepts a null row_id and a 64-char row_id', () => {
    expect(auditEntryRowSchema.parse({ ...entry, row_id: null }).row_id).toBeNull();
    expect(auditEntryRowSchema.parse({ ...entry, row_id: 'x'.repeat(64) }).row_id).toHaveLength(64);
  });

  it('reads a key missing from a device PUT as null (PowerSync drops NULL columns from opData)', () => {
    const { before: _before, ...withoutBefore } = entry;
    expect(auditEntryRowSchema.parse(withoutBefore).before).toBeNull();
    const { device_id: _device, table_name: _table, row_id: _row, after: _after, ...required } = withoutBefore;
    expect(auditEntryRowSchema.parse(required)).toMatchObject({ device_id: null, table_name: null, row_id: null, before: null, after: null });
  });

  it.each(['before', 'after'] as const)('rejects NUL anywhere in %s, in both forms', (field) => {
    const bad = [
      { a: 'x\u0000y' },
      { 'k\u0000ey': 'x' },
      { n: { deep: ['ok', { s: 'x\u0000' }] } },
    ];
    for (const value of bad) {
      expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: value })).path).toEqual([field]);
      expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: JSON.stringify(value) })).path).toEqual([field]);
    }
    // a raw \u0000 escape inside JSON text decodes to NUL and is rejected the same way
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: '{"a":"x\\u0000y"}' })).path).toEqual([field]);
  });

  it.each(['before', 'after'] as const)('replaces lone surrogates anywhere in %s, in both forms', (field) => {
    const value = { 'k\ud83d': 'a\ud83db', list: ['\udc00', { n: 'x\ud83d' }] };
    const expected = { 'k�': 'a�b', list: ['�', { n: 'x�' }] };
    expect(auditEntryRowSchema.parse({ ...entry, [field]: value })[field]).toEqual(expected);
    expect(auditEntryRowSchema.parse({ ...entry, [field]: JSON.stringify(value) })[field]).toEqual(expected);
    // the result survives JSON.stringify without a \udXXX escape (jsonb 22P02)
    expect(JSON.stringify(auditEntryRowSchema.parse({ ...entry, [field]: value })[field])).not.toMatch(/\\ud[89a-f]/i);
  });

  it.each(['before', 'after'] as const)('caps %s at 20,000 characters in both forms', (field) => {
    const fits = { s: 'x'.repeat(20_000 - '{"s":""}'.length) };
    expect(JSON.stringify(fits)).toHaveLength(20_000);
    expect(auditEntryRowSchema.safeParse({ ...entry, [field]: fits }).success).toBe(true);
    expect(auditEntryRowSchema.safeParse({ ...entry, [field]: JSON.stringify(fits) }).success).toBe(true);
    const big = { s: 'x'.repeat(20_000) };
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: big })).path).toEqual([field]);
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: JSON.stringify(big) })).path).toEqual([field]);
  });

  it.each(['before', 'after'] as const)('rejects %s nested deeper than 64 levels without throwing, in both forms', (field) => {
    const text = '{"a":' + '['.repeat(9_900) + ']'.repeat(9_900) + '}';
    expect(text.length).toBeLessThanOrEqual(20_000);
    let deep: unknown = [];
    for (let i = 0; i < 9_900; i++) deep = [deep];
    const obj = { a: deep };
    expect(() => auditEntryRowSchema.safeParse({ ...entry, [field]: text })).not.toThrow();
    expect(() => auditEntryRowSchema.safeParse({ ...entry, [field]: obj })).not.toThrow();
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: text })).path).toEqual([field]);
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: obj })).path).toEqual([field]);
  });

  it.each(['before', 'after'] as const)('accepts %s nested up to 64 levels', (field) => {
    let ok: unknown = 1;
    for (let i = 0; i < 63; i++) ok = [ok];
    expect(auditEntryRowSchema.safeParse({ ...entry, [field]: { a: ok } }).success).toBe(true);
  });

  it.each(['before', 'after'] as const)('rejects %s keys that collide after surrogate cleaning, in both forms', (field) => {
    const value = { 'k\ud83d': 1, 'k\ud83e': 2 };
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: value })).path).toEqual([field]);
    expect(firstIssue(auditEntryRowSchema.safeParse({ ...entry, [field]: JSON.stringify(value) })).path).toEqual([field]);
  });

  it.each(['before', 'after'] as const)('keeps a %s key named __proto__ as data, in the text form', (field) => {
    const parsed = auditEntryRowSchema.safeParse({ ...entry, [field]: '{"__proto__":{"x":1},"y":2}' });
    expect(parsed.success).toBe(true);
    const value = parsed.data?.[field] as Record<string, unknown>;
    expect(Object.hasOwn(value, '__proto__')).toBe(true);
    expect(JSON.stringify(value)).toBe('{"__proto__":{"x":1},"y":2}');
  });

  it('rejects a document number with a year above 2999 (formatDocNumber cap)', () => {
    expect(firstIssue(paymentVoucherRowSchema.safeParse({ ...row, doc_number: 'PV-M03-3000-000001' })).path).toEqual(['doc_number']);
    expect(paymentVoucherRowSchema.safeParse({ ...row, doc_number: 'PV-M03-2999-000001' }).success).toBe(true);
  });

  it('rejects a key the audit table does not have', () => {
    const issue = firstIssue(auditEntryRowSchema.safeParse({ ...entry, server_at: null }));
    expect(issue.code).toBe('unrecognized_keys');
    expect((issue as { keys?: string[] }).keys).toEqual(['server_at']);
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
