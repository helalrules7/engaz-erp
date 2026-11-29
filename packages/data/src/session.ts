import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import { effectiveApprovalLimit, isRole, newId, type Principal, type Role, type RoleApprovalLimits } from '@engaz/domain';
import type { LoginResponse, RefreshResponse } from './api-client';
import { requireLocalDevice, writeLocalDevice, type LocalDevice } from './device';

export interface LocalSession {
  userId: string;
  companyId: string;
  role: Role;
  displayName: string;
  approvalLimit: string | null;
  projectIds: string[];
  refreshToken: string;
  refreshExpiresAt: string;
  /** The API this session belongs to. A different API_URL at startup (after normalizeApiUrl) is a server change. */
  apiUrl: string;
}

/**
 * Review I7: the same server despite a trailing slash, letter case in the scheme or host, or a default port.
 * A regex, not URL: React Native's URL does not implement host and pathname on every engine.
 */
export function normalizeApiUrl(value: string): string {
  const match = /^(https?):\/\/([^/?#]+)([^?#]*)/i.exec(value.trim());
  if (!match) return value.trim().replace(/\/+$/, '');
  const scheme = (match[1] ?? '').toLowerCase();
  const host = (match[2] ?? '').toLowerCase().replace(scheme === 'https' ? /:443$/ : /:80$/, '');
  return `${scheme}://${host}${(match[3] ?? '').replace(/\/+$/, '')}`;
}

export class NotSignedInError extends Error {
  override name = 'NotSignedInError';
}

interface LocalSessionRow {
  user_id: string;
  company_id: string;
  role: string;
  display_name: string;
  approval_limit: string | null;
  project_ids: string;
  refresh_token: string;
  refresh_expires_at: string;
  api_url: string;
}

export async function writeSession(tx: Transaction, session: LocalSession): Promise<void> {
  await tx.execute('DELETE FROM local_session');
  await tx.execute(
    `INSERT INTO local_session (id, user_id, company_id, role, display_name, approval_limit, project_ids, refresh_token, refresh_expires_at, api_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      session.userId,
      session.companyId,
      session.role,
      session.displayName,
      session.approvalLimit,
      JSON.stringify(session.projectIds),
      session.refreshToken,
      session.refreshExpiresAt,
      session.apiUrl,
    ],
  );
}

export async function saveSession(db: AbstractPowerSyncDatabase, session: LocalSession): Promise<void> {
  await db.writeTransaction((tx) => writeSession(tx, session));
}

export async function getSession(db: AbstractPowerSyncDatabase): Promise<LocalSession | null> {
  const row = await db.getOptional<LocalSessionRow>(
    'SELECT user_id, company_id, role, display_name, approval_limit, project_ids, refresh_token, refresh_expires_at, api_url FROM local_session LIMIT 1',
  );
  if (!row || !isRole(row.role)) return null;
  return {
    userId: row.user_id,
    companyId: row.company_id,
    role: row.role,
    displayName: row.display_name,
    approvalLimit: row.approval_limit,
    projectIds: JSON.parse(row.project_ids) as string[],
    refreshToken: row.refresh_token,
    refreshExpiresAt: row.refresh_expires_at,
    apiUrl: row.api_url,
  };
}

/** The first, online login on this installation (spec 5.12): device and session are stored together. */
export async function completeLogin(db: AbstractPowerSyncDatabase, apiUrl: string, response: LoginResponse): Promise<LocalDevice> {
  const device: LocalDevice = {
    deviceId: response.device.id,
    deviceCode: response.device.code,
    companyId: response.user.companyId,
    userId: response.user.id,
    syncFileKeyHex: response.syncFileKeyHex,
  };
  await db.writeTransaction(async (tx) => {
    await writeLocalDevice(tx, device);
    await writeSession(tx, {
      userId: response.user.id,
      companyId: response.user.companyId,
      role: response.user.role,
      displayName: response.user.displayName,
      approvalLimit: response.user.approvalLimit,
      projectIds: response.user.projectIds,
      refreshToken: response.refreshToken,
      refreshExpiresAt: response.refreshExpiresAt,
      apiUrl,
    });
  });
  return device;
}

/** Keeps the rotated refresh token and the latest role, limit and projects the server sent (A15). */
export async function applyRefresh(db: AbstractPowerSyncDatabase, response: RefreshResponse): Promise<void> {
  await db.execute(
    'UPDATE local_session SET refresh_token = ?, refresh_expires_at = ?, role = ?, display_name = ?, approval_limit = ?, project_ids = ?',
    [response.refreshToken, response.refreshExpiresAt, response.user.role, response.user.displayName, response.user.approvalLimit, JSON.stringify(response.user.projectIds)],
  );
}

interface CompanyLimitsRow {
  approval_limit_accountant: string | null;
  approval_limit_treasurer: string | null;
  approval_limit_storekeeper: string | null;
  approval_limit_engineer: string | null;
  approval_limits_set_at: string | null;
}

function roleLimitsFromRow(row: CompanyLimitsRow): RoleApprovalLimits | null {
  const { approval_limit_accountant: accountant, approval_limit_treasurer: treasurer, approval_limit_storekeeper: storekeeper, approval_limit_engineer: engineer } = row;
  if (row.approval_limits_set_at === null || accountant === null || treasurer === null || storekeeper === null || engineer === null) return null;
  return { accountant, treasurer, storekeeper, engineer };
}

/**
 * Who is acting on this device, offline: the last profile the server sent. Once this user's row and the company row
 * have synced, the approval limit comes from them, so a change by the owner reaches the device without a new login
 * (A10). Ingest re-checks everything on upload.
 */
export async function getLocalPrincipal(db: AbstractPowerSyncDatabase): Promise<Principal> {
  const [device, session] = await Promise.all([requireLocalDevice(db), getSession(db)]);
  if (!session) throw new NotSignedInError('This installation has no signed-in user');
  const [user, company] = await Promise.all([
    db.getOptional<{ approval_limit: string | null }>('SELECT approval_limit FROM users WHERE id = ?', [session.userId]),
    db.getOptional<CompanyLimitsRow>(
      'SELECT approval_limit_accountant, approval_limit_treasurer, approval_limit_storekeeper, approval_limit_engineer, approval_limits_set_at FROM companies WHERE id = ?',
      [session.companyId],
    ),
  ]);
  const approvalLimit = user && company ? effectiveApprovalLimit(session.role, user.approval_limit, roleLimitsFromRow(company)) : session.approvalLimit;
  return {
    userId: session.userId,
    companyId: session.companyId,
    deviceId: device.deviceId,
    role: session.role,
    projectIds: session.projectIds,
    approvalLimit,
  };
}
