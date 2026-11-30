import { describe, expect, it } from 'vitest';
import { BACKUPS_KEPT, hasNewerCopy, parseSyncFileName, planPrune, syncFileName } from './names';

const day = (n: number) => new Date(Date.UTC(2026, 10, n));

describe('sync file names', () => {
  it('sort by time and name the device, with no colon or dot in the time', () => {
    expect(syncFileName('M03', new Date('2026-11-30T10:05:06.789Z'))).toBe('engaz-sync-M03-2026-11-30T10-05-06-789Z.ezsync');
  });

  it('read back the device and the time, and ignore other files', () => {
    expect(parseSyncFileName('engaz-sync-M03-2026-11-30T10-05-06-789Z.ezsync')).toEqual({ deviceCode: 'M03', at: '2026-11-30T10-05-06-789Z' });
    expect(parseSyncFileName('engaz-mx2lo6gc.db')).toBeNull();
    expect(parseSyncFileName('photo.ezsync')).toBeNull();
  });

  it(`keeps the newest ${BACKUPS_KEPT} copies of one device and prunes the oldest first, never another file`, () => {
    const names = Array.from({ length: 8 }, (_, index) => syncFileName('M03', day(index + 1)));
    const shuffled = [names[3]!, 'notes.txt', names[0]!, names[7]!, names[1]!, names[5]!, names[2]!, names[6]!, names[4]!];
    expect(planPrune(shuffled, 'M03')).toEqual([names[0], names[1], names[2]]);
    expect(planPrune(names.slice(0, 5), 'M03')).toEqual([]);
    expect(planPrune(names, 'M03', 1)).toEqual(names.slice(0, 7));
  });

  it('keeps the newest copy of every device code and prunes only the current code (review I1)', () => {
    // M03 exported, then the device was wiped: the next login registered M07. That M03 copy may be the only one left.
    const beforeWipe = syncFileName('M03', day(1));
    const later = Array.from({ length: 7 }, (_, index) => syncFileName('M07', day(index + 2)));
    const names = [...later, beforeWipe];
    expect(planPrune(names, 'M07')).toEqual([later[0], later[1]]);
    expect(planPrune(names, 'M03')).toEqual([]);
    const twoOld = [syncFileName('M03', day(1)), syncFileName('M03', day(2)), ...later];
    expect(planPrune(twoOld, 'M07', 1)).toEqual(later.slice(0, 6));
    expect(planPrune(twoOld, 'M07', 1)).not.toContain(syncFileName('M03', day(1)));
  });

  it('offers a delete by hand only when a newer copy of the same device code exists (review I1)', () => {
    const oldM03 = syncFileName('M03', day(1));
    const newM03 = syncFileName('M03', day(3));
    const m07 = syncFileName('M07', day(5));
    const names = [m07, newM03, oldM03];
    expect(hasNewerCopy(names, oldM03)).toBe(true);
    expect(hasNewerCopy(names, newM03)).toBe(false);
    expect(hasNewerCopy(names, m07)).toBe(false);
    expect(hasNewerCopy(names, 'notes.txt')).toBe(false);
  });
});
