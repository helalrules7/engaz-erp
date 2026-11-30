import { describe, expect, it } from 'vitest';
import { syncFileName } from './names';

describe('sync file names', () => {
  it('sort by time and name the device, with no colon or dot in the time', () => {
    expect(syncFileName('M03', new Date('2026-11-30T10:05:06.789Z'))).toBe('engaz-sync-M03-2026-11-30T10-05-06-789Z.ezsync');
  });
});
