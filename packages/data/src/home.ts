import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { sumMoney, type MoneyString } from '@engaz/domain';

export const PROJECTS_SQL = 'SELECT id, code, name FROM projects ORDER BY code';
export interface ProjectRow {
  id: string;
  code: string;
  name: string;
}

export const PERIODS_SQL = 'SELECT id, year, month, status FROM periods ORDER BY year DESC, month DESC LIMIT 6';
export interface PeriodRow {
  id: string;
  year: number;
  month: number;
  status: string;
}

export interface CountRow {
  count: number;
}

/** Held rows (spec 5.5): the accountant reviews them in M2; each device also keeps its own held vouchers. */
export const HELD_VOUCHERS_SQL = "SELECT COUNT(*) AS count FROM payment_vouchers WHERE status = 'quarantined'";
export const DRAFT_VOUCHERS_SQL = "SELECT COUNT(*) AS count FROM payment_vouchers WHERE status = 'draft'";
/** The auditor and the accountant receive the audit log (A8). */
export const AUDIT_COUNT_SQL = 'SELECT COUNT(*) AS count FROM audit_log';

/** The cash boxes this device received, with the device that may pay from each (spec 5.4). */
export const CASH_BOXES_SQL = 'SELECT id, name, kind, account_code, owner_device_id FROM cash_boxes ORDER BY name';
export interface CashBoxRow {
  id: string;
  name: string;
  kind: string;
  account_code: string;
  owner_device_id: string | null;
}

export const POSTED_PAYMENTS_SQL = "SELECT cash_box_id, amount FROM payment_vouchers WHERE status = 'posted' AND cash_box_id IS NOT NULL";
export interface PaymentRow {
  cash_box_id: string;
  amount: string;
}

/** Parameter: the local device id. */
export const MY_WAREHOUSES_SQL = 'SELECT id, name FROM warehouses WHERE owner_device_id = ? ORDER BY name';
export interface WarehouseRow {
  id: string;
  name: string;
}

export const RECENT_VOUCHERS_SQL =
  "SELECT id, doc_number, status, doc_date, amount, memo FROM payment_vouchers WHERE status != 'discarded' ORDER BY id DESC LIMIT 5";
export interface RecentVoucherRow {
  id: string;
  doc_number: string | null;
  status: string;
  /** Null in a held row, like amount (payment_vouchers_complete_ck). */
  doc_date: string | null;
  /** Review I2: null in a held row (ingest stores what the device sent; payment_vouchers_complete_ck allows it). */
  amount: string | null;
  memo: string | null;
}

/** A device holds exactly its own company row (the company stream). */
export const COMPANY_SQL = 'SELECT id, name, name_en, logo_data_url, approval_limits_set_at FROM companies LIMIT 1';
export interface CompanyRow {
  id: string;
  name: string | null;
  name_en: string | null;
  logo_data_url: string | null;
  approval_limits_set_at: string | null;
}

/** What the shell shows. Nulls until the company row syncs; the shell then shows the ENGAZ mark, never a made-up name. */
export interface CompanyIdentityView {
  name: string | null;
  nameEn: string | null;
  logoDataUrl: string | null;
  /** A10: the owner saved the role approval limits. */
  limitsConfigured: boolean;
}

export function companyIdentityFromRow(row: CompanyRow | null | undefined): CompanyIdentityView {
  return {
    name: row?.name?.trim() || null,
    nameEn: row?.name_en?.trim() || null,
    logoDataUrl: row?.logo_data_url?.trim() || null,
    limitsConfigured: Boolean(row?.approval_limits_set_at),
  };
}

/** Decision D13: the English name only when the company has one. */
export function companyDisplayName(view: CompanyIdentityView, language: 'ar' | 'en'): string | null {
  return language === 'en' ? (view.nameEn ?? view.name) : view.name;
}

export async function readCompanyIdentity(db: AbstractPowerSyncDatabase): Promise<CompanyIdentityView> {
  return companyIdentityFromRow(await db.getOptional<CompanyRow>(COMPANY_SQL));
}

/** Posted payments per cash box (decision D17: "paid from it", not a balance; receipts and opening balances come in M2). */
export function paidByBox(rows: readonly PaymentRow[]): Map<string, MoneyString> {
  const grouped = new Map<string, string[]>();
  for (const row of rows) {
    const amounts = grouped.get(row.cash_box_id) ?? [];
    amounts.push(row.amount);
    grouped.set(row.cash_box_id, amounts);
  }
  return new Map([...grouped].map(([id, amounts]) => [id, sumMoney(amounts)]));
}
