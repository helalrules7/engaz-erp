import { formatCount } from '@engaz/i18n';

/**
 * U+2066 LEFT-TO-RIGHT ISOLATE and U+2069 POP DIRECTIONAL ISOLATE, written as escapes: the source keeps no invisible
 * bidi control (GitHub flags those on the public repo, final review T9-m2).
 */
const LTR_ISOLATE = '\u2066';
const POP_ISOLATE = '\u2069';

/**
 * The text <Num> renders: a whole count gets the thousands comma (1,234 projects, audit rows; review m11), anything
 * else shows as given. The isolates keep it left-to-right inside Arabic text on every platform, so "−48,600" never
 * turns into "48,600−".
 */
export function numText(value: string | number): string {
  const text = typeof value === 'number' && Number.isInteger(value) && value >= 0 ? formatCount(value) : String(value);
  return `${LTR_ISOLATE}${text}${POP_ISOLATE}`;
}
