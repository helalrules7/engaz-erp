import { describe, expect, it } from 'vitest';
import { pendingWork, summarizePending } from '../src/pending';
import { createDraftVoucher, finalizeVoucher } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

describe('pending work (M0 report: the lamp counts documents, not ops)', () => {
  it('counts each document once, however many ops it took', () => {
    const entries = [
      { table: 'payment_vouchers', id: 'a' },
      { table: 'audit_log', id: 'x' },
      { table: 'payment_vouchers', id: 'a' },
      { table: 'journal_lines', id: 'l1' },
      { table: 'payment_vouchers', id: 'b' },
    ];
    expect(summarizePending(entries, false)).toEqual({ documents: 2, ops: 5, capped: false });
    expect(summarizePending([{ table: 'audit_log', id: 'x' }], true)).toEqual({ documents: 0, ops: 1, capped: true });
  });

  it('reads the real upload queue: one posted voucher is one document and many ops', async () => {
    const db = await openRegisteredDb();
    expect(await pendingWork(db)).toEqual({ documents: 0, ops: 0, capped: false });
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const one = await pendingWork(db);
    expect(one.documents).toBe(1);
    expect(one.ops).toBeGreaterThan(1);
    await createDraftVoucher(db, voucherInput);
    expect((await pendingWork(db)).documents).toBe(2);
  });

  it('says capped when more ops wait than the limit', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    await createDraftVoucher(db, voucherInput);
    expect(await pendingWork(db, 2)).toMatchObject({ ops: 2, capped: true });
  });
});
