import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ApiError, getLocalPrincipal, type TokenManager } from '@engaz/data';
import { api } from './api';
import { limitsCheckText } from './messages';

/**
 * A10: the owner sets the role limits before any other screen, once per company. error: the server gave no answer;
 * with required false that was an auth refusal, so the limits are still unknown.
 */
export async function needsApprovalLimits(opened: AbstractPowerSyncDatabase, manager: TokenManager): Promise<{ required: boolean; error?: string }> {
  const principal = await getLocalPrincipal(opened);
  if (principal.role !== 'owner') return { required: false };
  const local = await opened.getOptional<{ set_at: string | null }>('SELECT approval_limits_set_at AS set_at FROM companies WHERE id = ?', [principal.companyId]);
  if (local?.set_at) return { required: false };
  try {
    return { required: !(await api.getApprovalLimits(await manager.getAccessToken())).configured };
  } catch (cause) {
    // Only an auth refusal (401/403: expired session, revoked device) leaves for the home screen with the sync banner;
    // the screen comes back after the password login runs start() again (review R-M3). Anything else (offline, 5xx,
    // 503 busy, 429) keeps the owner on the limits screen with the error and a retry.
    return { required: !(cause instanceof ApiError && (cause.status === 401 || cause.status === 403)), error: limitsCheckText(cause) };
  }
}
