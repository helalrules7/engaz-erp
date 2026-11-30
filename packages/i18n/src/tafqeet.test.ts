import { MAX_MONEY } from '@engaz/domain';
import { describe, expect, it } from 'vitest';
import { amountInWords, tafqeetAr, tafqeetEn } from './tafqeet';

describe('tafqeetAr (decision D14)', () => {
  it.each<[string, string]>([
    ['0', 'فقط صفر جنيه لا غير'],
    ['1', 'فقط جنيه واحد لا غير'],
    ['2', 'فقط جنيهان لا غير'],
    ['3', 'فقط ثلاثة جنيهات لا غير'],
    ['10', 'فقط عشرة جنيهات لا غير'],
    ['11', 'فقط أحد عشر جنيهاً لا غير'],
    ['12', 'فقط اثنا عشر جنيهاً لا غير'],
    ['15', 'فقط خمسة عشر جنيهاً لا غير'],
    ['20', 'فقط عشرون جنيهاً لا غير'],
    ['21', 'فقط واحد وعشرون جنيهاً لا غير'],
    ['99', 'فقط تسعة وتسعون جنيهاً لا غير'],
    ['100', 'فقط مائة جنيه لا غير'],
    ['101', 'فقط مائة وواحد جنيه لا غير'],
    ['102', 'فقط مائة واثنان جنيه لا غير'],
    ['103', 'فقط مائة وثلاثة جنيهات لا غير'],
    ['110', 'فقط مائة وعشرة جنيهات لا غير'],
    ['111', 'فقط مائة وأحد عشر جنيهاً لا غير'],
    ['200', 'فقط مائتا جنيه لا غير'],
    ['250', 'فقط مائتان وخمسون جنيهاً لا غير'],
    ['999', 'فقط تسعمائة وتسعة وتسعون جنيهاً لا غير'],
    ['1000', 'فقط ألف جنيه لا غير'],
    ['1001', 'فقط ألف وواحد جنيه لا غير'],
    ['1002', 'فقط ألف واثنان جنيه لا غير'],
    ['1003', 'فقط ألف وثلاثة جنيهات لا غير'],
    ['1250', 'فقط ألف ومائتان وخمسون جنيهاً لا غير'],
    ['2000', 'فقط ألفا جنيه لا غير'],
    ['2500', 'فقط ألفان وخمسمائة جنيه لا غير'],
    ['3000', 'فقط ثلاثة آلاف جنيه لا غير'],
    ['10000', 'فقط عشرة آلاف جنيه لا غير'],
    ['11000', 'فقط أحد عشر ألف جنيه لا غير'],
    ['11500', 'فقط أحد عشر ألفاً وخمسمائة جنيه لا غير'],
    ['48600', 'فقط ثمانية وأربعون ألفاً وستمائة جنيه لا غير'],
    ['100000', 'فقط مائة ألف جنيه لا غير'],
    ['200000', 'فقط مائتا ألف جنيه لا غير'],
    ['1000000', 'فقط مليون جنيه لا غير'],
    ['1250000', 'فقط مليون ومائتان وخمسون ألف جنيه لا غير'],
    ['2000000', 'فقط مليونا جنيه لا غير'],
    ['3000000', 'فقط ثلاثة ملايين جنيه لا غير'],
    ['1000000000', 'فقط مليار جنيه لا غير'],
    ['0.01', 'فقط قرش واحد لا غير'],
    ['0.02', 'فقط قرشان لا غير'],
    ['0.05', 'فقط خمسة قروش لا غير'],
    ['0.10', 'فقط عشرة قروش لا غير'],
    ['0.11', 'فقط أحد عشر قرشاً لا غير'],
    ['0.5', 'فقط خمسون قرشاً لا غير'],
    ['1.01', 'فقط جنيه واحد وقرش واحد لا غير'],
    ['1250000.50', 'فقط مليون ومائتان وخمسون ألف جنيه وخمسون قرشاً لا غير'],
    [
      MAX_MONEY,
      'فقط تسعة كوادريليونات وتسعمائة وتسعة وتسعون تريليوناً وتسعمائة وتسعة وتسعون ملياراً وتسعمائة وتسعة وتسعون مليوناً وتسعمائة وتسعة وتسعون ألفاً وتسعمائة وتسعة وتسعون جنيهاً وتسعة وتسعون قرشاً لا غير',
    ],
  ])('%s', (amount, expected) => {
    expect(tafqeetAr(amount)).toBe(expected);
  });
});

describe('tafqeetEn', () => {
  it.each<[string, string]>([
    ['0', 'Only zero Egyptian pounds'],
    ['1', 'Only one Egyptian pound'],
    ['2', 'Only two Egyptian pounds'],
    ['15', 'Only fifteen Egyptian pounds'],
    ['21.05', 'Only twenty-one Egyptian pounds and five piasters'],
    ['100', 'Only one hundred Egyptian pounds'],
    ['1001', 'Only one thousand one Egyptian pounds'],
    ['48600', 'Only forty-eight thousand six hundred Egyptian pounds'],
    ['1250000.50', 'Only one million two hundred fifty thousand Egyptian pounds and fifty piasters'],
    ['0.01', 'Only one piaster'],
    ['0.99', 'Only ninety-nine piasters'],
    ['2000000000', 'Only two billion Egyptian pounds'],
    [
      MAX_MONEY,
      'Only nine quadrillion nine hundred ninety-nine trillion nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine Egyptian pounds and ninety-nine piasters',
    ],
  ])('%s', (amount, expected) => {
    expect(tafqeetEn(amount)).toBe(expected);
  });
});

describe('amount in words', () => {
  it('refuses a negative amount, one above MAX_MONEY and text that is not a number', () => {
    expect(() => tafqeetAr('-1')).toThrow(RangeError);
    expect(() => tafqeetEn('10000000000000000')).toThrow(RangeError);
    expect(() => tafqeetAr('abc')).toThrow();
  });

  it('picks the language', () => {
    expect(amountInWords('2', 'ar')).toBe('فقط جنيهان لا غير');
    expect(amountInWords('2', 'en')).toBe('Only two Egyptian pounds');
  });
});
