import { describe, expect, it } from 'vitest';
import { resolvePort } from './config.mjs';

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
