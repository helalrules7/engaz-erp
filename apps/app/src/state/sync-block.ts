import type { AuthFailure } from '@engaz/data';
import type { MessageKey } from '@engaz/i18n';

/** Why sync waits while local work goes on behind the PIN (M1a local-work rule). */
export type SyncBlockKind = 'expired' | 'unknown' | 'revoked' | 'disabled';

export function syncBlockKindOf(failure: AuthFailure): SyncBlockKind {
  switch (failure.kind) {
    case 'device_revoked':
      return 'revoked';
    case 'device_unknown':
      return 'unknown';
    case 'signed_out':
      return failure.reason === 'user_disabled' ? 'disabled' : 'expired';
  }
}

/**
 * M1b final re-review + D3: the password login is a way on for an expired session (it resumes as the same device), for
 * an unknown device (the login screen's guarded wipe registers a new one), and for a disabled user: while the account
 * stays disabled it brings the same refusal back, and once the owner enables it again it resumes as the same device,
 * with no wipe. Only a device revoked without wipe never gets past it (the re-review's dead end): that one sees the
 * export and how to erase the device instead.
 */
export function canPasswordLogin(kind: SyncBlockKind | null): boolean {
  return kind !== null && kind !== 'revoked';
}

export const SYNC_BLOCK_TEXT: Readonly<Record<SyncBlockKind, MessageKey>> = {
  expired: 'state.block.expired',
  unknown: 'state.block.unknown',
  revoked: 'state.blocked.revoked',
  disabled: 'state.blocked.disabled',
};
