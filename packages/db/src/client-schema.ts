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
    cash_box_id: column.text,
    cash_account: column.text,
    expense_account: column.text,
    project_id: column.text,
    memo: column.text,
    quarantine_reason: column.text,
    held_status: column.text,
    rev: column.integer,
    created_at: column.text,
    received_at: column.text,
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

/** Carries the owner's role approval limits (A10), so the device checks canApproveAmount offline, and the company name and logo (M1b). */
const companies = new Table({
  name: column.text,
  name_en: column.text,
  logo_data_url: column.text,
  approval_limit_accountant: column.text,
  approval_limit_treasurer: column.text,
  approval_limit_storekeeper: column.text,
  approval_limit_engineer: column.text,
  approval_limits_set_at: column.text,
  created_at: column.text,
});

const users = new Table({
  company_id: column.text,
  email: column.text,
  phone: column.text,
  display_name: column.text,
  role: column.text,
  sync_scope: column.text,
  approval_limit: column.text,
  disabled_at: column.text,
  created_at: column.text,
});

const user_projects = new Table(
  { company_id: column.text, user_id: column.text, project_id: column.text },
  { indexes: { by_user: ['user_id'] } },
);

const projects = new Table({ company_id: column.text, code: column.text, name: column.text, created_at: column.text });

const cash_boxes = new Table(
  {
    company_id: column.text,
    name: column.text,
    kind: column.text,
    account_code: column.text,
    project_id: column.text,
    owner_device_id: column.text,
    owner_user_id: column.text,
    created_at: column.text,
  },
  { indexes: { by_owner_device: ['owner_device_id'] } },
);

const warehouses = new Table({
  company_id: column.text,
  name: column.text,
  project_id: column.text,
  owner_device_id: column.text,
  owner_user_id: column.text,
  created_at: column.text,
});

/** before/after are JSON text on the device and jsonb on the server. */
const audit_log = new Table(
  {
    company_id: column.text,
    user_id: column.text,
    device_id: column.text,
    action: column.text,
    table_name: column.text,
    row_id: column.text,
    before: column.text,
    after: column.text,
    device_at: column.text,
    server_at: column.text,
  },
  { indexes: { by_row: ['table_name', 'row_id'] } },
);

/** Never uploaded and never synced down: per-installation state. */
const local_counters = new Table({ key: column.text, value: column.integer }, { localOnly: true, indexes: { by_key: ['key'] } });

const local_device = new Table(
  { device_id: column.text, device_code: column.text, company_id: column.text, user_id: column.text, sync_file_key_hex: column.text },
  { localOnly: true },
);

/** Never uploaded: the signed-in user's last known profile and the refresh token, inside the encrypted database. */
const local_session = new Table(
  {
    user_id: column.text,
    company_id: column.text,
    role: column.text,
    display_name: column.text,
    approval_limit: column.text,
    project_ids: column.text,
    refresh_token: column.text,
    refresh_expires_at: column.text,
    api_url: column.text,
  },
  { localOnly: true },
);

/** Never uploaded: the salted argon2id hash of the PIN (spec 5.12) and its attempt counter, inside the encrypted database. */
const local_auth = new Table(
  { pin_hash: column.text, pin_salt: column.text, kdf: column.text, failed_attempts: column.integer, locked: column.integer },
  { localOnly: true },
);

/**
 * Never uploaded: the sync files this registration exported, in write order (`seq`, a counter of this table, never the
 * clock). The app prunes or deletes by hand only these copies (controller decision, Task 13 review); the wipe that ends
 * the registration (powersync_clear) empties the table, so a copy from before it is never touched.
 */
const local_sync_exports = new Table({ name: column.text, seq: column.integer }, { localOnly: true });

export const LOCAL_ONLY_TABLES = ['local_counters', 'local_device', 'local_session', 'local_auth', 'local_sync_exports'] as const;

export const clientTables = {
  companies,
  users,
  user_projects,
  projects,
  cash_boxes,
  warehouses,
  periods,
  payment_vouchers,
  journal_entries,
  journal_lines,
  audit_log,
  local_counters,
  local_device,
  local_session,
  local_auth,
  local_sync_exports,
};

export const AppSchema = new Schema(clientTables);

export type Database = (typeof AppSchema)['types'];
