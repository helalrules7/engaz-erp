import { describe, expect, it } from 'vitest';
import { ar, type MessageKey } from './messages/ar';
import { en } from './messages/en';
import { placeholders } from './translate';

const ARABIC = /[؀-ۿ]/;
/** Language names are written in their own script in both catalogs. */
const NATIVE_SCRIPT_KEYS = new Set<string>(['language.ar']);

describe('catalogs', () => {
  it('have exactly the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  });

  it('use the same placeholders for every key', () => {
    for (const key of Object.keys(ar) as MessageKey[]) expect(placeholders(en[key]), key).toEqual(placeholders(ar[key]));
  });

  it('have no empty text', () => {
    for (const [key, value] of [...Object.entries(ar), ...Object.entries(en)]) expect(value.trim().length, key).toBeGreaterThan(0);
  });

  it('keep Arabic out of the English catalog', () => {
    for (const [key, value] of Object.entries(en)) {
      if (!NATIVE_SCRIPT_KEYS.has(key)) expect(ARABIC.test(value), key).toBe(false);
    }
  });
});
