import { NoLocalDeviceError, SyncFileTooLargeError } from '@engaz/data';
import { describe, expect, it } from 'vitest';
import { t } from '../i18n/runtime';
import { SyncFileError } from '../sync-files/errors';
import { DesktopBridgeMissingError, KeychainError } from '../db/desktop-errors';
import { setExportFolder } from '../sync-files/export-folder';
import { errorText, exportedText, loginErrorText } from './messages';

describe('error text', () => {
  it('shows a sync-file failure from the catalog, never its key, on every screen that exports (review m9)', () => {
    expect(errorText(new SyncFileError('syncFiles.shareUnavailable'))).toBe(t('syncFiles.shareUnavailable'));
  });

  it('says how many ops one sync file holds when more wait, on every screen that exports (fix round 1)', () => {
    expect(errorText(new SyncFileTooLargeError('More than 10000 pending ops'))).toBe(t('syncFiles.tooManyOps', { max: '10,000' }));
  });
});

describe('login error text (final review I1)', () => {
  it('shows an export that fails on the login screen from the catalog, never as its key or in English', () => {
    expect(loginErrorText(new SyncFileError('syncFiles.shareUnavailable'))).toBe(t('syncFiles.shareUnavailable'));
    expect(loginErrorText(new SyncFileTooLargeError('More than 10000 pending ops'))).toBe(t('syncFiles.tooManyOps', { max: '10,000' }));
  });

  it('still says there is no connection when fetch fails', () => {
    expect(loginErrorText(new TypeError('Failed to fetch'))).toBe(t('login.offline'));
  });
});

describe('an installation that never signed in (M1b final re-review, T13-m5)', () => {
  it('says there is nothing to export, from the catalog, on every screen', () => {
    expect(errorText(new NoLocalDeviceError())).toBe(t('state.noDeviceYet'));
    expect(loginErrorText(new NoLocalDeviceError())).toBe(t('state.noDeviceYet'));
  });
});

describe('desktop errors and the export folder (Task 13 review m2, m3)', () => {
  it('shows keychain and bridge failures from the catalog', () => {
    expect(errorText(new KeychainError(new Error("Error invoking remote method 'x'")))).toBe(t('state.keychainFailed'));
    expect(errorText(new DesktopBridgeMissingError())).toBe(t('state.desktopBridgeMissing'));
  });

  it('names the folder only when the desktop saved the copy', () => {
    setExportFolder(null);
    expect(exportedText('action.exported', 3)).toBe(t('action.exported', { count: 3 }));
    setExportFolder('/home/a/Documents/ENGAZ/backups/engaz-sync-x.ezsync');
    expect(exportedText('action.exported', 3)).toBe(t('action.exportedTo', { count: 3, folder: '/home/a/Documents/ENGAZ/backups' }));
    setExportFolder('C:\\Users\\a\\Documents\\ENGAZ\\backups\\f.ezsync');
    expect(exportedText('syncFiles.exported', 1)).toContain('C:\\Users\\a\\Documents\\ENGAZ\\backups');
    setExportFolder(null);
  });
});
