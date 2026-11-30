import { describe, expect, it } from 'vitest';
import { densityFor, parseLitePref, parseThemePref, resolveLite, resolveScheme } from './preferences';

describe('theme preferences (spec 9.1, decisions D3, D4, D5)', () => {
  it('defaults to the system scheme on web and desktop, and to light on the phone', () => {
    expect(parseThemePref(null, false)).toBe('system');
    expect(parseThemePref(null, true)).toBe('light');
    expect(parseThemePref('dark', true)).toBe('dark');
    expect(parseThemePref('purple', false)).toBe('system');
  });

  it('follows the system only when asked', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
  });

  it('turns lite mode on by hand, or by itself on a weak device', () => {
    expect(parseLitePref(null)).toBe('auto');
    expect(resolveLite('auto', true)).toBe(true);
    expect(resolveLite('auto', false)).toBe(false);
    expect(resolveLite('off', true)).toBe(false);
    expect(resolveLite('on', false)).toBe(true);
  });

  it('switches to the sidebar layout at 900 px', () => {
    expect(densityFor(899)).toBe('mobile');
    expect(densityFor(900)).toBe('desktop');
  });
});
