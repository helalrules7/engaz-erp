import { describe, expect, it } from 'vitest';
import { ApiError } from '@engaz/data';
import { classifyDeviceHealthError, lateDevices } from './device-health';

describe('late devices (spec 5.12, decision D9)', () => {
  it('keeps the stale ones, the never-seen first, then the longest silent', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    const seen = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    const late = lateDevices(
      [
        { code: 'M07', kind: 'mobile', displayName: 'م. كريم', lastSeenAt: seen(9), stale: true },
        { code: 'D01', kind: 'desktop', displayName: 'مكتب الحسابات', lastSeenAt: seen(0), stale: false },
        { code: 'M09', kind: 'mobile', displayName: 'م. سامي', lastSeenAt: null, stale: true },
        { code: 'M03', kind: 'mobile', displayName: 'م. أحمد', lastSeenAt: seen(12), stale: true },
      ],
      now,
    );
    expect(late).toEqual([
      { code: 'M09', name: 'م. سامي', days: null },
      { code: 'M03', name: 'م. أحمد', days: 12 },
      { code: 'M07', name: 'م. كريم', days: 9 },
    ]);
  });
});

describe('device health failures', () => {
  it('tells offline, forbidden and server errors apart', () => {
    expect(classifyDeviceHealthError(new TypeError('Network request failed'))).toBe('offline');
    expect(classifyDeviceHealthError(new DOMException('timeout', 'TimeoutError'))).toBe('offline');
    expect(classifyDeviceHealthError(new ApiError(403, 'forbidden', {}))).toBe('forbidden');
    expect(classifyDeviceHealthError(new ApiError(500, 'internal', {}))).toBe('server');
    expect(classifyDeviceHealthError(new ApiError(401, 'unauthorized', {}))).toBe('server');
  });
});
