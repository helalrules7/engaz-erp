import { describe, expect, it } from 'vitest';
import { MAX_MONEY, toMoney } from './money';
import { amountSchema } from './schemas';

describe('money limits', () => {
  it('keeps MAX_MONEY equal to what amountSchema and numeric(18,2) hold', () => {
    expect(toMoney(MAX_MONEY)).toBe(MAX_MONEY);
    expect(amountSchema.parse(MAX_MONEY)).toBe(MAX_MONEY);
    expect(amountSchema.safeParse('10000000000000000').success).toBe(false);
  });
});
