import { compareMoney, toMoney } from '@engaz/domain';
import { z } from 'zod';
import { toWellFormedText } from './db-errors';

export const crudOpSchema = z.object({
  op: z.enum(['PUT', 'PATCH', 'DELETE']),
  table: z.string().min(1),
  id: z.string().uuid(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const uploadBodySchema = z.object({
  deviceId: z.string().uuid(),
  ops: z.array(z.unknown()),
});

function isRealDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  if (year < 2000 || year > 2999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export type CrudOpInput = z.infer<typeof crudOpSchema>;

// Free-text fields get the same lone-surrogate normalization as the stored text, so a replay compares equal.
// The uuid, enum, date and amount fields are pattern-checked, which already rejects any surrogate.
export const voucherRowSchema = z.object({
  company_id: z.string().uuid(),
  device_id: z.string().uuid(),
  doc_number: z.string().transform(toWellFormedText).nullish().transform((value) => value ?? null),
  seq: z.number().int().min(1).max(999999).nullish().transform((value) => value ?? null),
  status: z.enum(['draft', 'posted']),
  doc_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate),
  amount: z
    .string()
    .regex(/^\d{1,16}(\.\d{1,2})?$/)
    .transform((value) => toMoney(value))
    .refine((value) => compareMoney(value, '0.00') === 1),
  cash_account: z.string().min(1).transform(toWellFormedText),
  expense_account: z.string().min(1).transform(toWellFormedText),
  project_id: z.string().uuid().nullish().transform((value) => value ?? null),
  memo: z.string().transform(toWellFormedText).nullish().transform((value) => value ?? null),
});

export type VoucherRow = z.infer<typeof voucherRowSchema>;

export interface IngestContext {
  companyId: string;
  deviceId: string;
  deviceCode: string;
}

export type QuarantineReason =
  | 'invalid_payload'
  | 'company_mismatch'
  | 'device_mismatch'
  | 'immutable_document'
  | 'bad_number'
  | 'duplicate_number'
  | 'period_closed'
  | 'read_only_table'
  | 'unknown_table';

export type ApplyResult = { kind: 'applied' } | { kind: 'quarantined'; reason: QuarantineReason };
