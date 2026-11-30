import { journalEntryId, journalLineId } from './ids';
import { compareMoney, sumMoney, toMoney, type MoneyString } from './money';

export interface JournalLine {
  id: string;
  entryId: string;
  lineNo: number;
  account: string;
  projectId: string | null;
  debit: MoneyString;
  credit: MoneyString;
}

export interface JournalEntry {
  id: string;
  documentId: string;
  postingVersion: number;
  /** YYYY-MM-DD */
  entryDate: string;
  lines: JournalLine[];
}

export interface PaymentVoucherForPosting {
  id: string;
  docDate: string;
  amount: string;
  cashAccount: string;
  expenseAccount: string;
  projectId: string | null;
}

export class UnbalancedEntryError extends Error {
  override name = 'UnbalancedEntryError';
}

export function assertBalanced(entry: JournalEntry): void {
  const debit = sumMoney(entry.lines.map((line) => line.debit));
  const credit = sumMoney(entry.lines.map((line) => line.credit));
  if (compareMoney(debit, credit) !== 0) {
    throw new UnbalancedEntryError(`Entry ${entry.id} is unbalanced: debit ${debit} != credit ${credit}`);
  }
}

export function postPaymentVoucher(pv: PaymentVoucherForPosting, postingVersion = 1): JournalEntry {
  const amount = toMoney(pv.amount);
  if (compareMoney(amount, '0.00') <= 0) throw new Error(`Voucher ${pv.id} amount must be positive`);
  const entryId = journalEntryId(pv.id, postingVersion);
  const entry: JournalEntry = {
    id: entryId,
    documentId: pv.id,
    postingVersion,
    entryDate: pv.docDate,
    lines: [
      { id: journalLineId(entryId, 1), entryId, lineNo: 1, account: pv.expenseAccount, projectId: pv.projectId, debit: amount, credit: '0.00' },
      { id: journalLineId(entryId, 2), entryId, lineNo: 2, account: pv.cashAccount, projectId: null, debit: '0.00', credit: amount },
    ],
  };
  assertBalanced(entry);
  return entry;
}
