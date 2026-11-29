import { date, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** Tables replicated to devices through PowerSync. Must match migrations/0001_powersync_publication.sql. */
export const SYNCED_TABLES = ['periods', 'payment_vouchers', 'journal_entries', 'journal_lines'] as const;

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    code: text('code').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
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
    docDate: date('doc_date').notNull(),
    amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
    cashAccount: text('cash_account').notNull(),
    expenseAccount: text('expense_account').notNull(),
    projectId: uuid('project_id'),
    memo: text('memo'),
    quarantineReason: text('quarantine_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('payment_vouchers_company_doc_number_uq').on(t.companyId, t.docNumber)],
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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sync_quarantine_dedupe_uq').on(t.deviceId, t.tableName, t.rowId, t.op, t.reason)],
);
