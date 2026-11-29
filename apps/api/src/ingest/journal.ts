import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { journalEntries, journalLines, paymentVouchers, type Tx } from '@engaz/db';
import { compareMoney } from '@engaz/domain';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';

const entryOpSchema = z.object({
  company_id: z.uuid(),
  document_id: z.uuid(),
  posting_version: z.number().int().min(1),
  entry_date: z.string(),
});

const lineOpSchema = z.object({
  company_id: z.uuid(),
  entry_id: z.uuid(),
  line_no: z.number().int().min(1),
  account: z.string(),
  project_id: z.uuid().nullish().transform((value) => value ?? null),
  debit: z.string(),
  credit: z.string(),
});

const held = (reason: 'append_only' | 'invalid_payload' | 'entry_mismatch' | 'company_mismatch'): ApplyResult => ({ kind: 'quarantined', reason });
const APPLIED: ApplyResult = { kind: 'applied' };

function sameMoney(a: string, b: string): boolean {
  try {
    return compareMoney(a, b) === 0;
  } catch {
    return false;
  }
}

/** The server posts from the document itself; a device entry is only compared with it, never stored as given. */
export async function applyJournalEntryOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return held('append_only');
  const parsed = entryOpSchema.safeParse(op.data ?? {});
  if (!parsed.success) return held('invalid_payload');
  if (parsed.data.company_id !== ctx.companyId) return held('company_mismatch');
  const device = parsed.data;
  const [stored] = await tx.select().from(journalEntries).where(eq(journalEntries.id, op.id)).limit(1);
  if (stored) {
    const same = stored.documentId === device.document_id && stored.postingVersion === device.posting_version && stored.entryDate === device.entry_date;
    return same ? APPLIED : held('entry_mismatch');
  }
  const [document] = await tx.select({ status: paymentVouchers.status }).from(paymentVouchers).where(eq(paymentVouchers.id, device.document_id)).limit(1);
  // Order dependency: "entry not on server, voucher not posted -> applied" holds only if the device sent the
  // voucher's posting op before its journal rows (packages/data finalizeVoucher does this today). A journal row
  // that arrives first is accepted here, but never stored: the server posts from the voucher.
  // Posted on the server means its entry exists under the deterministic id; a device entry with another id differs.
  return document?.status === 'posted' ? held('entry_mismatch') : APPLIED;
}

export async function applyJournalLineOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return held('append_only');
  const parsed = lineOpSchema.safeParse(op.data ?? {});
  if (!parsed.success) return held('invalid_payload');
  if (parsed.data.company_id !== ctx.companyId) return held('company_mismatch');
  const device = parsed.data;
  const [stored] = await tx.select().from(journalLines).where(eq(journalLines.id, op.id)).limit(1);
  if (stored) {
    const same =
      stored.entryId === device.entry_id &&
      stored.lineNo === device.line_no &&
      stored.account === device.account &&
      stored.projectId === device.project_id &&
      sameMoney(stored.debit, device.debit) &&
      sameMoney(stored.credit, device.credit);
    return same ? APPLIED : held('entry_mismatch');
  }
  const [entry] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.id, device.entry_id)).limit(1);
  return entry ? held('entry_mismatch') : APPLIED;
}
