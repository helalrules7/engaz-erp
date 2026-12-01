/** WCAG 2 relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a #rrggbb color: ${hex}`);
  const value = parseInt(match[1] ?? '000000', 16);
  const [r = 0, g = 0, b = 0] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

/** The opaque color an rgba() fill shows over an opaque #rrggbb surface: how a tinted pill really looks (M1b m4). */
export function blendOver(rgba: string, base: string): string {
  const match = /^rgba\((\d{1,3}),(\d{1,3}),(\d{1,3}),([\d.]+)\)$/.exec(rgba.replace(/\s+/g, ''));
  if (!match) throw new Error(`Not an rgba() color: ${rgba}`);
  const baseMatch = /^#([0-9a-f]{6})$/i.exec(base);
  if (!baseMatch) throw new Error(`Not a #rrggbb color: ${base}`);
  const [, r = '0', g = '0', b = '0', a = '1'] = match;
  const alpha = Number(a);
  const under = parseInt(baseMatch[1] ?? '000000', 16);
  const below = [(under >> 16) & 255, (under >> 8) & 255, under & 255];
  const mixed = [r, g, b].map((value, index) => Math.round(Number(value) * alpha + (below[index] ?? 0) * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
