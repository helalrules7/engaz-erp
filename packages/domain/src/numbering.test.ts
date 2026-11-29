import { describe, expect, it } from 'vitest';
import { counterKey, deviceCodeFor, formatDocNumber, isDeviceCode } from './numbering';

describe('device codes', () => {
  it('builds the kind letter plus at least two digits', () => {
    expect(deviceCodeFor('mobile', 7)).toBe('M07');
    expect(deviceCodeFor('desktop', 1)).toBe('D01');
    expect(deviceCodeFor('web', 123)).toBe('W123');
  });

  it('rejects indexes below one', () => {
    expect(() => deviceCodeFor('web', 0)).toThrow();
  });

  it('validates codes', () => {
    expect(isDeviceCode('M03')).toBe(true);
    expect(isDeviceCode('X03')).toBe(false);
    expect(isDeviceCode('M3')).toBe(false);
  });
});

describe('document numbers', () => {
  it('formats TYPE-DEVICE-YEAR-SEQ6', () => {
    expect(formatDocNumber('PV', 'M03', 2026, 412)).toBe('PV-M03-2026-000412');
  });

  it('rejects bad device codes, years and sequences', () => {
    expect(() => formatDocNumber('PV', 'Z9', 2026, 1)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 1999, 1)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 2026, 0)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 2026, 1_000_000)).toThrow();
  });

  it('keys counters by device code, document type and year', () => {
    expect(counterKey('M03', 'PV', 2026)).toBe('M03:PV:2026');
    expect(counterKey('M04', 'PV', 2026)).not.toBe(counterKey('M03', 'PV', 2026));
  });

  it('rejects counter keys with a bad device code or year', () => {
    expect(() => counterKey('Z9', 'PV', 2026)).toThrow();
    expect(() => counterKey('M03', 'PV', 1999)).toThrow();
  });
});
