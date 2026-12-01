import { describe, expect, it } from 'vitest';
import { databaseFileUris, keyFormatOf, sqlcipherKey } from './key-format';

const HEX = 'ab'.repeat(32);

describe('SQLCipher key format (decision C3)', () => {
  it("gives SQLCipher a raw 256-bit key for a database made from M1c on, and the hex text as before for an older one", () => {
    expect(sqlcipherKey(HEX, 'raw')).toBe(`x'${HEX}'`);
    expect(sqlcipherKey(HEX, 'raw')).toHaveLength(67);
    expect(sqlcipherKey(HEX, 'passphrase')).toBe(HEX);
  });

  it('refuses anything but 64 lowercase hex characters', () => {
    expect(() => sqlcipherKey('AB'.repeat(32), 'raw')).toThrow();
    expect(() => sqlcipherKey('ab', 'passphrase')).toThrow();
  });

  it('reads a missing marker as the old passphrase format', () => {
    expect(keyFormatOf('raw')).toBe('raw');
    expect(keyFormatOf(null)).toBe('passphrase');
    expect(keyFormatOf('anything else')).toBe('passphrase');
  });

  it('lists a database file and its journals, and nothing for a name that is not a database of this app (R-M10)', () => {
    expect(databaseFileUris('/data/user/0/com.engaz.erp.dev/databases/', 'engaz-mx2k2s57.db')).toEqual([
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-wal',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-shm',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-journal',
    ]);
    expect(databaseFileUris('file:///var/mobile/Library', 'engaz.db')[0]).toBe('file:///var/mobile/Library/engaz.db');
    expect(databaseFileUris('/data/x', '../shared_prefs/x.xml')).toEqual([]);
  });
});
