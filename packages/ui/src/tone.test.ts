import { describe, expect, it } from 'vitest';
import { palettes } from './tokens';
import { amountTone, toneColor } from './tone';

describe('tones', () => {
  it('map to the palette of the scheme', () => {
    expect(toneColor(palettes.light, 'muted')).toBe('#566070');
    expect(toneColor(palettes.dark, 'pos')).toBe('#34d399');
    expect(toneColor(palettes.light, 'onPrimary')).toBe('#2b1800');
  });

  it('color a signed amount red or green, and leave an unsigned one alone', () => {
    expect(amountTone('−48,600.00')).toBe('neg');
    expect(amountTone('+1,250,000.00')).toBe('pos');
    expect(amountTone('48,600.00')).toBeUndefined();
  });
});
