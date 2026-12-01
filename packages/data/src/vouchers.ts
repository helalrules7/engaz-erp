import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import {
  counterKey,
  formatDocNumber,
  isOpenDraftState,
  newId,
  paymentVoucherRowSchema,
  postPaymentVoucher,
  voucherWriteDenial,
  type CashBoxKind,
  type CashBoxRef,
  type PaymentVoucherRow,
  type Principal,
  type VoucherDenial,
} from '@engaz/domain';
import { recordAudit } from './audit';
import { requireLocalDevice } from './device';
import { getLocalPrincipal } from './session';

export interface DraftVoucherInput {
  docDate: string;
  amount: string;
  cashBoxId: string;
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

export class NotDraftError extends Error {
  override name = 'NotDraftError';
}

export class PermissionDeniedError extends Error {
  override name = 'PermissionDeniedError';

  constructor(readonly reason: VoucherDenial) {
    super(`Not allowed: ${reason}`);
  }
}

export class InvalidVoucherError extends Error {
  override name = 'InvalidVoucherError';

  constructor(readonly issues: unknown) {
    super('The voucher failed validation');
  }
}

const COLUMNS = 'id, company_id, device_id, doc_number, seq, status, doc_date, amount, cash_box_id, cash_account, expense_account, project_id, memo, rev, created_at';

interface LocalVoucherRow {
  id: string;
  company_id: string;
  device_id: string;
  doc_number: string | null;
  seq: number | null;
  status: string;
  doc_date: string;
  amount: string;
  cash_box_id: string;
  cash_account: string;
  expense_account: string;
  project_id: string | null;
  memo: string | null;
  rev: number;
  created_at: string;
  held_status: string | null;
}

async function loadCashBox(tx: Transaction, id: string): Promise<CashBoxRef | null> {
  const row = await tx.getOptional<{ id: string; kind: string; owner_device_id: string | null; account_code: string }>(
    'SELECT id, kind, owner_device_id, account_code FROM cash_boxes WHERE id = ?',
    [id],
  );
  return row ? { id: row.id, kind: row.kind as CashBoxKind, ownerDeviceId: row.owner_device_id, accountCode: row.account_code } : null;
}

/** A draft, or a draft ingest held (Task 13 review I1): the server keeps both open to their own device. */
function isOpenDraft(row: LocalVoucherRow): boolean {
  return isOpenDraftState(row.status, row.held_status);
}

async function loadDraft(tx: Transaction, principal: Principal, id: string): Promise<LocalVoucherRow> {
  const row = await tx.getOptional<LocalVoucherRow>(`SELECT ${COLUMNS}, held_status FROM payment_vouchers WHERE id = ?`, [id]);
  // Spec 5.2: a draft is edited only on the device that made it.
  if (!row || !isOpenDraft(row) || row.device_id !== principal.deviceId) throw new NotDraftError(`Voucher ${id} is not a draft of this device`);
  return row;
}

/** The same rule the server applies in ingest (packages/domain voucherWriteDenial). */
function assertAllowed(principal: Principal, projectId: string | null, cashBox: CashBoxRef | null): asserts cashBox is CashBoxRef {
  const denial = voucherWriteDenial(principal, { projectId, cashBox });
  if (denial) throw new PermissionDeniedError(denial);
}

/** The strict schema rejects unknown keys: keep only the voucher's own columns (never id or server-only fields). */
function schemaFields(row: object): Record<string, unknown> {
  const source = row as Record<string, unknown>;
  return Object.fromEntries(Object.keys(paymentVoucherRowSchema.shape).filter((key) => key in source).map((key) => [key, source[key]]));
}

/** The same schema the server validates with (M0 report task 1.7). */
function validate(row: Record<string, unknown>): PaymentVoucherRow {
  const parsed = paymentVoucherRowSchema.safeParse(row);
  if (!parsed.success) throw new InvalidVoucherError(parsed.error.issues);
  return parsed.data;
}

function business(row: Pick<PaymentVoucherRow, 'doc_date' | 'amount' | 'cash_box_id' | 'expense_account' | 'project_id' | 'memo'>): Record<string, unknown> {
  return { doc_date: row.doc_date, amount: row.amount, cash_box_id: row.cash_box_id, expense_account: row.expense_account, project_id: row.project_id, memo: row.memo };
}

export async function createDraftVoucher(db: AbstractPowerSyncDatabase, input: DraftVoucherInput, now: Date = new Date()): Promise<string> {
  const principal = await getLocalPrincipal(db);
  return db.writeTransaction(async (tx) => {
    const cashBox = await loadCashBox(tx, input.cashBoxId);
    assertAllowed(principal, input.projectId, cashBox);
    const id = newId();
    const row = validate({
      company_id: principal.companyId,
      device_id: principal.deviceId,
      doc_number: null,
      seq: null,
      status: 'draft',
      doc_date: input.docDate,
      amount: input.amount,
      cash_box_id: cashBox.id,
      cash_account: cashBox.accountCode,
      expense_account: input.expenseAccount,
      project_id: input.projectId,
      memo: input.memo,
      rev: 1,
      created_at: now.toISOString(),
    });
    await tx.execute(`INSERT INTO payment_vouchers (${COLUMNS}) VALUES (?, ?, ?, NULL, NULL, 'draft', ?, ?, ?, ?, ?, ?, ?, 1, ?)`, [
      id,
      row.company_id,
      row.device_id,
      row.doc_date,
      row.amount,
      row.cash_box_id,
      row.cash_account,
      row.expense_account,
      row.project_id,
      row.memo,
      row.created_at,
    ]);
    await recordAudit(tx, principal, { action: 'pv.create', tableName: 'payment_vouchers', rowId: id, before: null, after: business(row) }, now);
    return id;
  });
}

export async function updateDraftVoucher(db: AbstractPowerSyncDatabase, id: string, patch: Partial<DraftVoucherInput>, now: Date = new Date()): Promise<void> {
  const principal = await getLocalPrincipal(db);
  await db.writeTransaction(async (tx) => {
    const current = await loadDraft(tx, principal, id);
    const cashBox = await loadCashBox(tx, patch.cashBoxId ?? current.cash_box_id);
    const projectId = patch.projectId !== undefined ? patch.projectId : current.project_id;
    assertAllowed(principal, projectId, cashBox);
    const row = validate({
      ...schemaFields(current),
      status: 'draft',
      doc_date: patch.docDate ?? current.doc_date,
      amount: patch.amount ?? current.amount,
      cash_box_id: cashBox.id,
      cash_account: cashBox.accountCode,
      expense_account: patch.expenseAccount ?? current.expense_account,
      project_id: projectId,
      memo: patch.memo !== undefined ? patch.memo : current.memo,
      rev: current.rev + 1,
    });
    // A held draft becomes a plain draft again; the server re-checks it on upload.
    await tx.execute(
      "UPDATE payment_vouchers SET status = 'draft', quarantine_reason = NULL, held_status = NULL, doc_date = ?, amount = ?, cash_box_id = ?, cash_account = ?, expense_account = ?, project_id = ?, memo = ?, rev = ? WHERE id = ?",
      [row.doc_date, row.amount, row.cash_box_id, row.cash_account, row.expense_account, row.project_id, row.memo, row.rev, id],
    );
    // The stored row as is: a draft saved under an older schema must stay editable.
    await recordAudit(tx, principal, { action: 'pv.update', tableName: 'payment_vouchers', rowId: id, before: business(current), after: business(row) }, now);
  });
}

/** Drafts are never deleted: 'discarded' is a tombstone with a newer rev, so a late older write cannot bring it back. */
export async function discardDraftVoucher(db: AbstractPowerSyncDatabase, id: string, now: Date = new Date()): Promise<void> {
  const principal = await getLocalPrincipal(db);
  await db.writeTransaction(async (tx) => {
    const current = await loadDraft(tx, principal, id);
    // The full rule, as ingest applies it to a discard: role, project scope and cash box owner.
    assertAllowed(principal, current.project_id, await loadCashBox(tx, current.cash_box_id));
    await tx.execute("UPDATE payment_vouchers SET status = 'discarded', quarantine_reason = NULL, held_status = NULL, rev = ? WHERE id = ?", [current.rev + 1, id]);
    await recordAudit(tx, principal, { action: 'pv.discard', tableName: 'payment_vouchers', rowId: id, before: { status: current.status }, after: { status: 'discarded' } }, now);
  });
}

/** M1b T15-m5: the one closed-period rule on the device, for the voucher screen and for finalizeVoucher. */
export async function isPeriodClosed(db: Pick<Transaction, 'getOptional'>, companyId: string, year: number, month: number): Promise<boolean> {
  const period = await db.getOptional<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [companyId, year, month]);
  return period?.status === 'closed';
}

/** Gives the draft its official number and posts its entry, all in one local transaction. */
export async function finalizeVoucher(db: AbstractPowerSyncDatabase, voucherId: string, hooks: FinalizeHooks = {}, now: Date = new Date()): Promise<string> {
  const principal = await getLocalPrincipal(db);
  const device = await requireLocalDevice(db);
  return db.writeTransaction(async (tx) => {
    const voucher = await loadDraft(tx, principal, voucherId);
    const cashBox = await loadCashBox(tx, voucher.cash_box_id);
    assertAllowed(principal, voucher.project_id, cashBox);
    const [year, month] = voucher.doc_date.split('-').map(Number) as [number, number];

    if (await isPeriodClosed(tx, voucher.company_id, year, month)) throw new PeriodClosedError(`Period ${year}-${month} is closed`);

    const key = counterKey(device.deviceCode, 'PV', year);
    const counter = await tx.getOptional<{ id: string; value: number }>('SELECT id, value FROM local_counters WHERE key = ?', [key]);
    const seq = (counter?.value ?? 0) + 1;
    if (counter) await tx.execute('UPDATE local_counters SET value = ? WHERE id = ?', [seq, counter.id]);
    else await tx.execute('INSERT INTO local_counters (id, key, value) VALUES (?, ?, ?)', [newId(), key, seq]);
    hooks.afterCounterIncrement?.();

    const docNumber = formatDocNumber('PV', device.deviceCode, year, seq);
    const row = validate({ ...schemaFields(voucher), status: 'posted', doc_number: docNumber, seq, cash_account: cashBox.accountCode, rev: voucher.rev + 1 });
    await tx.execute("UPDATE payment_vouchers SET status = 'posted', quarantine_reason = NULL, held_status = NULL, doc_number = ?, seq = ?, cash_account = ?, rev = ? WHERE id = ?", [
      docNumber,
      seq,
      row.cash_account,
      row.rev,
      voucherId,
    ]);

    const entry = postPaymentVoucher({
      id: voucher.id,
      docDate: row.doc_date,
      amount: row.amount,
      cashAccount: row.cash_account,
      expenseAccount: row.expense_account,
      projectId: row.project_id,
    });
    await tx.execute('INSERT INTO journal_entries (id, company_id, document_id, posting_version, entry_date, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      entry.id,
      voucher.company_id,
      entry.documentId,
      entry.postingVersion,
      entry.entryDate,
      now.toISOString(),
    ]);
    for (const line of entry.lines) {
      await tx.execute('INSERT INTO journal_lines (id, company_id, entry_id, line_no, account, project_id, debit, credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
        line.id,
        voucher.company_id,
        line.entryId,
        line.lineNo,
        line.account,
        line.projectId,
        line.debit,
        line.credit,
      ]);
    }
    await recordAudit(
      tx,
      principal,
      { action: 'pv.finalize', tableName: 'payment_vouchers', rowId: voucherId, before: { status: voucher.status }, after: { status: 'posted', doc_number: docNumber } },
      now,
    );
    return docNumber;
  });
}
