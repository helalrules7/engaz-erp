import type { DraftVoucherInput } from '@engaz/data';

/** The data-layer calls the post flow needs, injected so the flow runs without React or a database. */
export interface PostDeps {
  companyId: string;
  isPeriodClosed(companyId: string, year: number, month: number): Promise<boolean>;
  createDraft(input: DraftVoucherInput): Promise<string>;
  updateDraft(id: string, input: DraftVoucherInput): Promise<void>;
  finalize(id: string): Promise<string>;
  /** True for the error that says the draft is no longer an open draft of this device. */
  isGone(cause: unknown): boolean;
  isPeriodClosedError(cause: unknown): boolean;
}

/** A draft that was saved but not posted, with the values it holds. */
export interface PendingDraft {
  id: string;
  form: DraftVoucherInput;
}

export type PostOutcome =
  | { status: 'posted'; number: string; pending: null }
  | { status: 'period_closed'; pending: PendingDraft | null }
  | { status: 'failed'; cause: unknown; draftKept: boolean; pending: PendingDraft | null };

const sameForm = (a: DraftVoucherInput, b: DraftVoucherInput): boolean =>
  a.docDate === b.docDate && a.amount === b.amount && a.cashBoxId === b.cashBoxId && a.expenseAccount === b.expenseAccount && a.projectId === b.projectId && a.memo === b.memo;

/**
 * Posts a payment voucher. A closed period is refused before anything is saved. A draft that was saved but
 * not posted is kept (`pending`) and reused by the next call, so one attempt never leaves two drafts.
 */
export async function postVoucher(deps: PostDeps, form: DraftVoucherInput, pending: PendingDraft | null): Promise<PostOutcome> {
  const [year, month] = form.docDate.split('-').map(Number) as [number, number];
  let kept = pending;
  try {
    if (await deps.isPeriodClosed(deps.companyId, year, month)) return { status: 'period_closed', pending: kept };
    if (kept === null) {
      const id = await deps.createDraft(form);
      kept = { id, form };
    } else if (!sameForm(kept.form, form)) {
      await deps.updateDraft(kept.id, form);
      kept = { id: kept.id, form };
    }
    const number = await deps.finalize(kept.id);
    return { status: 'posted', number, pending: null };
  } catch (cause) {
    // The kept draft is gone (posted or discarded elsewhere): the next tap starts a new attempt.
    if (kept !== null && pending !== null && kept.id === pending.id && deps.isGone(cause)) kept = null;
    if (deps.isPeriodClosedError(cause)) return { status: 'period_closed', pending: kept };
    return { status: 'failed', cause, draftKept: kept !== null, pending: kept };
  }
}
