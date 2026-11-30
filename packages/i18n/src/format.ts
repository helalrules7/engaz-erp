import { toMoney, zonedParts, type MoneyString } from '@engaz/domain';
import type { Language } from './translate';

/** U+2212, as in the approved screens: a real minus sign, not a hyphen. */
export const MINUS_SIGN = '−';

export interface AmountFormat {
  /** 'always' puts + before a positive amount (money coming in, in lists). */
  sign?: 'negative' | 'always';
  /** 'drop-zero' writes 1,284,500 instead of 1,284,500.00 (KPI cards). Amounts with piasters keep them. */
  fraction?: 'always' | 'drop-zero';
}

export function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Spec 9.2: Latin digits with a thousands comma in both languages, from the decimal string; never through a float. */
export function formatAmount(value: MoneyString, format: AmountFormat = {}): string {
  const money = toMoney(value);
  const negative = money.startsWith('-');
  const [whole = '0', fraction = '00'] = (negative ? money.slice(1) : money).split('.');
  const body = format.fraction === 'drop-zero' && fraction === '00' ? groupThousands(whole) : `${groupThousands(whole)}.${fraction}`;
  if (/^0+$/.test(whole) && fraction === '00') return body;
  if (negative) return `${MINUS_SIGN}${body}`;
  return format.sign === 'always' ? `+${body}` : body;
}

export function formatCount(value: number): string {
  return groupThousands(String(Math.trunc(Math.abs(value))));
}

/** U+2014, the same character as the common.dash catalog entry: a held voucher can have no date. */
const MISSING = '—';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Spec 9.2: dd/mm/yyyy. Anything that is not YYYY-MM-DD is shown as it is (display code must never throw). */
export function formatDate(iso: string | null | undefined): string {
  if (iso == null) return MISSING;
  const match = ISO_DATE.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (iso == null) return MISSING;
  const match = ISO_DATE.exec(iso);
  return match ? `${match[3]}/${match[2]}` : iso;
}

const MONTHS: Record<Language, readonly string[]> = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

const WEEKDAYS: Record<Language, readonly string[]> = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

/** "الأحد 29 نوفمبر 2026" (the page subtitle in the approved screens). Gregorian only (decision D8). */
export function formatLongDate(iso: string, language: Language): string {
  const match = ISO_DATE.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const monthName = MONTHS[language][month - 1];
  const dayName = WEEKDAYS[language][new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  if (monthName === undefined || dayName === undefined) return iso;
  return `${dayName} ${day} ${monthName} ${year}`;
}

/** HH:MM, 24-hour, Cairo time. */
export function formatTime(date: Date): string {
  const parts = zonedParts(date);
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

/** "من 9 أيام": Arabic counts 3-10 with the plural and 11+ with the singular. */
export function daysAgo(days: number, language: Language): string {
  const count = Math.max(0, Math.trunc(days));
  if (language === 'en') return count === 0 ? 'today' : `${count} ${count === 1 ? 'day' : 'days'} ago`;
  if (count === 0) return 'النهارده';
  if (count === 1) return 'من يوم';
  if (count === 2) return 'من يومين';
  return count <= 10 ? `من ${count} أيام` : `من ${count} يوم`;
}
