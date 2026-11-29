import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { counterKey, formatDocNumber, newId, postPaymentVoucher, toMoney } from '@engaz/domain';
import { requireLocalDevice } from './device';

export interface DraftVoucherInput {
  docDate: string;
  amount: string;
  cashAccount: string;
  expenseAccount: string;
  projectId: string | null;
  memo: string | null;
}

export interface FinalizeHooks {
  /** Test seam: runs inside the transaction right after the counter moves. */
  afterCounterIncrement?: () => void;
}

export class PeriodClosedError extends Error {
  override name = 'PeriodClosedError';
}

interface VoucherRow {
  id: string;
  company_id: string;
  status: string;
  doc_date: string;
  amount: string;
  cash_account: string;
  expense_account: string;
  project_id: string | null;
}

export async function createDraftVoucher(db: AbstractPowerSyncDatabase, input: DraftVoucherInput): Promise<string> {
  const device = await requireLocalDevice(db);
  const id = newId();
  await db.execute(
    `INSERT INTO payment_vouchers
       (id, company_id, device_id, doc_number, seq, status, doc_date, amount, cash_account, expense_account, project_id, memo, created_at)
     VALUES (?, ?, ?, NULL, NULL, 'draft', ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      device.companyId,
      device.deviceId,
      input.docDate,
      toMoney(input.amount),
      input.cashAccount,
      input.expenseAccount,
      input.projectId,
      input.memo,
      new Date().toISOString(),
    ],
  );
  return id;
}

/** Gives the draft its official number and posts its entry, all in one local transaction. */
export async function finalizeVoucher(db: AbstractPowerSyncDatabase, voucherId: string, hooks: FinalizeHooks = {}): Promise<string> {
  const device = await requireLocalDevice(db);
  return db.writeTransaction(async (tx) => {
    const voucher = await tx.get<VoucherRow>(
      'SELECT id, company_id, status, doc_date, amount, cash_account, expense_account, project_id FROM payment_vouchers WHERE id = ?',
      [voucherId],
    );
    if (voucher.status !== 'draft') throw new Error(`Voucher ${voucherId} is not a draft`);
    const [year, month] = voucher.doc_date.split('-').map(Number) as [number, number];

    const period = await tx.getOptional<{ status: string }>(
      'SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?',
      [voucher.company_id, year, month],
    );
    if (period?.status === 'closed') throw new PeriodClosedError(`Period ${year}-${month} is closed`);

    const key = counterKey(device.deviceCode, 'PV', year);
    const counter = await tx.getOptional<{ id: string; value: number }>('SELECT id, value FROM local_counters WHERE key = ?', [key]);
    const seq = (counter?.value ?? 0) + 1;
    if (counter) await tx.execute('UPDATE local_counters SET value = ? WHERE id = ?', [seq, counter.id]);
    else await tx.execute('INSERT INTO local_counters (id, key, value) VALUES (?, ?, ?)', [newId(), key, seq]);
    hooks.afterCounterIncrement?.();

    const docNumber = formatDocNumber('PV', device.deviceCode, year, seq);
    await tx.execute(`UPDATE payment_vouchers SET status = 'posted', doc_number = ?, seq = ? WHERE id = ?`, [docNumber, seq, voucherId]);

    const entry = postPaymentVoucher({
      id: voucher.id,
      docDate: voucher.doc_date,
      amount: voucher.amount,
      cashAccount: voucher.cash_account,
      expenseAccount: voucher.expense_account,
      projectId: voucher.project_id,
    });
    await tx.execute(
      'INSERT INTO journal_entries (id, company_id, document_id, posting_version, entry_date, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [entry.id, voucher.company_id, entry.documentId, entry.postingVersion, entry.entryDate, new Date().toISOString()],
    );
    for (const line of entry.lines) {
      await tx.execute(
        'INSERT INTO journal_lines (id, company_id, entry_id, line_no, account, project_id, debit, credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [line.id, voucher.company_id, line.entryId, line.lineNo, line.account, line.projectId, line.debit, line.credit],
      );
    }
    return docNumber;
  });
}
