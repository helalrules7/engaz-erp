import { describe, expect, it } from 'vitest';
import { isUuid, newId } from './ids';

describe('isUuid', () => {
  it('accepts canonical UUIDs in either case and nothing else', () => {
    expect(isUuid(newId())).toBe(true);
    expect(isUuid('6F1C7A52-3C1E-4C2A-9A37-2F0B6F0D8E11')).toBe(true);
    expect(isUuid('6f1c7a52-3c1e-4c2a-9a37')).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
