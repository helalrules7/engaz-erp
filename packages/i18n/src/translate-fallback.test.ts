import { describe, expect, it } from 'vitest';
import type { MessageKey } from './messages/ar';
import { createTranslator } from './translate';

describe('a key no catalog has (M1b final review m3)', () => {
  it('shows the key instead of throwing, so a status a newer server adds never crashes an older device', () => {
    expect(createTranslator('ar')('status.not_a_status' as MessageKey)).toBe('status.not_a_status');
    expect(createTranslator('en')('status.not_a_status' as MessageKey)).toBe('status.not_a_status');
  });
});
