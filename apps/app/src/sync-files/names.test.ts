import { describe, expect, it } from 'vitest';
import { BACKUPS_KEPT, compareNewestFirst, deleteRefusal, hasNewerCopy, parseSyncFileName, planPrune, syncFileName } from './names';

const day = (n: number) => new Date(Date.UTC(2026, 10, n));
const AT = '2026-11-30T10-05-06-789Z';

/** Names that look like sync files but are not names this app writes: never parsed, pruned, deleted or counted as newer. */
const NEAR_MISSES = [
  `engaz-sync-device-${AT}.ezsync`, // the old fallback code
  `engaz-sync-M3-${AT}.ezsync`, // a device code has two digits at least
  'engaz-sync-M03-2026-11-30T10:05:06.789Z.ezsync', // the raw ISO time
  'engaz-sync-M03-2026-02-30T10-05-06-789Z.ezsync', // no such day
  `backups/engaz-sync-M03-${AT}.ezsync`, // a path, not a file name
  `..\\engaz-sync-M03-${AT}.ezsync`,
];

describe('sync file names', () => {
  it('sort by time and name the device, with no colon or dot in the time', () => {
    expect(syncFileName('M03', new Date('2026-11-30T10:05:06.789Z'))).toBe(`engaz-sync-M03-${AT}.ezsync`);
  });

  it('read back the device and the time, and ignore other files and near misses', () => {
    expect(parseSyncFileName(`engaz-sync-M03-${AT}.ezsync`)).toEqual({ deviceCode: 'M03', at: AT });
    expect(parseSyncFileName('engaz-mx2lo6gc.db')).toBeNull();
    expect(parseSyncFileName('photo.ezsync')).toBeNull();
    for (const name of NEAR_MISSES) expect(parseSyncFileName(name), name).toBeNull();
  });

  it('list newest first by the time in the name, whatever the device code (display only: clocks can be wrong)', () => {
    const names = [syncFileName('M03', day(2)), syncFileName('M07', day(3)), syncFileName('M03', day(1))];
    expect([...names].sort(compareNewestFirst)).toEqual([names[1], names[0], names[2]]);
  });
});

describe('pruning and deleting kept copies: only copies this registration wrote (controller decision, Task 13 review)', () => {
  it(`keeps the newest ${BACKUPS_KEPT} copies this registration wrote and prunes the oldest first, never another file`, () => {
    const written = Array.from({ length: 8 }, (_, index) => syncFileName('M03', day(index + 1)));
    const present = [written[3]!, 'notes.txt', written[0]!, written[7]!, written[1]!, written[5]!, written[2]!, written[6]!, written[4]!];
    expect(planPrune(written, present)).toEqual([written[0], written[1], written[2]]);
    expect(planPrune(written.slice(0, 5), present)).toEqual([]);
    expect(planPrune(written, present, 1)).toEqual(written.slice(0, 7));
  });

  it('goes by write order, not by the clock: a fresh copy dated before five later-dated copies is kept', () => {
    // The clock ran ahead for five exports and was then set back, so the fresh copy holds the earliest time.
    const ahead = Array.from({ length: 5 }, (_, index) => syncFileName('M03', day(index + 20)));
    const fresh = syncFileName('M03', day(1));
    const written = [...ahead, fresh];
    expect(planPrune(written, written)).toEqual([ahead[0]]);
    expect(hasNewerCopy(written, written, ahead[4]!)).toBe(true);
    expect(hasNewerCopy(written, written, fresh)).toBe(false);
    // A name written twice (the file was written again) counts where it was written last.
    expect(planPrune([fresh, ahead[0]!, fresh], [fresh, ahead[0]!], 1)).toEqual([ahead[0]]);
  });

  it('never prunes or offers to delete a copy this registration did not write, even one with the current device code', () => {
    // Device codes repeat (a server restore, another server or company) and a wipe ends the record: these may be the
    // only copies that hold their work, whatever the time in their names.
    const notWritten = [syncFileName('M03', day(1)), syncFileName('M03', day(2)), syncFileName('M03', day(28))];
    const written = Array.from({ length: 7 }, (_, index) => syncFileName('M03', day(index + 3)));
    const present = [...notWritten, ...written];
    expect(planPrune(written, present)).toEqual([written[0], written[1]]);
    expect(planPrune(written, present, 1)).toEqual(written.slice(0, 6));
    for (const name of notWritten) expect(hasNewerCopy(written, present, name), name).toBe(false);
  });

  it('offers a delete by hand only for a written copy with a later written copy of the same device code still kept', () => {
    const older = syncFileName('M03', day(1));
    const newer = syncFileName('M03', day(3));
    const otherCode = syncFileName('M07', day(5));
    const written = [older, newer, otherCode];
    const present = [otherCode, newer, older, 'notes.txt'];
    expect(hasNewerCopy(written, present, older)).toBe(true);
    expect(hasNewerCopy(written, present, newer)).toBe(false);
    expect(hasNewerCopy(written, present, otherCode)).toBe(false);
    expect(hasNewerCopy(written, present, 'notes.txt')).toBe(false);
    // The later copy left the directory: nothing on the device covers the older one any more.
    expect(hasNewerCopy(written, [older, otherCode], older)).toBe(false);
  });

  it('never prunes, deletes or counts as newer a near miss, even one in the record', () => {
    const real = Array.from({ length: 6 }, (_, index) => syncFileName('M03', day(index + 1)));
    const written = [...NEAR_MISSES, ...real];
    const present = [...NEAR_MISSES, ...real];
    expect(planPrune(written, present)).toEqual([real[0]]);
    expect(planPrune(written, present, 1)).toEqual(real.slice(0, 5));
    for (const name of NEAR_MISSES) expect(hasNewerCopy(written, present, name), name).toBe(false);
    const last = real[5]!;
    expect(hasNewerCopy([last, ...NEAR_MISSES], [last, ...NEAR_MISSES], last)).toBe(false);
  });
});

describe('deleteRefusal (the checks deleteBackup runs, in order)', () => {
  const older = syncFileName('M03', day(1));
  const newer = syncFileName('M03', day(3));
  const foreign = syncFileName('M03', day(9));

  it('refuses a name that is not in the directory', () => {
    expect(deleteRefusal([older, newer], [newer], older)).toBe('syncFiles.notBackup');
    expect(deleteRefusal([older, newer], [older, newer], 'notes.txt')).toBe('syncFiles.notBackup');
  });

  it('refuses a copy this registration did not write', () => {
    expect(deleteRefusal([older, newer], [older, newer, foreign], foreign)).toBe('syncFiles.notOwnCopy');
  });

  it('refuses a written copy with no later written copy of the same code on the device', () => {
    expect(deleteRefusal([older, newer], [older, newer], newer)).toBe('syncFiles.lastOfDevice');
    expect(deleteRefusal([older, newer], [older], older)).toBe('syncFiles.lastOfDevice');
  });

  it('allows a written copy with a later written copy still on the device', () => {
    expect(deleteRefusal([older, newer], [older, newer], older)).toBeNull();
  });
});
