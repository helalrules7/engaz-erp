import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
const mocks = vi.hoisted(() => ({
  keepSyncFileCopy: vi.fn(),
  shareBackup: vi.fn(),
  pruneBackups: vi.fn(),
  recordSyncExport: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('./backups', () => ({ BACKUPS_SUPPORTED: true, shareBackup: mocks.shareBackup, pruneBackups: mocks.pruneBackups }));
vi.mock('./copy', () => ({ keepSyncFileCopy: mocks.keepSyncFileCopy }));
vi.mock('@engaz/data', () => ({
  buildSyncFile: vi.fn(async () => 'file-text'),
  requireLocalDevice: vi.fn(async () => ({ deviceCode: 'M03' })),
  recordSyncExport: mocks.recordSyncExport,
}));

import { saveSyncFile } from './export';

const db = { getUploadQueueStats: async () => ({ count: 4 }) } as unknown as AbstractPowerSyncDatabase;

describe('saveSyncFile order (fix round 2)', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    calls.length = 0;
    mocks.keepSyncFileCopy.mockImplementation(async () => void calls.push('copy'));
    mocks.recordSyncExport.mockImplementation(async () => void calls.push('record'));
    mocks.shareBackup.mockImplementation(async () => void calls.push('share'));
    mocks.pruneBackups.mockImplementation(async () => (calls.push('prune'), 1));
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const mock of Object.values(mocks)) mock.mockReset();
  });

  it('keeps the copy, records it, shares it, then prunes, and returns the pending count', async () => {
    expect(await saveSyncFile(db)).toBe(4);
    expect(calls).toEqual(['copy', 'record', 'share', 'prune']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('prunes nothing when the copy could not be recorded, and still shares it', async () => {
    mocks.recordSyncExport.mockRejectedValue(new Error('disk'));
    expect(await saveSyncFile(db)).toBe(4);
    expect(calls).toEqual(['copy', 'share']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('still returns the count when the prune fails', async () => {
    mocks.pruneBackups.mockRejectedValue(new Error('locked'));
    expect(await saveSyncFile(db)).toBe(4);
    expect(calls).toEqual(['copy', 'record', 'share']);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
