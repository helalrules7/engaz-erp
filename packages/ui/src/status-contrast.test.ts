import { describe, expect, it } from 'vitest';
import { blendOver, contrastRatio } from './color';
import { palettes } from './tokens';

describe('status pills on their own tint (M1b final review m4)', () => {
  it('blends an rgba fill over an opaque surface', () => {
    expect(blendOver('rgba(0,0,0,.5)', '#ffffff')).toBe('#808080');
    expect(blendOver('rgba(255,255,255,1)', '#000000')).toBe('#ffffff');
  });

  it.each(['light', 'dark'] as const)('keeps every status text readable on its tint over the page and over a solid card in %s (WCAG AA)', (scheme) => {
    const palette = palettes[scheme];
    for (const [tone, colors] of Object.entries(palette.status)) {
      for (const surface of [palette.background, palette.solidBg]) {
        expect(contrastRatio(colors.fg, blendOver(colors.bg, surface)), `${scheme} ${tone} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
