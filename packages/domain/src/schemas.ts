import { z } from 'zod';
import { compareMoney, toMoney } from './money';
import { isDeviceCode } from './numbering';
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

export const accountCodeSchema = freeText(64).refine((value) => value.trim().length > 0, 'required');

/** An identifier: unlike free text it is never silently rewritten, so NUL and lone surrogates are rejected. */
function idText(max: number) {
  return z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !hasNul(value), 'NUL is not allowed')
    .refine((value) => toWellFormedText(value) === value, 'lone surrogate is not allowed');
}

/** `{TYPE}-{DEVICE}-{YYYY}-{SEQ6}` as formatDocNumber writes it, e.g. PV-M03-2026-000412. */
const docNumberSchema = z
  .string()
  .max(32)
  .refine((value) => {
    const parts = value.split('-');
    if (parts.length !== 4) return false;
    const [type, device, year, seq] = parts as [string, string, string, string];
    return (
      /^[A-Z]{2,4}$/.test(type) &&
      isDeviceCode(device) &&
      /^\d{4}$/.test(year) &&
      Number(year) >= 2000 &&
      Number(year) <= 2999 &&
      /^\d{6}$/.test(seq) &&
      Number(seq) >= 1
    );
  }, 'not a document number');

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
export const paymentVoucherRowSchema = z.strictObject({
  company_id: z.uuid(),
  device_id: z.uuid(),
  doc_number: nullable(docNumberSchema),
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

const MAX_JSON_CHARS = 20_000;

const MAX_JSON_DEPTH = 64;

/**
 * Same rules as freeText, applied to every key and string of a JSON value. Null when it holds a NUL, nests deeper
 * than MAX_JSON_DEPTH, or two keys collide after surrogate cleaning (that would silently drop data).
 */
function cleanJson(value: unknown, depth = 0): { value: unknown } | null {
  if (typeof value === 'string') return hasNul(value) ? null : { value: toWellFormedText(value) };
  if (value === null || typeof value !== 'object') return { value };
  if (depth >= MAX_JSON_DEPTH) return null;
  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (const item of value) {
      const clean = cleanJson(item, depth + 1);
      if (!clean) return null;
      items.push(clean.value);
    }
    return { value: items };
  }
  // Object.fromEntries defines own properties, so a "__proto__" key stays data instead of setting the prototype.
  const seen = new Set<string>();
  const entries: [string, unknown][] = [];
  for (const [key, item] of Object.entries(value)) {
    const cleanKey = cleanJson(key, depth + 1);
    const clean = cleanJson(item, depth + 1);
    if (!cleanKey || !clean) return null;
    const k = cleanKey.value as string;
    if (seen.has(k)) return null;
    seen.add(k);
    entries.push([k, clean.value]);
  }
  return { value: Object.fromEntries(entries) };
}

/**
 * The device stores before/after as JSON text; the server stores jsonb. Both forms must be a JSON object or null,
 * hold no NUL (jsonb 22P05), get lone surrogates replaced (jsonb 22P02) and stay under 20,000 characters.
 * A missing key is null: PowerSync leaves NULL columns out of a PUT's opData.
 */
const jsonObject = nullable(z.unknown()).transform((input, ctx): Record<string, unknown> | null => {
  const fail = (message: string) => {
    ctx.addIssue({ code: 'custom', message });
    return z.NEVER;
  };
  if (input === null) return null;
  let parsed: unknown = input;
  if (typeof input === 'string') {
    if (input.length > MAX_JSON_CHARS) return fail('too long');
    try {
      parsed = JSON.parse(input);
    } catch {
      return fail('expected a JSON object');
    }
    if (parsed === null) return null;
  }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) return fail('expected a JSON object');
  const clean = cleanJson(parsed);
  if (!clean) return fail('NUL, excessive nesting or colliding keys are not allowed');
  let size: number;
  try {
    size = JSON.stringify(clean.value).length;
  } catch {
    return fail('expected a JSON object');
  }
  if (size > MAX_JSON_CHARS) return fail('too long');
  return clean.value as Record<string, unknown>;
});

/** One audit_log row (spec 8.3): who, from which device, what, before and after, device time. Nullable keys may be missing (PowerSync PUT opData). */
export const auditEntryRowSchema = z.strictObject({
  company_id: z.uuid(),
  user_id: z.uuid(),
  device_id: nullable(z.uuid()),
  action: z.string().max(64).regex(/^[a-z]+(\.[a-z_]+)+$/),
  table_name: nullable(z.string().max(64).regex(/^[a-z_]+$/)),
  row_id: nullable(idText(64)),
  before: jsonObject,
  after: jsonObject,
  device_at: z.iso.datetime({ offset: true }),
});

export type AuditEntryRow = z.infer<typeof auditEntryRowSchema>;

/** M1b: the company logo as a data URL in companies.logo_data_url (decision D12): PNG, JPEG or WebP, about 150 KB at most. */
export const COMPANY_LOGO_MAX_CHARS = 200_000;
const LOGO_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const companyName = (min: number) =>
  freeText(80)
    .transform((value) => value.trim())
    .refine((value) => value.length >= min, 'too short');

/** The owner's company identity (settings.manage). nameEn is optional (decision D13); null clears it or the logo. */
export const companyIdentitySchema = z.strictObject({
  name: companyName(2),
  nameEn: nullable(companyName(0)).transform((value) => (value === '' ? null : value)),
  logoDataUrl: nullable(z.string().max(COMPANY_LOGO_MAX_CHARS).regex(LOGO_DATA_URL)),
});

export type CompanyIdentity = z.output<typeof companyIdentitySchema>;
