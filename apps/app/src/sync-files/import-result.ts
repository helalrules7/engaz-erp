import type { ApiError } from '@engaz/data';
import { can, type Role } from '@engaz/domain';
import type { MessageKey, MessageParams } from '@engaz/i18n';

/**
 * Under the server's 25 MB body limit (apps/api app.ts bodyLimit), with room for the JSON around the file. A larger
 * file cannot be a sync file the server takes, so it is refused before it is read into memory.
 */
export const SYNC_FILE_MAX_BYTES = 24 * 1024 * 1024;

/**
 * Carry-forward T13: a held file imported again answers every op as applied with nothing new applied, so "applied" is
 * shown as "recorded, or recorded before", never as live. Held is what this import held now.
 */
export function importResultMessage(result: { applied: number; quarantined: number }): { key: MessageKey; params: MessageParams } {
  const total = result.applied + result.quarantined;
  if (total === 0) return { key: 'syncFiles.importEmpty', params: {} };
  return { key: 'syncFiles.importResult', params: { total, held: result.quarantined, recorded: result.applied } };
}

/** Final review T6: v1 files and tampered files share invalid_sync_file; one message names both causes. 413: the body limit. */
export function importErrorKey(error: ApiError): MessageKey | null {
  if (error.status === 413) return 'syncFiles.tooLarge';
  switch (error.code) {
    case 'invalid_sync_file':
      return 'syncFiles.invalidFile';
    case 'company_mismatch':
      return 'syncFiles.otherCompany';
    case 'forbidden':
      return 'syncFiles.noPermission';
    case 'source_device_revoked':
      return 'syncFiles.sourceRevoked';
    case 'source_device_not_found':
    case 'source_user_missing':
      return 'syncFiles.sourceUnknown';
    default:
      return null;
  }
}

/** A13 + decision D15 (changed by Ahmed): the owner, the accountant and the treasurer import, on every platform. The server checks sync.import too. */
export function importAllowed(role: Role | null): boolean {
  return role !== null && can(role, 'sync.import');
}

/** A size the platform did not report goes on: the server's body limit still applies. */
export function syncFileSizeError(size: number | null | undefined): MessageKey | null {
  return typeof size === 'number' && size > SYNC_FILE_MAX_BYTES ? 'syncFiles.tooLarge' : null;
}
