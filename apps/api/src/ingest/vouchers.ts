import { and, eq, lt, or } from 'drizzle-orm';
import { cashBoxes, journalEntries, journalLines, paymentVouchers, periods, projects, type Tx } from '@engaz/db';
import {
  formatDocNumber,
  isDeviceCode,
  isOpenDraftState,
  paymentVoucherRowSchema,
  postPaymentVoucher,
  voucherWriteDenial,
  type CashBoxKind,
  type CashBoxRef,
  type JournalEntry,
  type PaymentVoucherRow,
} from '@engaz/domain';
import type { z } from 'zod';
import type { ApplyResult, CrudOpInput, IngestContext, QuarantineReason } from './types';

type StoredVoucher = typeof paymentVouchers.$inferSelect;
type VoucherValues = Omit<typeof paymentVouchers.$inferInsert, 'id'>;

const COMPARED_FIELDS = ['status', 'doc_number', 'seq', 'doc_date', 'amount', 'cash_box_id', 'cash_account', 'expense_account', 'project_id', 'memo'] as const;

/** The columns the device writes: exactly the keys of the strict row schema. */
const DEVICE_FIELDS: ReadonlySet<string> = new Set(Object.keys(paymentVoucherRowSchema.shape));

/** Reasons that mean the row is not this device's to store: another company, another device, or an id this company cannot see. */
const NEVER_STORED: ReadonlySet<QuarantineReason> = new Set<QuarantineReason>(['company_mismatch', 'device_mismatch', 'id_conflict']);

/**
 * The op's data restricted to the device's columns. The strict schema would reject `id` or a server-owned column
 * (quarantine_reason, held_status, received_at); none of them is ever written from an op, so they are dropped here.
 */
function deviceFields(data: Record<string, unknown> | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data ?? {}).filter(([key]) => DEVICE_FIELDS.has(key)));
}

/** A draft, or a draft ingest held (review I1): the only rows a newer op from their own device may change. */
function isOpenDraft(row: StoredVoucher): boolean {
  return isOpenDraftState(row.status, row.heldStatus);
}

/** The stored row in the device's column names, for merging a PATCH and comparing a replay. A held row merges as what the device sent. */
function storedAsRow(row: StoredVoucher): Record<string, unknown> {
  return {
    company_id: row.companyId,
    device_id: row.deviceId,
    doc_number: row.docNumber,
    seq: row.seq,
    status: row.status === 'quarantined' ? (row.heldStatus ?? 'posted') : row.status,
    doc_date: row.docDate,
    amount: row.amount,
    cash_box_id: row.cashBoxId,
    cash_account: row.cashAccount,
    expense_account: row.expenseAccount,
    project_id: row.projectId,
    memo: row.memo,
    rev: row.rev,
    created_at: row.createdAt?.toISOString() ?? null,
  };
}

/** A draft never carries a number on the server, so a replayed draft is compared without one. */
function sameContent(stored: StoredVoucher, incoming: PaymentVoucherRow): boolean {
  const before = storedAsRow(stored);
  const after: Record<string, unknown> = incoming.status === 'posted' ? incoming : { ...incoming, doc_number: null, seq: null };
  return COMPARED_FIELDS.every((field) => String(before[field] ?? '') === String(after[field] ?? ''));
}

function values(ctx: IngestContext, row: PaymentVoucherRow, status: string, keepNumber: boolean): VoucherValues {
  return {
    companyId: ctx.companyId,
    deviceId: ctx.deviceId,
    docNumber: keepNumber ? row.doc_number : null,
    seq: keepNumber ? row.seq : null,
    status,
    docDate: row.doc_date,
    amount: row.amount,
    cashBoxId: row.cash_box_id,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
    memo: row.memo,
    quarantineReason: null,
    heldStatus: null,
    rev: row.rev,
    createdAt: new Date(row.created_at),
  };
}

function pick<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

/** Whatever was valid in a bad op, field by field, so the held row shows the device its number and reason. */
function quarantinedValues(
  ctx: IngestContext,
  existing: StoredVoucher | null,
  merged: Record<string, unknown>,
  reason: QuarantineReason,
  keepNumber: boolean,
): VoucherValues {
  const shape = paymentVoucherRowSchema.shape;
  const createdAt = pick(shape.created_at, merged.created_at);
  const docDate = pick(shape.doc_date, merged.doc_date);
  const seq = pick(shape.seq, merged.seq);
  const docNumber = pick(shape.doc_number, merged.doc_number);
  const sent = merged.status;
  // An open held draft stays a draft when the op's status is not a device status; anything else invalid is treated as posted, so it can never be edited again.
  const heldStatus =
    sent === 'draft' || sent === 'discarded' || sent === 'posted'
      ? sent
      : existing?.status === 'quarantined' && existing.heldStatus === 'draft' ? 'draft' : 'posted';
  // Review M2: keep a number only when it is this device's own series, so a junk number never collides with another held row.
  // Like a stored draft, a held draft or discard never keeps a number.
  const ownNumber =
    keepNumber &&
    // A file of a device this server does not know (device_unknown) has no code to check a number against.
    isDeviceCode(ctx.deviceCode) &&
    heldStatus === 'posted' &&
    docNumber !== null &&
    seq !== null &&
    docDate !== null &&
    docNumber === formatDocNumber('PV', ctx.deviceCode, Number(docDate.slice(0, 4)), seq);
  return {
    companyId: ctx.companyId,
    deviceId: ctx.deviceId,
    docNumber: ownNumber ? docNumber : null,
    seq: ownNumber ? seq : null,
    status: 'quarantined',
    docDate,
    amount: pick(shape.amount, merged.amount),
    cashBoxId: pick(shape.cash_box_id, merged.cash_box_id),
    cashAccount: pick(shape.cash_account, merged.cash_account),
    expenseAccount: pick(shape.expense_account, merged.expense_account),
    projectId: pick(shape.project_id, merged.project_id),
    memo: pick(shape.memo, merged.memo),
    quarantineReason: reason,
    heldStatus,
    rev: pick(shape.rev, merged.rev) ?? 0,
    createdAt: createdAt === null ? null : new Date(createdAt),
  };
}

/** True when another voucher of the company already has this number. */
async function numberTaken(tx: Tx, ctx: IngestContext, id: string, docNumber: string): Promise<boolean> {
  const [duplicate] = await tx
    .select({ id: paymentVouchers.id })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.companyId, ctx.companyId), eq(paymentVouchers.docNumber, docNumber)))
    .limit(1);
  return duplicate !== undefined && duplicate.id !== id;
}

/** Insert when no row is visible; otherwise update only this device's open draft (held or not), and only with a newer rev. */
export async function writeVoucher(tx: Tx, ctx: IngestContext, id: string, existing: StoredVoucher | null, next: VoucherValues): Promise<void> {
  if (!existing) {
    await tx.insert(paymentVouchers).values({ id, ...next });
    return;
  }
  const updated = await tx
    .update(paymentVouchers)
    .set(next)
    .where(
      and(
        eq(paymentVouchers.id, id),
        or(eq(paymentVouchers.status, 'draft'), and(eq(paymentVouchers.status, 'quarantined'), eq(paymentVouchers.heldStatus, 'draft'))),
        eq(paymentVouchers.deviceId, ctx.deviceId),
        lt(paymentVouchers.rev, next.rev ?? 0),
      ),
    )
    .returning({ id: paymentVouchers.id });
  // Never report a write that did not happen: the savepoint rolls back and the device retries on the 5xx.
  if (updated.length === 0) throw new Error(`writeVoucher: no row updated for ${id}`);
}

/**
 * Every held voucher of this device leaves a stored 'quarantined' row (M0 report task 1.7, review I1): a posted one
 * keeps its own-series number unless another voucher has it, and a draft keeps its amount, box and project, so
 * PowerSync never reverts or deletes the device's row and a later posting PATCH merges onto real values.
 * Rows of another company or device are never stored.
 */
async function hold(
  tx: Tx,
  ctx: IngestContext,
  id: string,
  existing: StoredVoucher | null,
  merged: Record<string, unknown>,
  reason: QuarantineReason,
  keepNumber = true,
): Promise<ApplyResult> {
  if (!NEVER_STORED.has(reason)) {
    // Keep the first real reason: a later payload problem on a held row must not hide why it was held.
    const kept: QuarantineReason =
      reason === 'invalid_payload' && existing?.status === 'quarantined' && existing.quarantineReason !== null && existing.quarantineReason !== 'invalid_payload'
        ? (existing.quarantineReason as QuarantineReason)
        : reason;
    const next = quarantinedValues(ctx, existing, merged, kept, keepNumber);
    const mine = existing !== null && existing.deviceId === ctx.deviceId && isOpenDraft(existing) && (next.rev ?? 0) > existing.rev;
    if (!existing || mine) {
      // A number another voucher already has (a reused counter) would fail the unique index and lose the held row.
      const free = !next.docNumber || !(await numberTaken(tx, ctx, id, next.docNumber));
      await writeVoucher(tx, ctx, id, existing, free ? next : { ...next, docNumber: null, seq: null });
    }
  }
  return { kind: 'quarantined', reason };
}

/** The company filter repeats what RLS already enforces: a box of another company is never found. */
async function loadCashBox(tx: Tx, ctx: IngestContext, id: string): Promise<CashBoxRef | null> {
  const [box] = await tx
    .select()
    .from(cashBoxes)
    .where(and(eq(cashBoxes.id, id), eq(cashBoxes.companyId, ctx.companyId)))
    .limit(1);
  return box ? { id: box.id, kind: box.kind as CashBoxKind, ownerDeviceId: box.ownerDeviceId, accountCode: box.accountCode } : null;
}

/**
 * Task 9 review: project_id has no foreign key, and canActOnProject accepts any id for a role without project scope,
 * so the project must be one of this company's (RLS hides the others; the filter repeats it).
 */
async function projectDenial(tx: Tx, ctx: IngestContext, projectId: string | null): Promise<QuarantineReason | null> {
  if (projectId === null) return null;
  const [project] = await tx
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.companyId, ctx.companyId)))
    .limit(1);
  return project ? null : 'out_of_scope';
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
  const [found] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, op.id)).limit(1);
  const existing = found ?? null;
  if (existing && existing.deviceId !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
  // Documents are never hard-deleted: a discarded draft is a tombstone row with status 'discarded'.
  if (op.op === 'DELETE') return { kind: 'quarantined', reason: 'delete_not_allowed' };

  const data = deviceFields(op.data);
  const merged: Record<string, unknown> = { ...(existing ? storedAsRow(existing) : {}), ...data };
  const rev = paymentVoucherRowSchema.shape.rev.safeParse(data.rev);
  if (!rev.success) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');

  if (existing && rev.data <= existing.rev) {
    // Older than what we have (an edited draft replayed, a late sync file) or a voucher already held: nothing to do.
    if (rev.data < existing.rev || existing.status === 'quarantined') return { kind: 'applied' };
    const replay = paymentVoucherRowSchema.safeParse(merged);
    return replay.success && sameContent(existing, replay.data) ? { kind: 'applied' } : { kind: 'quarantined', reason: 'rev_conflict' };
  }
  // A posted, discarded or held-posted row is final; a held draft stays open to its own device (review I1).
  if (existing && !isOpenDraft(existing)) return { kind: 'quarantined', reason: 'immutable_document' };

  const parsed = paymentVoucherRowSchema.safeParse(merged);
  if (!parsed.success) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');
  const row = parsed.data;
  if (row.company_id !== ctx.companyId) return hold(tx, ctx, op.id, existing, merged, 'company_mismatch');
  if (row.device_id !== ctx.deviceId) return hold(tx, ctx, op.id, existing, merged, 'device_mismatch');

  const box = await loadCashBox(tx, ctx, row.cash_box_id);
  // A6 + C3: a file from an owner-revoked device (no wipe) or a disabled user is held whatever its permissions say.
  const denial =
    ctx.holdReason ?? voucherWriteDenial(ctx.principal, { projectId: row.project_id, cashBox: box }) ?? (await projectDenial(tx, ctx, row.project_id));
  if (denial) return hold(tx, ctx, op.id, existing, merged, denial);

  if (row.status !== 'posted') {
    await writeVoucher(tx, ctx, op.id, existing, values(ctx, row, row.status, false));
    return { kind: 'applied' };
  }

  if (row.cash_account !== box?.accountCode) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');
  const [year, month] = row.doc_date.split('-').map(Number) as [number, number];
  if (row.seq === null || row.doc_number !== formatDocNumber('PV', ctx.deviceCode, year, row.seq)) {
    return hold(tx, ctx, op.id, existing, merged, 'bad_number', false);
  }
  if (await numberTaken(tx, ctx, op.id, row.doc_number)) return hold(tx, ctx, op.id, existing, merged, 'duplicate_number', false);
  const [period] = await tx
    .select({ status: periods.status })
    .from(periods)
    .where(and(eq(periods.companyId, ctx.companyId), eq(periods.year, year), eq(periods.month, month)))
    .limit(1);
  if (period?.status === 'closed') return hold(tx, ctx, op.id, existing, merged, 'period_closed');

  await writeVoucher(tx, ctx, op.id, existing, values(ctx, row, 'posted', true));
  await insertEntry(
    tx,
    ctx.companyId,
    postPaymentVoucher({
      id: op.id,
      docDate: row.doc_date,
      amount: row.amount,
      cashAccount: row.cash_account,
      expenseAccount: row.expense_account,
      projectId: row.project_id,
    }),
  );
  return { kind: 'applied' };
}
