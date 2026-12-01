import type { Principal, QuarantineReason } from '@engaz/domain';
import { z } from 'zod';

export type { QuarantineReason };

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

export type CrudOpInput = z.infer<typeof crudOpSchema>;

/** A6 + C3, and M1c (restore plan): why every op of an imported file is held instead of applied. */
export type HoldAllReason = Extract<QuarantineReason, 'device_revoked' | 'user_disabled' | 'device_unknown'>;

export interface IngestContext {
  companyId: string;
  deviceId: string;
  deviceCode: string;
  /** The author device's user as the server sees them now; every permission check in ingest uses this. */
  principal: Principal;
  /** Set only for an imported file whose device was revoked without wipe, whose user is disabled, or that this server does not know. */
  holdReason: HoldAllReason | null;
}

export type ApplyResult = { kind: 'applied' } | { kind: 'quarantined'; reason: QuarantineReason };
