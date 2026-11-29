import { toMoney } from '@alatif/domain';
import { z } from 'zod';

export const crudOpSchema = z.object({
  op: z.enum(['PUT', 'PATCH', 'DELETE']),
  table: z.string().min(1),
  id: z.string().uuid(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const uploadBodySchema = z.object({
  deviceId: z.string().uuid(),
  ops: z.array(crudOpSchema).max(1000),
});

export type CrudOpInput = z.infer<typeof crudOpSchema>;

export const voucherRowSchema = z.object({
  company_id: z.string().uuid(),
  device_id: z.string().uuid(),
  doc_number: z.string().nullish().transform((value) => value ?? null),
  seq: z.number().int().positive().nullish().transform((value) => value ?? null),
  status: z.enum(['draft', 'posted']),
  doc_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/).transform((value) => toMoney(value)),
  cash_account: z.string().min(1),
  expense_account: z.string().min(1),
  project_id: z.string().uuid().nullish().transform((value) => value ?? null),
  memo: z.string().nullish().transform((value) => value ?? null),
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
