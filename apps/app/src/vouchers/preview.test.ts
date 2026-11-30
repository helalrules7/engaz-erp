import { describe, expect, it } from 'vitest';
import { amountPreview } from './preview';

describe('amount preview (spec 9.4)', () => {
  it('writes a valid amount in words in the screen language', () => {
    expect(amountPreview('48600', 'ar')).toBe('فقط ثمانية وأربعون ألفاً وستمائة جنيه لا غير');
    expect(amountPreview(' 1.5 ', 'en')).toBe('Only one Egyptian pound and fifty piasters');
  });

  it('stays empty while the text is not a positive amount with at most two decimals', () => {
    for (const text of ['', '0', '-5', '12.345', 'abc', '1,000']) expect(amountPreview(text, 'ar'), text).toBeNull();
  });
});
