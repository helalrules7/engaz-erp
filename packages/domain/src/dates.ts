/** Egypt's business day (M0 report: today() was the UTC date, so 00:00-02:59 Cairo time got yesterday). */
export const CAIRO_TIME_ZONE = 'Africa/Cairo';

/** Spec 5.12 / decision 17: a device that has not synced for longer than this warns its user and the accountant. */
export const STALE_DEVICE_DAYS = 7;

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 0 = Sunday. */
  weekday: number;
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

/**
 * The wall-clock parts of `date` in `timeZone`. An engine without time-zone data (some Hermes builds) throws a
 * RangeError for the option; then the device clock is used, which on a phone in Egypt is Cairo time anyway.
 */
export function zonedParts(date: Date, timeZone: string = CAIRO_TIME_ZONE): ZonedParts {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
      weekday: 'short',
    }).formatToParts(date);
    const read = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? '';
    const result: ZonedParts = {
      year: Number(read('year')),
      month: Number(read('month')),
      day: Number(read('day')),
      // Some engines write midnight as 24 under h23.
      hour: Number(read('hour')) % 24,
      minute: Number(read('minute')),
      weekday: WEEKDAYS.indexOf(read('weekday')),
    };
    if (Object.values(result).some((value) => !Number.isInteger(value) || value < 0)) throw new RangeError('Incomplete date parts');
    return result;
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      weekday: date.getDay(),
    };
  }
}

/** Today in Cairo as YYYY-MM-DD: the doc_date of a new document, and the day its period and number series follow. */
export function cairoToday(now: Date = new Date()): string {
  const parts = zonedParts(now);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/**
 * Spec 5.12: more than STALE_DEVICE_DAYS since the last sync. Never synced (null) is not stale here: this device's own
 * first login was online. The server's device health (Task 5) counts a device it never heard from as stale instead:
 * from there nothing says the device ever worked.
 */
export function isStale(lastSyncedAt: Date | null, now: Date, days: number = STALE_DEVICE_DAYS): boolean {
  return lastSyncedAt !== null && now.getTime() - lastSyncedAt.getTime() > days * DAY_MS;
}

export function wholeDaysSince(then: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - then.getTime()) / DAY_MS));
}
