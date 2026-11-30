import { describe, expect, it } from 'vitest';
import { cairoToday, isStale, STALE_DEVICE_DAYS, wholeDaysSince, zonedParts } from './dates';

describe('Cairo dates', () => {
  it('gives the Cairo date after local midnight in winter (UTC+2), while the UTC date is still yesterday', () => {
    expect(cairoToday(new Date('2026-11-29T22:30:00Z'))).toBe('2026-11-30');
    expect(cairoToday(new Date('2026-11-29T21:59:00Z'))).toBe('2026-11-29');
  });

  it('follows Egyptian summer time (UTC+3)', () => {
    expect(cairoToday(new Date('2026-07-15T21:30:00Z'))).toBe('2026-07-16');
    expect(cairoToday(new Date('2026-07-15T20:59:00Z'))).toBe('2026-07-15');
  });

  it('moves to the new year at Cairo midnight, so a voucher on 1 January joins the new series and period', () => {
    expect(cairoToday(new Date('2026-12-31T22:00:00Z'))).toBe('2027-01-01');
  });

  it('reads the Cairo wall clock and weekday', () => {
    expect(zonedParts(new Date('2026-11-29T10:05:00Z'))).toEqual({ year: 2026, month: 11, day: 29, hour: 12, minute: 5, weekday: 0 });
  });

  it('falls back to the device clock when the engine has no data for the time zone', () => {
    const date = new Date('2026-11-29T10:05:00Z');
    expect(zonedParts(date, 'Not/AZone')).toEqual({
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      weekday: date.getDay(),
    });
  });

  it('flags a device only after more than seven full days without sync (spec 5.12)', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    const daysBefore = (days: number) => new Date(now.getTime() - days * 86_400_000);
    expect(STALE_DEVICE_DAYS).toBe(7);
    expect(isStale(null, now)).toBe(false);
    expect(isStale(daysBefore(7), now)).toBe(false);
    expect(isStale(new Date(daysBefore(7).getTime() - 1), now)).toBe(true);
  });

  it('counts whole days since a moment, never below zero', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    expect(wholeDaysSince(new Date(now.getTime() - 9.5 * 86_400_000), now)).toBe(9);
    expect(wholeDaysSince(new Date(now.getTime() + 60_000), now)).toBe(0);
  });
});
