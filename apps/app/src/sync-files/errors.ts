import type { MessageKey } from '@engaz/i18n';

/** Review m9: a sync-file failure the screen shows from the catalog, never as raw English text. */
export class SyncFileError extends Error {
  override name = 'SyncFileError';

  constructor(readonly key: MessageKey) {
    super(key);
  }
}
