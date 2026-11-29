import { column, Schema, Table } from '@powersync/common';

const payment_vouchers = new Table(
  {
    company_id: column.text,
    device_id: column.text,
    doc_number: column.text,
    seq: column.integer,
    status: column.text,
    doc_date: column.text,
    amount: column.text,
    cash_account: column.text,
    expense_account: column.text,
    project_id: column.text,
    memo: column.text,
    quarantine_reason: column.text,
    created_at: column.text,
  },
  { indexes: { by_status: ['status'] } },
);

const journal_entries = new Table(
  { company_id: column.text, document_id: column.text, posting_version: column.integer, entry_date: column.text, created_at: column.text },
  { indexes: { by_document: ['document_id'] } },
);

const journal_lines = new Table(
  {
    company_id: column.text,
    entry_id: column.text,
    line_no: column.integer,
    account: column.text,
    project_id: column.text,
    debit: column.text,
    credit: column.text,
  },
  { indexes: { by_entry: ['entry_id'] } },
);

const periods = new Table({ company_id: column.text, year: column.integer, month: column.integer, status: column.text });

/** Never uploaded and never synced down: per-installation state. */
const local_counters = new Table({ key: column.text, value: column.integer }, { localOnly: true, indexes: { by_key: ['key'] } });

const local_device = new Table(
  { device_id: column.text, device_code: column.text, company_id: column.text, user_id: column.text, sync_file_key_hex: column.text },
  { localOnly: true },
);

export const LOCAL_ONLY_TABLES = ['local_counters', 'local_device'] as const;

export const clientTables = { payment_vouchers, journal_entries, journal_lines, periods, local_counters, local_device };

export const AppSchema = new Schema(clientTables);

export type Database = (typeof AppSchema)['types'];
