import { afterEach, describe, expect, it, vi } from 'vitest';
import { asSyncFileError, SyncFileError } from './errors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a sync-file failure keeps its cause (M1b T13-m1)', () => {
  it('passes a SyncFileError through, and warns the cause of anything else before it maps it to the catalog', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const known = new SyncFileError('syncFiles.shareUnavailable');
    expect(asSyncFileError(known, 'syncFiles.copyFailed')).toBe(known);
    expect(warn).not.toHaveBeenCalled();
    const disk = new Error('ENOSPC: no space left on device');
    const mapped = asSyncFileError(disk, 'syncFiles.copyFailed');
    expect([mapped instanceof SyncFileError, mapped.key]).toEqual([true, 'syncFiles.copyFailed']);
    expect(warn).toHaveBeenCalledWith('ENGAZ: syncFiles.copyFailed', disk);
  });
});
