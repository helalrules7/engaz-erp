import Decimal from 'decimal.js';

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Canonical decimal string with exactly two fraction digits, e.g. "48600.00". */
export type MoneyString = string;

function round2(value: Decimal): MoneyString {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function toMoney(value: string | number): MoneyString {
  const parsed = new Money(value);
  if (!parsed.isFinite()) throw new Error(`Invalid money value: ${String(value)}`);
  return round2(parsed);
}

export function addMoney(...values: MoneyString[]): MoneyString {
  return round2(values.reduce((sum, value) => sum.plus(value), new Money(0)));
}

export function lineAmount(quantity: string, unitPrice: string): MoneyString {
  return round2(new Money(quantity).times(unitPrice));
}

export function isZero(value: MoneyString): boolean {
  return new Money(value).isZero();
}

export function compareMoney(a: MoneyString, b: MoneyString): -1 | 0 | 1 {
  return new Money(a).comparedTo(b) as -1 | 0 | 1;
}
