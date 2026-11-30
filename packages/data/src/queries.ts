import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { sumMoney, type MoneyString } from '@engaz/domain';

export const VOUCHERS_SQL =
  "SELECT id, doc_number, status, doc_date, amount, memo, quarantine_reason, project_id, cash_box_id FROM payment_vouchers WHERE status != 'discarded' ORDER BY id DESC";

export interface VoucherListRow {
  id: string;
  doc_number: string | null;
  status: string;
  /** Review I2: null in a held row (ingest stores what the device sent; payment_vouchers_complete_ck allows it). */
  doc_date: string | null;
  amount: string | null;
  memo: string | null;
  quarantine_reason: string | null;
  project_id: string | null;
  cash_box_id: string | null;
}

/** Boxes this device may pay from (spec 5.4). Parameter: the local device id. */
export const MY_CASH_BOXES_SQL = 'SELECT id, name, kind, account_code FROM cash_boxes WHERE owner_device_id = ? ORDER BY name';

export interface CashBoxListRow {
  id: string;
  name: string;
  kind: string;
  account_code: string;
}

/** Sums every posted line with decimal math; never with SQLite REAL. */
export async function trialBalance(db: AbstractPowerSyncDatabase): Promise<{ debit: MoneyString; credit: MoneyString }> {
  const rows = await db.getAll<{ debit: string; credit: string }>('SELECT debit, credit FROM journal_lines');
  return { debit: sumMoney(rows.map((row) => row.debit)), credit: sumMoney(rows.map((row) => row.credit)) };
}
