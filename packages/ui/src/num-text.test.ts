import { describe, expect, it } from 'vitest';
import { numText } from './num-text';

describe('numText (what <Num> renders)', () => {
  it('wraps the number in a left-to-right isolate, so a minus sign stays in front inside Arabic text', () => {
    expect(numText('−48,600.00')).toBe('\u2066−48,600.00\u2069');
    expect(numText('PV-M03-2026-000412')).toBe('\u2066PV-M03-2026-000412\u2069');
  });

  it('gives a whole count its thousands comma, and leaves any other number as given', () => {
    expect(numText(1234)).toBe('\u20661,234\u2069');
    expect(numText(-3)).toBe('\u2066-3\u2069');
    expect(numText(2.5)).toBe('\u20662.5\u2069');
  });
});
