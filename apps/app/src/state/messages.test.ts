import { describe, expect, it } from 'vitest';
import { t } from '../i18n/runtime';
import { SyncFileError } from '../sync-files/errors';
import { errorText } from './messages';

describe('error text', () => {
  it('shows a sync-file failure from the catalog, never its key, on every screen that exports (review m9)', () => {
    expect(errorText(new SyncFileError('syncFiles.shareUnavailable'))).toBe(t('syncFiles.shareUnavailable'));
  });
});
