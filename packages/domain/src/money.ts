import Decimal from 'decimal.js';

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Canonical decimal string with exactly two fraction digits, e.g. "48600.00". */
export type MoneyString = string;

/** Parses a decimal and refuses NaN and Infinity, which decimal.js accepts as strings. */
function parse(value: string | number): Decimal {
  const parsed = new Money(value);
  if (!parsed.isFinite()) throw new Error(`Invalid money value: ${String(value)}`);
  return parsed;
}

function round2(value: Decimal): MoneyString {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function toMoney(value: string | number): MoneyString {
  return round2(parse(value));
}

/** Sums any number of amounts with a loop, never by spreading arguments (RangeError past ~100k). */
export function sumMoney(values: readonly MoneyString[]): MoneyString {
  let total = new Money(0);
  for (const value of values) total = total.plus(parse(value));
  return round2(total);
}

export function addMoney(...values: MoneyString[]): MoneyString {
  return sumMoney(values);
}

export function lineAmount(quantity: string, unitPrice: string): MoneyString {
  return round2(parse(quantity).times(parse(unitPrice)));
}

export function isZero(value: MoneyString): boolean {
  return parse(value).isZero();
}

export function compareMoney(a: MoneyString, b: MoneyString): -1 | 0 | 1 {
  return parse(a).comparedTo(parse(b)) as -1 | 0 | 1;
}

/** The largest amount numeric(18,2) holds and amountSchema accepts: 16 integer digits. Tafqeet reads up to here. */
export const MAX_MONEY: MoneyString = '9999999999999999.99';
