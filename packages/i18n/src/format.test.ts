import { MAX_MONEY } from '@engaz/domain';
import { describe, expect, it } from 'vitest';
import { daysAgo, formatAmount, formatCount, formatDate, formatLongDate, formatShortDate, formatTime, type AmountFormat } from './format';

describe('formatAmount (spec 9.2: 1,234.50 in both languages)', () => {
  it.each<[string, AmountFormat, string]>([
    ['48600', {}, '48,600.00'],
    ['-48600', {}, '−48,600.00'],
    ['1250000', { sign: 'always' }, '+1,250,000.00'],
    ['1284500.00', { fraction: 'drop-zero' }, '1,284,500'],
    ['12.5', { fraction: 'drop-zero' }, '12.50'],
    ['0', { sign: 'always' }, '0.00'],
    ['-0.001', {}, '0.00'],
    ['999.995', {}, '1,000.00'],
    [MAX_MONEY, {}, '9,999,999,999,999,999.99'],
  ])('%s %o -> %s', (value, format, expected) => {
    expect(formatAmount(value, format)).toBe(expected);
  });

  it('refuses text that is not a number', () => {
    expect(() => formatAmount('abc')).toThrow();
  });
});

describe('dates and counts', () => {
  it('writes dd/mm/yyyy and dd/mm, and leaves anything else as it is', () => {
    expect(formatDate('2026-11-29')).toBe('29/11/2026');
    expect(formatShortDate('2026-11-29')).toBe('29/11');
    expect(formatDate('not a date')).toBe('not a date');
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatShortDate(null)).toBe('—');
    expect(formatShortDate(undefined)).toBe('—');
  });

  it('writes the long date with the weekday and the Egyptian month names', () => {
    expect(formatLongDate('2026-11-29', 'ar')).toBe('الأحد 29 نوفمبر 2026');
    expect(formatLongDate('2026-11-29', 'en')).toBe('Sunday 29 November 2026');
  });

  it('writes the Cairo time as HH:MM', () => {
    expect(formatTime(new Date('2026-11-29T10:05:00Z'))).toBe('12:05');
  });

  it('says how many days ago in both languages', () => {
    expect([0, 1, 2, 9, 15].map((days) => daysAgo(days, 'ar'))).toEqual(['النهارده', 'من يوم', 'من يومين', 'من 9 أيام', 'من 15 يوم']);
    expect([0, 1, 9].map((days) => daysAgo(days, 'en'))).toEqual(['today', '1 day ago', '9 days ago']);
  });

  it('groups counts with a comma', () => {
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(0)).toBe('0');
  });
});
