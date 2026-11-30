import { SyncFileTooLargeError } from '@engaz/data';
import { describe, expect, it } from 'vitest';
import { t } from '../i18n/runtime';
import { SyncFileError } from '../sync-files/errors';
import { errorText } from './messages';

describe('error text', () => {
  it('shows a sync-file failure from the catalog, never its key, on every screen that exports (review m9)', () => {
    expect(errorText(new SyncFileError('syncFiles.shareUnavailable'))).toBe(t('syncFiles.shareUnavailable'));
  });

  it('says how many ops one sync file holds when more wait, on every screen that exports (fix round 1)', () => {
    expect(errorText(new SyncFileTooLargeError('More than 10000 pending ops'))).toBe(t('syncFiles.tooManyOps', { max: '10,000' }));
  });
});
