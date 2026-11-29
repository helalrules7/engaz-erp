import { z } from 'zod';
import { compareMoney, toMoney } from './money';
import { hasNul, toWellFormedText } from './text';

function isRealDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  if (year < 2000 || year > 2999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Free text: no NUL (Postgres text rejects it), lone surrogates become U+FFFD so a replay compares equal. */
function freeText(max: number) {
  return z
    .string()
    .max(max)
    .refine((value) => !hasNul(value), 'NUL is not allowed')
    .transform(toWellFormedText);
}

const nullable = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? null);

export const docDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate, 'not a real date');

export const amountSchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/)
  .transform((value) => toMoney(value))
  .refine((value) => compareMoney(value, '0.00') === 1, 'must be positive');

export const accountCodeSchema = freeText(64).refine((value) => value.length > 0, 'required');

/** A10: zero or more; 0.00 sends every approval of that role to the owner. */
export const approvalLimitSchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/)
  .transform((value) => toMoney(value));

/** The owner's company setting (A10): every approving role in one set, no partial update, no extra key. */
export const roleApprovalLimitsSchema = z.strictObject({
  accountant: approvalLimitSchema,
  treasurer: approvalLimitSchema,
  storekeeper: approvalLimitSchema,
  engineer: approvalLimitSchema,
});

export const VOUCHER_STATUSES = ['draft', 'posted', 'discarded'] as const;

/** One payment_vouchers row as the device writes it and the server stores it. Used by packages/data and ingest. */
export const paymentVoucherRowSchema = z.object({
  company_id: z.uuid(),
  device_id: z.uuid(),
  doc_number: nullable(z.string().max(32)),
  seq: nullable(z.number().int().min(1).max(999_999)),
  status: z.enum(VOUCHER_STATUSES),
  doc_date: docDateSchema,
  amount: amountSchema,
  cash_box_id: z.uuid(),
  cash_account: accountCodeSchema,
  expense_account: accountCodeSchema,
  project_id: nullable(z.uuid()),
  memo: nullable(freeText(500)),
  rev: z.number().int().min(1),
  created_at: z.iso.datetime({ offset: true }),
});

export type PaymentVoucherRow = z.infer<typeof paymentVoucherRowSchema>;

/** The device stores before/after as JSON text; the server stores jsonb. Both must be a JSON object or null. */
const jsonObjectText = z
  .string()
  .max(20_000)
  .transform((text, ctx) => {
    try {
      const value: unknown = JSON.parse(text);
      if (value === null || (typeof value === 'object' && !Array.isArray(value))) return value as Record<string, unknown> | null;
    } catch {
      // fall through to the issue below
    }
    ctx.addIssue({ code: 'custom', message: 'expected a JSON object' });
    return z.NEVER;
  });

const jsonObject = z.union([z.null(), z.record(z.string(), z.unknown()), jsonObjectText]);

/** One audit_log row (spec 8.3): who, from which device, what, before and after, device time. */
export const auditEntryRowSchema = z.object({
  company_id: z.uuid(),
  user_id: z.uuid(),
  device_id: z.uuid().nullable(),
  action: z.string().max(64).regex(/^[a-z]+(\.[a-z_]+)+$/),
  table_name: z.string().max(64).regex(/^[a-z_]+$/).nullable(),
  row_id: z.string().max(64).nullable(),
  before: jsonObject,
  after: jsonObject,
  device_at: z.iso.datetime({ offset: true }),
});

export type AuditEntryRow = z.infer<typeof auditEntryRowSchema>;
