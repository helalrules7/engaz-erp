import { MINUS_SIGN } from '@engaz/i18n';
import type { Palette } from './tokens';

export type TextTone = 'default' | 'muted' | 'pos' | 'neg' | 'warn' | 'onPrimary' | 'accent';

export function toneColor(palette: Palette, tone: TextTone): string {
  switch (tone) {
    case 'muted':
      return palette.muted;
    case 'pos':
      return palette.pos;
    case 'neg':
      return palette.neg;
    case 'warn':
      return palette.warn;
    case 'onPrimary':
      return palette.primaryText;
    case 'accent':
      return palette.tabActive;
    default:
      return palette.text;
  }
}

/** Spec 9.1: red only for negative and danger, green for positive. Unsigned amounts keep the text color. */
export function amountTone(formatted: string): TextTone | undefined {
  if (formatted.startsWith(MINUS_SIGN)) return 'neg';
  if (formatted.startsWith('+')) return 'pos';
  return undefined;
}
