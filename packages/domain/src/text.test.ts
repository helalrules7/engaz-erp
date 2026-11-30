import { describe, expect, it } from 'vitest';
import { hasNul, toWellFormedText, truncateText } from './text';

describe('text', () => {
  it('replaces lone surrogates and keeps valid pairs', () => {
    expect(toWellFormedText('a\uD83Db\uDE00c😀')).toBe('a�b�c😀');
  });

  it('detects NUL', () => {
    expect(hasNul('a\u0000b')).toBe(true);
    expect(hasNul('ab')).toBe(false);
  });

  it('truncates without leaving half a surrogate pair', () => {
    expect(truncateText('abc', 5)).toBe('abc');
    expect(truncateText('abcdef', 3)).toBe('abc');
    expect(truncateText('ab😀', 3)).toBe('ab�');
  });
});
