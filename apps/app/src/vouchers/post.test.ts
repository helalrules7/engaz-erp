import type { DraftVoucherInput } from '@engaz/data';
import { describe, expect, it, vi } from 'vitest';
import { denialKey } from './denial';
import { postVoucher, type PostDeps } from './post';

const form: DraftVoucherInput = { docDate: '2026-11-30', amount: '100', cashBoxId: 'box', expenseAccount: '5201-LABOR', projectId: null, memo: null };

class Closed extends Error {}
class Gone extends Error {}

function deps(over: Partial<PostDeps> = {}) {
  const calls: string[] = [];
  const d: PostDeps = {
    companyId: 'co',
    isPeriodClosed: vi.fn(async () => false),
    createDraft: vi.fn(async () => (calls.push('create'), 'd1')),
    updateDraft: vi.fn(async () => void calls.push('update')),
    finalize: vi.fn(async () => (calls.push('finalize'), 'PV-1')),
    isGone: (c) => c instanceof Gone,
    isPeriodClosedError: (c) => c instanceof Closed,
    ...over,
  };
  return { d, calls };
}

describe('postVoucher (review I1)', () => {
  it('creates a draft, finalizes it and keeps nothing', async () => {
    const { d, calls } = deps();
    expect(await postVoucher(d, form, null)).toEqual({ status: 'posted', number: 'PV-1', pending: null });
    expect(calls).toEqual(['create', 'finalize']);
    expect(d.isPeriodClosed).toHaveBeenCalledWith('co', 2026, 11);
  });

  it('refuses a closed period before creating anything', async () => {
    const { d, calls } = deps({ isPeriodClosed: vi.fn(async () => true) });
    expect(await postVoucher(d, form, null)).toEqual({ status: 'period_closed', pending: null });
    expect(calls).toEqual([]);
  });

  it('keeps the draft when finalize fails, and says so', async () => {
    const { d } = deps({ finalize: vi.fn(async () => { throw new Error('boom'); }) });
    const out = await postVoucher(d, form, null);
    expect(out).toMatchObject({ status: 'failed', draftKept: true, pending: { id: 'd1', form } });
  });

  it('retries an unchanged form with finalize only', async () => {
    const { d, calls } = deps();
    const out = await postVoucher(d, form, { id: 'd1', form: { ...form } });
    expect(out.status).toBe('posted');
    expect(calls).toEqual(['finalize']);
    expect(d.finalize).toHaveBeenCalledWith('d1');
  });

  it('retries a changed form with update then finalize, never a second create', async () => {
    const { d, calls } = deps();
    const changed = { ...form, amount: '250' };
    const out = await postVoucher(d, changed, { id: 'd1', form });
    expect(out).toEqual({ status: 'posted', number: 'PV-1', pending: null });
    expect(calls).toEqual(['update', 'finalize']);
    expect(d.updateDraft).toHaveBeenCalledWith('d1', changed);
  });

  it('keeps the draft when a retry meets a closed period, without finalizing', async () => {
    const { d, calls } = deps({ isPeriodClosed: vi.fn(async () => true) });
    const pending = { id: 'd1', form };
    expect(await postVoucher(d, form, pending)).toEqual({ status: 'period_closed', pending });
    expect(calls).toEqual([]);
  });

  it('maps a PeriodClosedError from finalize to period_closed and keeps the draft', async () => {
    const { d } = deps({ finalize: vi.fn(async () => { throw new Closed(); }) });
    expect(await postVoucher(d, form, null)).toMatchObject({ status: 'period_closed', pending: { id: 'd1' } });
  });

  it('drops a kept draft that is gone so the next tap starts clean', async () => {
    const { d } = deps({ finalize: vi.fn(async () => { throw new Gone(); }) });
    expect(await postVoucher(d, form, { id: 'd1', form })).toMatchObject({ status: 'failed', draftKept: false, pending: null });
  });

  it('keeps a draft whose update failed', async () => {
    const { d } = deps({ updateDraft: vi.fn(async () => { throw new Error('x'); }) });
    expect(await postVoucher(d, { ...form, amount: '9' }, { id: 'd1', form })).toMatchObject({ status: 'failed', draftKept: true, pending: { id: 'd1', form } });
  });
});

describe('denial reasons (review I2)', () => {
  it('maps every known denial and falls back for an unknown one', () => {
    expect(denialKey('out_of_scope')).toBe('vouchers.denial.out_of_scope');
    expect(denialKey('something_new')).toBe('vouchers.denial.unknown');
  });
});
