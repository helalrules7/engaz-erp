import { describe, expect, it } from 'vitest';
import { createTranslator, DEFAULT_LANGUAGE, directionOf, interpolate, isLanguage, placeholders } from './translate';

describe('translate', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(interpolate('{code} · {days}', { days: 9 })).toBe('{code} · 9');
    expect(interpolate('بدون متغيرات')).toBe('بدون متغيرات');
  });

  it('lists placeholders once, sorted', () => {
    expect(placeholders('{b} {a} {b}')).toEqual(['a', 'b']);
  });

  it('translates per language', () => {
    expect(createTranslator('ar')('app.name')).toBe('إنجاز');
    expect(createTranslator('en')('app.name')).toBe('ENGAZ');
  });

  it('knows the direction and the valid languages; Arabic is the default', () => {
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('en')).toBe('ltr');
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(DEFAULT_LANGUAGE).toBe('ar');
  });
});
