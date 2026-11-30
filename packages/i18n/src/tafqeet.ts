import { MAX_MONEY, toMoney, type MoneyString } from '@engaz/domain';
import type { Language } from './translate';

/** The forms of a masculine counted noun (decision D14). */
interface CountedForms {
  /** Alone for 1: ألف، جنيه واحد. */
  one: string;
  two: string;
  /** The dual when another noun follows: ألفا جنيه. */
  twoBeforeNoun: string;
  /** 3-10: آلاف. */
  plural: string;
  /** 11-99: ألفاً. */
  accusative: string;
  /** Last two digits 00, 01 or 02 from 100 up (100, 101, 200), or 11-99 when another noun follows: ألف. */
  genitive: string;
}

const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'] as const;
const TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'] as const;
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'] as const;
const HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'] as const;

/** Index 0 = thousands. numeric(18,2) stops at 16 integer digits, so quadrillions are the last scale. */
const SCALES_AR: readonly CountedForms[] = [
  { one: 'ألف', two: 'ألفان', twoBeforeNoun: 'ألفا', plural: 'آلاف', accusative: 'ألفاً', genitive: 'ألف' },
  { one: 'مليون', two: 'مليونان', twoBeforeNoun: 'مليونا', plural: 'ملايين', accusative: 'مليوناً', genitive: 'مليون' },
  { one: 'مليار', two: 'ملياران', twoBeforeNoun: 'مليارا', plural: 'مليارات', accusative: 'ملياراً', genitive: 'مليار' },
  { one: 'تريليون', two: 'تريليونان', twoBeforeNoun: 'تريليونا', plural: 'تريليونات', accusative: 'تريليوناً', genitive: 'تريليون' },
  { one: 'كوادريليون', two: 'كوادريليونان', twoBeforeNoun: 'كوادريليونا', plural: 'كوادريليونات', accusative: 'كوادريليوناً', genitive: 'كوادريليون' },
];

const POUND: CountedForms = { one: 'جنيه واحد', two: 'جنيهان', twoBeforeNoun: 'جنيهان', plural: 'جنيهات', accusative: 'جنيهاً', genitive: 'جنيه' };
const PIASTER: CountedForms = { one: 'قرش واحد', two: 'قرشان', twoBeforeNoun: 'قرشان', plural: 'قروش', accusative: 'قرشاً', genitive: 'قرش' };

function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  if (value === undefined) throw new RangeError(`No word for index ${index}`);
  return value;
}

function below100(n: number): string {
  if (n < 10) return at(ONES, n);
  if (n < 20) return at(TEENS, n - 10);
  const ones = n % 10;
  const tens = at(TENS, Math.floor(n / 10));
  return ones === 0 ? tens : `${at(ONES, ones)} و${tens}`;
}

/** 1..999. beforeNoun: the counted noun comes right after, so a bare 200 reads مائتا (مائتا جنيه، مائتا ألف). */
function below1000(n: number, beforeNoun: boolean): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(hundreds === 2 && rest === 0 && beforeNoun ? 'مائتا' : at(HUNDREDS, hundreds));
  if (rest > 0) parts.push(below100(rest));
  return parts.join(' و');
}

/** n (1..999) with its noun; the last two digits pick the form. nounFollows: another noun comes right after (ألف جنيه). */
function counted(n: number, forms: CountedForms, nounFollows = false): string {
  if (n === 1) return forms.one;
  if (n === 2) return nounFollows ? forms.twoBeforeNoun : forms.two;
  const rest = n % 100;
  if (rest >= 3 && rest <= 10) return `${below1000(n, false)} ${forms.plural}`;
  if (rest >= 11) return `${below1000(n, false)} ${nounFollows ? forms.genitive : forms.accusative}`;
  return `${below1000(n, true)} ${forms.genitive}`;
}

const AMOUNT = /^(\d{1,16})\.(\d{2})$/;

/** Three-digit groups, units first. Strings, not numbers: 16 digits are past Number.MAX_SAFE_INTEGER. */
function parseAmount(amount: MoneyString): { groups: number[]; piasters: number } {
  const match = AMOUNT.exec(toMoney(amount));
  if (!match) throw new RangeError(`Cannot write ${amount} in words: it must be between 0.00 and ${MAX_MONEY}`);
  const whole = match[1] ?? '0';
  const groups: number[] = [];
  for (let end = whole.length; end > 0; end -= 3) groups.push(Number(whole.slice(Math.max(0, end - 3), end)));
  return { groups, piasters: Number(match[2]) };
}

function poundsAr(groups: readonly number[]): string {
  const units = groups[0] ?? 0;
  let lowest = 0;
  for (let index = groups.length - 1; index >= 1; index -= 1) if ((groups[index] ?? 0) > 0) lowest = index;
  const scales: string[] = [];
  for (let index = groups.length - 1; index >= 1; index -= 1) {
    const value = groups[index] ?? 0;
    // The last scale before "جنيه" is a construct: ألفا جنيه، أحد عشر ألف جنيه.
    if (value > 0) scales.push(counted(value, at(SCALES_AR, index - 1), units === 0 && index === lowest));
  }
  if (scales.length === 0) return counted(units, POUND);
  if (units === 0) return `${scales.join(' و')} ${POUND.genitive}`;
  const last = units <= 2 ? `${at(ONES, units)} ${POUND.genitive}` : counted(units, POUND);
  return `${scales.join(' و')} و${last}`;
}

/** Spec 9.4: the amount in Arabic words, as on Egyptian cheques and vouchers. */
export function tafqeetAr(amount: MoneyString): string {
  const { groups, piasters } = parseAmount(amount);
  const parts: string[] = [];
  if (groups.some((group) => group > 0)) parts.push(poundsAr(groups));
  if (piasters > 0) parts.push(counted(piasters, PIASTER));
  if (parts.length === 0) parts.push(`صفر ${POUND.genitive}`);
  return `فقط ${parts.join(' و')} لا غير`;
}

const ONES_EN = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
] as const;
const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'] as const;
const SCALES_EN = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'] as const;

function below1000En(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${at(ONES_EN, hundreds)} hundred`);
  if (rest > 0) {
    if (rest < 20) parts.push(at(ONES_EN, rest));
    else parts.push(rest % 10 === 0 ? at(TENS_EN, rest / 10) : `${at(TENS_EN, Math.floor(rest / 10))}-${at(ONES_EN, rest % 10)}`);
  }
  return parts.join(' ');
}

function wholeEn(groups: readonly number[]): string {
  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const value = groups[index] ?? 0;
    if (value > 0) parts.push(index === 0 ? below1000En(value) : `${below1000En(value)} ${at(SCALES_EN, index)}`);
  }
  return parts.join(' ');
}

export function tafqeetEn(amount: MoneyString): string {
  const { groups, piasters } = parseAmount(amount);
  const parts: string[] = [];
  if (groups.some((group) => group > 0)) {
    const one = groups.length === 1 && groups[0] === 1;
    parts.push(`${wholeEn(groups)} Egyptian ${one ? 'pound' : 'pounds'}`);
  }
  if (piasters > 0) parts.push(`${below1000En(piasters)} ${piasters === 1 ? 'piaster' : 'piasters'}`);
  if (parts.length === 0) parts.push('zero Egyptian pounds');
  return `Only ${parts.join(' and ')}`;
}

export function amountInWords(amount: MoneyString, language: Language): string {
  return language === 'ar' ? tafqeetAr(amount) : tafqeetEn(amount);
}
