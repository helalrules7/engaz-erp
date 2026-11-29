import { describe, expect, it } from 'vitest';
import { addMoney, compareMoney, isZero, lineAmount, toMoney } from './money';

describe('money', () => {
  it('normalizes to two decimals', () => {
    expect(toMoney('48600')).toBe('48600.00');
    expect(toMoney(0.1)).toBe('0.10');
  });

  it('rounds half up, away from zero', () => {
    expect(toMoney('2.345')).toBe('2.35');
    expect(toMoney('-2.345')).toBe('-2.35');
  });

  it('adds without floating point drift', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(addMoney()).toBe('0.00');
  });

  it('computes a line amount as quantity x unit price rounded to 2 decimals', () => {
    expect(lineAmount('1350', '210')).toBe('283500.00');
    expect(lineAmount('12.375', '3400.5')).toBe('42081.19');
  });

  it('rejects values that are not numbers', () => {
    expect(() => toMoney('abc')).toThrow();
  });

  it('compares amounts and detects zero', () => {
    expect(isZero(addMoney('10.00', '-10.00'))).toBe(true);
    expect(compareMoney('5.00', '4.99')).toBe(1);
    expect(compareMoney('4.99', '5.00')).toBe(-1);
    expect(compareMoney('5.00', '5')).toBe(0);
  });
});
