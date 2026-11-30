import { describe, expect, it } from 'vitest';
import { contrastRatio } from './color';
import { density, palettes, textSpec, type Palette } from './tokens';

/** Text colors on the opaque surfaces they sit on (glass is translucent and sits over the background). */
function opaquePairs(palette: Palette): [string, string, string][] {
  return [
    ['text', palette.text, palette.background],
    ['text on solid', palette.text, palette.solidBg],
    ['muted', palette.muted, palette.background],
    ['muted on solid', palette.muted, palette.solidBg],
    ['positive', palette.pos, palette.solidBg],
    ['negative', palette.neg, palette.solidBg],
    ['warning', palette.warn, palette.solidBg],
    ['primary button', palette.primaryText, palette.primaryBg],
    ['clay button', palette.clayText, palette.clayBg],
    ['active tab', palette.tabActive, palette.background],
    ...Object.entries(palette.status).map(([tone, colors]): [string, string, string] => [`status ${tone}`, colors.fg, palette.solidBg]),
  ];
}

describe('tokens', () => {
  it('give both schemes the same keys and status tones', () => {
    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort());
    expect(Object.keys(palettes.dark.status).sort()).toEqual(Object.keys(palettes.light.status).sort());
  });

  it.each(['light', 'dark'] as const)('keep every text color readable in %s (WCAG AA, 4.5:1)', (scheme) => {
    for (const [name, foreground, background] of opaquePairs(palettes[scheme])) {
      expect(contrastRatio(foreground, background), `${scheme} ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps touch targets at 44 on mobile and the type scale of the approved screens', () => {
    expect(density.mobile.controlHeight).toBeGreaterThanOrEqual(44);
    expect(density.desktop.controlHeight).toBe(36);
    expect(textSpec('title', 'desktop')).toEqual({ size: 20, weight: 700, lineHeight: 1.6 });
    expect(textSpec('body', 'mobile')).toEqual({ size: 14, weight: 400, lineHeight: 1.55 });
    expect(textSpec('hero', 'mobile').lineHeight).toBe(1.3);
  });
});
