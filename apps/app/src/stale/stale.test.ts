import { describe, expect, it } from 'vitest';
import { staleNotice } from './stale';

describe('stale device notice (spec 5.12, decision D9)', () => {
  it('warns only past seven full days, with the whole days since the last sync', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    const before = (days: number) => new Date(now.getTime() - days * 86_400_000);
    expect(staleNotice(null, now)).toBeNull();
    expect(staleNotice(before(6.9), now)).toBeNull();
    expect(staleNotice(before(7), now)).toBeNull();
    expect(staleNotice(before(9.2), now)).toEqual({ days: 9 });
  });

  it('warns at 7 days + 1 ms with 7 days', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    expect(staleNotice(new Date(now.getTime() - 7 * 86_400_000 - 1), now)).toEqual({ days: 7 });
  });

  it('treats a future last-sync timestamp as not stale and does not throw', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    const future = new Date(now.getTime() + 3_600_000);
    expect(() => staleNotice(future, now)).not.toThrow();
    expect(staleNotice(future, now)).toBeNull();
  });
});
