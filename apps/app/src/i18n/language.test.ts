import { describe, expect, it } from 'vitest';
import { directionStep, initialLanguage, needsDirectionRestart } from './language';

describe('language at start (decision 14, spec 9.5)', () => {
  it('starts in Arabic unless the device saved English', () => {
    expect(initialLanguage(null)).toBe('ar');
    expect(initialLanguage('en')).toBe('en');
    expect(initialLanguage('fr')).toBe('ar');
  });

  it('restarts native only when the layout direction does not match the language', () => {
    expect(needsDirectionRestart('ar', true)).toBe(false);
    expect(needsDirectionRestart('ar', false)).toBe(true);
    expect(needsDirectionRestart('en', true)).toBe(true);
    expect(needsDirectionRestart('en', false)).toBe(false);
  });

  it('reloads native at most once for a direction change, then opens anyway (review m8: no boot loop)', () => {
    expect(directionStep('ar', true, false)).toBe('ready');
    expect(directionStep('ar', true, true)).toBe('ready');
    expect(directionStep('ar', false, false)).toBe('restart');
    expect(directionStep('ar', false, true)).toBe('render');
    expect(directionStep('en', true, true)).toBe('render');
  });
});
