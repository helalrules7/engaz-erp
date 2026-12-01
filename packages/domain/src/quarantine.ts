/** Every reason the server can hold an op for (spec 5.5). The device shows these to the user. */
export const QUARANTINE_REASONS = [
  'invalid_payload',
  'company_mismatch',
  'device_mismatch',
  'id_conflict',
  'immutable_document',
  'rev_conflict',
  'delete_not_allowed',
  'append_only',
  'bad_number',
  'duplicate_number',
  'period_closed',
  'read_only_table',
  'unknown_table',
  'forbidden',
  'out_of_scope',
  'not_owner',
  'unknown_cash_box',
  'entry_mismatch',
  // A6 (C3): a sync file from a device revoked by the owner without wipe, or from a disabled user. Stored, never applied (a signed-out device's file is applied normally).
  'device_revoked',
  'user_disabled',
  // M1c (restore plan): a sync file from a device this server does not know, for example after it came back from an older backup. Stored, never applied.
  'device_unknown',
] as const;

export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];
