import type { MessageKey } from '@engaz/i18n';

/** Review m9: a sync-file failure the screen shows from the catalog, never as raw English text. */
export class SyncFileError extends Error {
  override name = 'SyncFileError';

  constructor(readonly key: MessageKey) {
    super(key);
  }
}

/**
 * M1b T13-m1: maps an unexpected failure to the catalog message the screen shows, and warns the original cause first,
 * so the reason a file could not be written, shared or read is not lost. A SyncFileError passes through as it is.
 */
export function asSyncFileError(cause: unknown, key: MessageKey): SyncFileError {
  if (cause instanceof SyncFileError) return cause;
  console.warn(`ENGAZ: ${key}`, cause);
  return new SyncFileError(key);
}
