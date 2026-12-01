import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** Tables replicated to devices through PowerSync. Must match the powersync publication (migrations 0001 + 0003). */
export const SYNCED_TABLES = [
  'companies',
  'users',
  'user_projects',
  'projects',
  'cash_boxes',
  'warehouses',
  'periods',
  'payment_vouchers',
  'journal_entries',
  'journal_lines',
  'audit_log',
] as const;

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    kind: text('kind').notNull(),
    code: text('code').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** 'admin' (owner revoked it) or 'signed_out' (the user logged out, A7). */
    revokedReason: text('revoked_reason'),
    /** Set when the owner chose "revoke and wipe" (A6); the device erases itself on its next contact. */
    wipeRequestedAt: timestamp('wipe_requested_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    /**
     * D1 (review I2, Task 6 fix round 1): masterKeyId of the master behind the sync-file key this device PROVED it stored:
     * the master of the login that registered it, then refresh_sessions.file_key_id of each token it presents at a
     * refresh. Never what an answer only handed out: that answer may be lost. Null before M1c.
     */
    fileKeyId: text('file_key_id'),
    /** D1: the same for the escrow key, which only a password login hands out (refresh_sessions.escrow_key_id). Null before M1c. */
    escrowKeyId: text('escrow_key_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('devices_company_code_uq').on(t.companyId, t.code)],
);

export const periods = pgTable(
  'periods',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    status: text('status').notNull(),
  },
  (t) => [uniqueIndex('periods_company_year_month_uq').on(t.companyId, t.year, t.month)],
);

export const paymentVouchers = pgTable(
  'payment_vouchers',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    docNumber: text('doc_number'),
    seq: integer('seq'),
    status: text('status').notNull(),
    docDate: date('doc_date'),
    amount: numeric('amount', { precision: 18, scale: 2 }),
    cashBoxId: uuid('cash_box_id'),
    cashAccount: text('cash_account'),
    expenseAccount: text('expense_account'),
    projectId: uuid('project_id'),
    memo: text('memo'),
    quarantineReason: text('quarantine_reason'),
    /** The status the device sent when ingest held the row ('draft', 'posted', 'discarded'); null for a row never held (review I1). */
    heldStatus: text('held_status'),
    /** Bumped by the device on every write; ingest ignores ops whose rev is not newer (replays, late sync files). */
    rev: integer('rev').notNull().default(0),
    /** Device time (spec 8.3, M0 report task 5.1). */
    createdAt: timestamp('created_at', { withTimezone: true }),
    /** Server time. */
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payment_vouchers_company_doc_number_uq').on(t.companyId, t.docNumber),
    check('payment_vouchers_status_ck', sql`${t.status} IN ('draft', 'posted', 'discarded', 'quarantined')`),
    // A quarantined row keeps whatever was valid in a bad op (M0 report task 1.7); every other row is complete.
    check(
      'payment_vouchers_complete_ck',
      sql`${t.status} = 'quarantined' OR (${t.docDate} IS NOT NULL AND ${t.amount} IS NOT NULL AND ${t.cashBoxId} IS NOT NULL AND ${t.cashAccount} IS NOT NULL AND ${t.expenseAccount} IS NOT NULL AND ${t.createdAt} IS NOT NULL)`,
    ),
    check('payment_vouchers_held_status_ck', sql`${t.heldStatus} IS NULL OR (${t.status} = 'quarantined' AND ${t.heldStatus} IN ('draft', 'posted', 'discarded'))`),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    documentId: uuid('document_id').notNull(),
    postingVersion: integer('posting_version').notNull(),
    entryDate: date('entry_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('journal_entries_document_version_uq').on(t.documentId, t.postingVersion)],
);

export const journalLines = pgTable('journal_lines', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull(),
  entryId: uuid('entry_id').notNull().references(() => journalEntries.id),
  lineNo: integer('line_no').notNull(),
  account: text('account').notNull(),
  projectId: uuid('project_id'),
  debit: numeric('debit', { precision: 18, scale: 2 }).notNull(),
  credit: numeric('credit', { precision: 18, scale: 2 }).notNull(),
});

export const syncQuarantine = pgTable(
  'sync_quarantine',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    op: text('op').notNull(),
    payload: jsonb('payload').notNull(),
    reason: text('reason').notNull(),
    /** sha256 of the stored payload: the same op with a different payload is a different quarantine row. */
    payloadHash: text('payload_hash').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sync_quarantine_dedupe_v2_uq').on(t.deviceId, t.tableName, t.rowId, t.op, t.reason, t.payloadHash)],
);

export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    /** Decision D13: optional; the English UI shows `name` when it is null. */
    nameEn: text('name_en'),
    /** Decision D12: a PNG, JPEG or WebP data URL of at most 200,000 characters, synced with the company row. */
    logoDataUrl: text('logo_data_url'),
    /** A10: the owner's limit per approving role. All null until the owner saves them; until then every non-owner is 0.00. */
    approvalLimitAccountant: numeric('approval_limit_accountant', { precision: 18, scale: 2 }),
    approvalLimitTreasurer: numeric('approval_limit_treasurer', { precision: 18, scale: 2 }),
    approvalLimitStorekeeper: numeric('approval_limit_storekeeper', { precision: 18, scale: 2 }),
    approvalLimitEngineer: numeric('approval_limit_engineer', { precision: 18, scale: 2 }),
    approvalLimitsSetAt: timestamp('approval_limits_set_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // COALESCE: a NULL compared with >= is NULL, and a CHECK lets NULL through.
    check(
      'companies_approval_limits_ck',
      sql`(${t.approvalLimitsSetAt} IS NULL AND num_nonnulls(${t.approvalLimitAccountant}, ${t.approvalLimitTreasurer}, ${t.approvalLimitStorekeeper}, ${t.approvalLimitEngineer}) = 0) OR (${t.approvalLimitsSetAt} IS NOT NULL AND COALESCE(${t.approvalLimitAccountant}, -1) >= 0 AND COALESCE(${t.approvalLimitTreasurer}, -1) >= 0 AND COALESCE(${t.approvalLimitStorekeeper}, -1) >= 0 AND COALESCE(${t.approvalLimitEngineer}, -1) >= 0)`,
    ),
    check(
      'companies_logo_ck',
      sql`${t.logoDataUrl} IS NULL OR (length(${t.logoDataUrl}) <= 200000 AND ${t.logoDataUrl} ~ '^data:image/(png|jpeg|webp);base64,')`,
    ),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull().references(() => companies.id),
    email: text('email'),
    phone: text('phone'),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(),
    /** Kept equal to syncScopeFor(role) by the API and by users_sync_scope_ck; Sync Streams filter on it. */
    syncScope: text('sync_scope').notNull(),
    /** A10: this user's own override; null = the role limit from companies. Never set for the owner or the auditor. */
    approvalLimit: numeric('approval_limit', { precision: 18, scale: 2 }),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_phone_uq').on(t.phone),
    check('users_identifier_ck', sql`${t.email} IS NOT NULL OR ${t.phone} IS NOT NULL`),
    check('users_role_ck', sql`${t.role} IN ('owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor')`),
    // M1a final review T4: the API's zod schema is non-negative; the database says so too.
    check('users_approval_limit_ck', sql`${t.approvalLimit} IS NULL OR ${t.approvalLimit} >= 0`),
    check(
      'users_sync_scope_ck',
      sql`${t.syncScope} = CASE ${t.role} WHEN 'owner' THEN 'full' WHEN 'accountant' THEN 'full' WHEN 'auditor' THEN 'full' WHEN 'treasurer' THEN 'treasury' WHEN 'storekeeper' THEN 'stores' ELSE 'site' END`,
    ),
  ],
);

/** Never published to PowerSync: password hashes stay out of replication. */
export const userCredentials = pgTable('user_credentials', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  companyId: uuid('company_id').notNull(),
  passwordHash: text('password_hash').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Review R1: why a refresh session ended. Only an 'admin_disable' token that was never rotated is no sign that someone
 * else holds it; a rotated one coming back is still theft (A3).
 */
export type RefreshRevokeReason = 'reuse' | 'logout' | 'retry' | 'device_revoked' | 'admin_disable';

export const refreshSessions = pgTable(
  'refresh_sessions',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    /** sha256 hex of the opaque refresh token; the token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    /** The session this one rotated into; a retry within 60 s swaps it while it is still unused (review I4). */
    replacedBy: uuid('replaced_by'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** Review R1: why it ended. Only 'admin_disable' on a never-rotated token is no sign of a second holder; null for rows from before M1b. */
    revokedReason: text('revoked_reason').$type<RefreshRevokeReason>(),
    /**
     * D1 (Task 6 fix round 1): masterKeyId of the master behind the sync-file key the answer carrying this token handed
     * out. devices.file_key_id takes it when the device presents the token. Null for rows from before M1c.
     */
    fileKeyId: text('file_key_id'),
    /** D1: the same for the escrow keys; set only on a session a password login started (a refresh hands out none). */
    escrowKeyId: text('escrow_key_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('refresh_sessions_token_hash_uq').on(t.tokenHash),
    check(
      'refresh_sessions_revoked_reason_ck',
      sql`${t.revokedReason} IS NULL OR ${t.revokedReason} IN ('reuse', 'logout', 'retry', 'device_revoked', 'admin_disable')`,
    ),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('projects_company_code_uq').on(t.companyId, t.code)],
);

export const userProjects = pgTable(
  'user_projects',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    projectId: uuid('project_id').notNull().references(() => projects.id),
  },
  (t) => [uniqueIndex('user_projects_user_project_uq').on(t.userId, t.projectId)],
);

/** Cash boxes, banks and engineer custody (spec 5.4). Paying out is allowed from owner_device_id only. */
export const cashBoxes = pgTable(
  'cash_boxes',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    accountCode: text('account_code').notNull(),
    projectId: uuid('project_id').references(() => projects.id),
    ownerDeviceId: uuid('owner_device_id').references(() => devices.id),
    /** The owner device's user, copied at assignment so Sync Streams need no join. */
    ownerUserId: uuid('owner_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('cash_boxes_kind_ck', sql`${t.kind} IN ('cash', 'bank', 'custody')`),
    check('cash_boxes_owner_ck', sql`(${t.ownerDeviceId} IS NULL) = (${t.ownerUserId} IS NULL)`),
  ],
);

export const warehouses = pgTable(
  'warehouses',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    name: text('name').notNull(),
    projectId: uuid('project_id').references(() => projects.id),
    ownerDeviceId: uuid('owner_device_id').references(() => devices.id),
    ownerUserId: uuid('owner_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('warehouses_owner_ck', sql`(${t.ownerDeviceId} IS NULL) = (${t.ownerUserId} IS NULL)`)],
);

/** Append-only (spec 8.3): no UPDATE/DELETE grant for engaz_app and a trigger that refuses both for everyone. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull(),
    deviceId: uuid('device_id'),
    action: text('action').notNull(),
    tableName: text('table_name'),
    rowId: text('row_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    /** Device time; null for server-side actions. Spec 8.3 asks for both times. */
    deviceAt: timestamp('device_at', { withTimezone: true }),
    serverAt: timestamp('server_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_log_company_server_at_idx').on(t.companyId, t.serverAt)],
);
