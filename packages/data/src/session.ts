import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import { effectiveApprovalLimit, hasProjectScope, isRole, newId, type Principal, type Role, type RoleApprovalLimits } from '@engaz/domain';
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
      apiUrl: normalizeApiUrl(apiUrl),
    });
  });
  return device;
}

/** Keeps the rotated refresh token, the latest role, limit and projects the server sent (A15), and the current sync-file key (D1). */
export async function applyRefresh(db: AbstractPowerSyncDatabase, response: RefreshResponse): Promise<void> {
  await db.writeTransaction(async (tx) => {
    await tx.execute(
      'UPDATE local_session SET refresh_token = ?, refresh_expires_at = ?, role = ?, display_name = ?, approval_limit = ?, project_ids = ?',
      [response.refreshToken, response.refreshExpiresAt, response.user.role, response.user.displayName, response.user.approvalLimit, JSON.stringify(response.user.projectIds)],
    );
    // D1 (review I2): after a master key rotation the next export seals with the current master's key.
    if (response.syncFileKeyHex !== undefined) await tx.execute('UPDATE local_device SET sync_file_key_hex = ?', [response.syncFileKeyHex]);
  });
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
 * Who is acting on this device, offline: the last profile the server sent, narrowed by what has synced since, so a
 * change by the owner reaches the device without a new login and stale session claims never widen permissions (A10).
 * - Once this user's row has synced, its role wins, and the limit is computed for that role.
 * - The limit comes from the user row and the company row once both are here. A changed role with no company row yet
 *   gets only the user's own override (or 0.00), never the old role's limit.
 * - An engineer keeps only the session projects that the synced user_projects links still grant. The `self` stream
 *   brings the user row and its links in the same checkpoint, so a synced user row with no links means no projects.
 * Ingest re-checks everything on upload.
 */
export async function getLocalPrincipal(db: AbstractPowerSyncDatabase): Promise<Principal> {
  const [device, session] = await Promise.all([requireLocalDevice(db), getSession(db)]);
  if (!session) throw new NotSignedInError('This installation has no signed-in user');
  const [user, company, links] = await Promise.all([
    db.getOptional<{ role: string; approval_limit: string | null }>('SELECT role, approval_limit FROM users WHERE id = ?', [session.userId]),
    db.getOptional<CompanyLimitsRow>(
      'SELECT approval_limit_accountant, approval_limit_treasurer, approval_limit_storekeeper, approval_limit_engineer, approval_limits_set_at FROM companies WHERE id = ?',
      [session.companyId],
    ),
    db.getAll<{ project_id: string }>('SELECT project_id FROM user_projects WHERE user_id = ?', [session.userId]),
  ]);
  const role = user && isRole(user.role) ? user.role : session.role;
  const approvalLimit =
    user && (company || role !== session.role)
      ? effectiveApprovalLimit(role, user.approval_limit, company ? roleLimitsFromRow(company) : null)
      : session.approvalLimit;
  const granted = new Set(links.map((link) => link.project_id));
  const projectIds = user && hasProjectScope(role) ? session.projectIds.filter((id) => granted.has(id)) : session.projectIds;
  return {
    userId: session.userId,
    companyId: session.companyId,
    deviceId: device.deviceId,
    role,
    projectIds,
    approvalLimit,
  };
}
