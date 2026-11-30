import { describe, expect, it } from 'vitest';
import { DIGITS_UNICODE_RANGE, numFont, textFont } from './fonts';

function inRange(range: string, char: string): boolean {
  const code = char.codePointAt(0) ?? -1;
  return range.split(',').some((part) => {
    const [from = '', to] = part.trim().replace('U+', '').split('-');
    return code >= parseInt(from, 16) && code <= parseInt(to ?? from, 16);
  });
}

describe('fonts (spec 9.2)', () => {
  it('maps weights to the bundled families on native and to real weights on the web', () => {
    expect(textFont(600, false)).toEqual({ fontFamily: 'Changa_600SemiBold' });
    expect(numFont(300, false)).toEqual({ fontFamily: 'Saira_400Regular' });
    expect(textFont(700, true)).toEqual({ fontFamily: 'EngazText, system-ui, sans-serif', fontWeight: '700' });
    expect(numFont(500, true)).toEqual({ fontFamily: 'EngazNum, EngazText, system-ui, sans-serif', fontWeight: '500' });
  });

  it('lets Saira draw every character of an amount, a date and a time on the web, and no letter', () => {
    for (const char of '0123456789,./:+-%−') expect(inRange(DIGITS_UNICODE_RANGE, char), char).toBe(true);
    for (const char of 'جنيهab ') expect(inRange(DIGITS_UNICODE_RANGE, char), char).toBe(false);
  });
});
