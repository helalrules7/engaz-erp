import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, type Tx } from '@engaz/db';
import { formatDocNumber, postPaymentVoucher, type JournalEntry } from '@engaz/domain';
import { voucherRowSchema, type ApplyResult, type CrudOpInput, type IngestContext, type QuarantineReason, type VoucherRow } from './types';


type StoredVoucher = Omit<VoucherRow, 'status'> & { status: string };

const BUSINESS_FIELDS = [
  'company_id', 'device_id', 'doc_number', 'seq', 'doc_date', 'amount', 'cash_account', 'expense_account', 'project_id', 'memo',
] as const;

function fromDb(row: typeof paymentVouchers.$inferSelect): StoredVoucher {
  return {
    company_id: row.companyId,
    device_id: row.deviceId,
    doc_number: row.docNumber,
    seq: row.seq,
    status: row.status,
    doc_date: row.docDate,
    amount: row.amount,
    cash_account: row.cashAccount,
    expense_account: row.expenseAccount,
    project_id: row.projectId,
    memo: row.memo,
  };
}

// A replayed draft PUT carries no number yet; the posted row legitimately has one.
const NUMBERING_FIELDS: readonly string[] = ['doc_number', 'seq'];

function sameBusinessContent(stored: StoredVoucher, incoming: VoucherRow): boolean {
  const fields = incoming.status === 'draft' ? BUSINESS_FIELDS.filter((field) => !NUMBERING_FIELDS.includes(field)) : BUSINESS_FIELDS;
  return fields.every((field) => String(stored[field] ?? '') === String(incoming[field] ?? ''));
}

async function upsertVoucher(tx: Tx, id: string, row: VoucherRow, quarantineReason: QuarantineReason | null, exists: boolean): Promise<void> {
  const fields = {
    companyId: row.company_id,
    deviceId: row.device_id,
    docNumber: row.doc_number,
    seq: row.seq,
    status: quarantineReason ? 'quarantined' : row.status,
    docDate: row.doc_date,
    amount: row.amount,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
    memo: row.memo,
    quarantineReason,
  };
  if (!exists) {
    await tx.insert(paymentVouchers).values({ id, ...fields });
    return;
  }
  // Only a row still in draft may be overwritten; a posted or quarantined row is final.
  await tx.update(paymentVouchers).set(fields).where(and(eq(paymentVouchers.id, id), eq(paymentVouchers.status, 'draft')));
}

async function insertEntry(tx: Tx, companyId: string, entry: JournalEntry): Promise<void> {
  await tx
    .insert(journalEntries)
    .values({ id: entry.id, companyId, documentId: entry.documentId, postingVersion: entry.postingVersion, entryDate: entry.entryDate })
    .onConflictDoNothing();
  await tx
    .insert(journalLines)
    .values(
      entry.lines.map((line) => ({
        id: line.id,
        companyId,
        entryId: line.entryId,
        lineNo: line.lineNo,
        account: line.account,
        projectId: line.projectId,
        debit: line.debit,
        credit: line.credit,
      })),
    )
    .onConflictDoNothing();
}

export async function applyVoucherOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  const [existingRow] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, op.id)).limit(1);
  const existing = existingRow ? fromDb(existingRow) : null;
  if (existing) {
    if (existing.company_id !== ctx.companyId) return { kind: 'quarantined', reason: 'company_mismatch' };
    if (existing.device_id !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
  }

  if (op.op === 'DELETE') {
    if (!existing) return { kind: 'applied' };
    if (existing.status !== 'draft') return { kind: 'quarantined', reason: 'immutable_document' };
    await tx.delete(paymentVouchers).where(eq(paymentVouchers.id, op.id));
    return { kind: 'applied' };
  }

  const parsed = voucherRowSchema.safeParse({ ...(existing ?? {}), ...(op.data ?? {}) });
  if (!parsed.success) return { kind: 'quarantined', reason: 'invalid_payload' };
  const row = parsed.data;

  if (row.company_id !== ctx.companyId) return { kind: 'quarantined', reason: 'company_mismatch' };
  if (row.device_id !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
  if (existing && existing.status !== 'draft') {
    return sameBusinessContent(existing, row) ? { kind: 'applied' } : { kind: 'quarantined', reason: 'immutable_document' };
  }

  if (row.status === 'draft') {
    await upsertVoucher(tx, op.id, { ...row, doc_number: null, seq: null }, null, existing !== null);
    return { kind: 'applied' };
  }

  const [year, month] = row.doc_date.split('-').map(Number) as [number, number];
  if (row.seq === null || row.doc_number !== formatDocNumber('PV', ctx.deviceCode, year, row.seq)) {
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'bad_number', existing !== null);
    return { kind: 'quarantined', reason: 'bad_number' };
  }

  const [duplicate] = await tx
    .select({ id: paymentVouchers.id })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.companyId, ctx.companyId), eq(paymentVouchers.docNumber, row.doc_number)))
    .limit(1);
  if (duplicate && duplicate.id !== op.id) {
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'duplicate_number', existing !== null);
    return { kind: 'quarantined', reason: 'duplicate_number' };
  }

  const [period] = await tx
    .select({ status: periods.status })
    .from(periods)
    .where(and(eq(periods.companyId, ctx.companyId), eq(periods.year, year), eq(periods.month, month)))
    .limit(1);
  if (period?.status === 'closed') {
    await upsertVoucher(tx, op.id, row, 'period_closed', existing !== null);
    return { kind: 'quarantined', reason: 'period_closed' };
  }

  await upsertVoucher(tx, op.id, row, null, existing !== null);
  const entry = postPaymentVoucher({
    id: op.id,
    docDate: row.doc_date,
    amount: row.amount,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
  });
  await insertEntry(tx, ctx.companyId, entry);
  return { kind: 'applied' };
}
