import { describe, expect, it } from 'vitest';
import { desktopOptions, resolvePort } from './config.mjs';

describe('resolvePort', () => {
  it.each([
    [undefined, 40031],
    ['40031', 40031],
    ['abc', 40031],
    ['0', 40031],
    ['70000', 40031],
    ['8080', 8080],
  ])('%s -> %s', (value, expected) => {
    expect(resolvePort(value)).toBe(expected);
  });
});

describe('desktopOptions', () => {
  it.each([
    [{}, { hidden: false, userData: null }],
    [{ ENGAZ_DESKTOP_HIDDEN: '1' }, { hidden: true, userData: null }],
    [{ ENGAZ_DESKTOP_HIDDEN: 'yes', ENGAZ_DESKTOP_USER_DATA: ' /tmp/engaz-e2e-1 ' }, { hidden: false, userData: '/tmp/engaz-e2e-1' }],
  ])('%o -> %o', (env, expected) => {
    expect(desktopOptions(env)).toEqual(expected);
  });
});
