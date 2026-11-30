import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sumMoney, toMoney } from './money';
import { assertBalanced, postPaymentVoucher, UnbalancedEntryError, type JournalEntry } from './posting';

const pv = {
  id: '0193a0c4-0000-7000-8000-000000000001',
  docDate: '2026-11-28',
  amount: '48600',
  cashAccount: '1101-SITE-NAKHEEL',
  expenseAccount: '5201-LABOR',
  projectId: '0193a0c4-0000-7000-8000-0000000000aa',
};

describe('postPaymentVoucher', () => {
  it('debits the expense on the project and credits the cash box', () => {
    const entry = postPaymentVoucher(pv);
    expect(entry.documentId).toBe(pv.id);
    expect(entry.entryDate).toBe('2026-11-28');
    expect(entry.lines).toEqual([
      expect.objectContaining({ lineNo: 1, account: '5201-LABOR', projectId: pv.projectId, debit: '48600.00', credit: '0.00' }),
      expect.objectContaining({ lineNo: 2, account: '1101-SITE-NAKHEEL', projectId: null, debit: '0.00', credit: '48600.00' }),
    ]);
  });

  it('is deterministic, so two devices produce the identical entry', () => {
    expect(postPaymentVoucher(pv)).toEqual(postPaymentVoucher(pv));
  });

  it('rejects zero and negative amounts', () => {
    expect(() => postPaymentVoucher({ ...pv, amount: '0' })).toThrow();
    expect(() => postPaymentVoucher({ ...pv, amount: '-5' })).toThrow();
  });

  it('is balanced for any positive amount', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 99_999_999_999 }), (piastres) => {
        const digits = String(piastres).padStart(3, '0');
        const amount = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
        const entry = postPaymentVoucher({ ...pv, amount });
        expect(sumMoney(entry.lines.map((line) => line.debit))).toBe(toMoney(amount));
        expect(sumMoney(entry.lines.map((line) => line.credit))).toBe(toMoney(amount));
      }),
    );
  });
});

describe('assertBalanced', () => {
  it('throws for an unbalanced entry', () => {
    const good = postPaymentVoucher(pv);
    const bad: JournalEntry = { ...good, lines: [good.lines[0]!] };
    expect(() => assertBalanced(bad)).toThrow(UnbalancedEntryError);
  });
});
