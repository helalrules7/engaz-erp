import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance } from './color';

describe('color', () => {
  it('computes the WCAG contrast ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#f59e0b', '#f59e0b')).toBe(1);
  });

  it('accepts #rrggbb only', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(() => luminance('red')).toThrow();
  });
});
