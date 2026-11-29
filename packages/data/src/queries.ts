import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { addMoney, type MoneyString } from '@alatif/domain';

export const VOUCHERS_SQL =
  'SELECT id, doc_number, status, doc_date, amount, memo, quarantine_reason FROM payment_vouchers ORDER BY id DESC';

export interface VoucherListRow {
  id: string;
  doc_number: string | null;
  status: string;
  doc_date: string;
  amount: string;
  memo: string | null;
  quarantine_reason: string | null;
}

/** Sums every posted line with decimal math; never with SQLite REAL. */
export async function trialBalance(db: AbstractPowerSyncDatabase): Promise<{ debit: MoneyString; credit: MoneyString }> {
  const rows = await db.getAll<{ debit: string; credit: string }>('SELECT debit, credit FROM journal_lines');
  return { debit: addMoney(...rows.map((row) => row.debit)), credit: addMoney(...rows.map((row) => row.credit)) };
}
