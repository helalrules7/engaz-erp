import { ApiError, EXPORT_OP_LIMIT, NoLocalDeviceError, PendingWorkError, SyncFileTooLargeError } from '@engaz/data';
import { formatCount } from '@engaz/i18n';
import { DesktopBridgeMissingError, KeychainError } from '../db/desktop-errors';
import { t } from '../i18n/runtime';
import { lastExportFolder } from '../sync-files/export-folder';
import { SyncFileError } from '../sync-files/errors';
import { SYNC_BLOCK_TEXT, type SyncBlockKind } from './sync-block';
import { LocalWorkKeptError } from './types';

/** 429 and 503 carry Retry-After (M1a Task 15): say when to try again. */
export function retryAfterText(cause: ApiError): string {
  return cause.retryAfterSeconds === undefined ? t('state.retryLater') : t('state.retryAfter', { seconds: cause.retryAfterSeconds });
}

export function errorText(cause: unknown): string {
  if (cause instanceof ApiError && (cause.status === 429 || cause.status === 503)) return t('state.serverBusy', { retry: retryAfterText(cause) });
  if (cause instanceof PendingWorkError) return t('state.pendingWork', { count: cause.pending });
  // Review m9: an export that fails while the blocked screen or a wipe guard runs it shows its catalog text, not its key.
  if (cause instanceof SyncFileError) return t(cause.key);
  // Review I1 and m2: a missing bridge or a failed keychain call shows its catalog text, never raw IPC English.
  if (cause instanceof DesktopBridgeMissingError || cause instanceof KeychainError) return t(cause.key);
  // Fix round 1: more ops wait than one sync file holds; every export path (sync files, blocked screen, wipe guards) says so.
  if (cause instanceof SyncFileTooLargeError) return t('syncFiles.tooManyOps', { max: formatCount(EXPORT_OP_LIMIT) });
  // M1b re-review: an export on an installation that never signed in (the login screen of a fresh install).
  if (cause instanceof NoLocalDeviceError) return t('state.noDeviceYet');
  return cause instanceof Error ? cause.message : String(cause);
}

/** What the login screen says when a login, or an export or a wipe started from it, fails. */
export function loginErrorText(cause: unknown): string {
  if (cause instanceof LocalWorkKeptError) {
    return cause.pending === null ? t('login.lockedKept') : t('login.pendingKept', { count: cause.pending });
  }
  if (cause instanceof ApiError) {
    if (cause.code === 'invalid_credentials') return t('login.invalid');
    if (cause.code === 'too_many_attempts') return t('login.tooMany', { retry: retryAfterText(cause) });
    if (cause.status === 429 || cause.status === 503) return errorText(cause);
    if (cause.code === 'device_revoked') return t('login.revoked');
    if (cause.code === 'user_disabled') return t('login.disabled');
    return t('login.refused', { code: cause.code });
  }
  // fetch throws a TypeError when there is no network. Final review I1: any other Error (an export or a wipe guard run
  // from this screen, pending work) reads like on every other screen: its catalog text, never its key or English.
  if (cause instanceof Error && !(cause instanceof TypeError)) return errorText(cause);
  return t('login.offline');
}

/** What the limits screen says when the server could not answer whether the limits are set. */
export function limitsCheckText(cause: unknown): string {
  return t('state.limitsCheck', { reason: cause instanceof ApiError ? errorText(cause) : t('state.noConnection') });
}

/** What the paused-sync banner says; local work goes on (local-work rule). Made at render, so it follows the language. */
export function syncBlockText(kind: SyncBlockKind): string {
  return t(SYNC_BLOCK_TEXT[kind]);
}

/** The export success note; on the desktop it names the folder the copy was saved in (review m3). */
export function exportedText(webKey: 'action.exported' | 'syncFiles.exported', count: number): string {
  const folder = lastExportFolder();
  if (folder === null) return t(webKey, { count });
  return t(webKey === 'action.exported' ? 'action.exportedTo' : 'syncFiles.exportedTo', { count, folder });
}
