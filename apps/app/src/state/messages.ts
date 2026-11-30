import { ApiError, EXPORT_OP_LIMIT, PendingWorkError, SyncFileTooLargeError, type AuthFailure } from '@engaz/data';
import { formatCount } from '@engaz/i18n';
import { t } from '../i18n/runtime';
import { SyncFileError } from '../sync-files/errors';

/** 429 and 503 carry Retry-After (M1a Task 15): say when to try again. */
export function retryAfterText(cause: ApiError): string {
  return cause.retryAfterSeconds === undefined ? t('state.retryLater') : t('state.retryAfter', { seconds: cause.retryAfterSeconds });
}

export function errorText(cause: unknown): string {
  if (cause instanceof ApiError && (cause.status === 429 || cause.status === 503)) return t('state.serverBusy', { retry: retryAfterText(cause) });
  if (cause instanceof PendingWorkError) return t('state.pendingWork', { count: cause.pending });
  // Review m9: an export that fails while the blocked screen or a wipe guard runs it shows its catalog text, not its key.
  if (cause instanceof SyncFileError) return t(cause.key);
  // Fix round 1: more ops wait than one sync file holds; every export path (sync files, blocked screen, wipe guards) says so.
  if (cause instanceof SyncFileTooLargeError) return t('syncFiles.tooManyOps', { max: formatCount(EXPORT_OP_LIMIT) });
  return cause instanceof Error ? cause.message : String(cause);
}

/** What the limits screen says when the server could not answer whether the limits are set. */
export function limitsCheckText(cause: unknown): string {
  return t('state.limitsCheck', { reason: cause instanceof ApiError ? errorText(cause) : t('state.noConnection') });
}

/** What the home screen says while sync waits; local work goes on (local-work rule). */
export function syncBlockText(failure: AuthFailure): string {
  switch (failure.kind) {
    case 'device_revoked':
      return t('state.block.revoked');
    case 'device_unknown':
      return t('state.block.unknown');
    case 'signed_out':
      return failure.reason === 'user_disabled' ? t('state.block.disabled') : t('state.block.expired');
  }
}
