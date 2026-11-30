import { ApiError, type DeviceHealth } from '@engaz/data';
import { wholeDaysSince } from '@engaz/domain';

export interface LateDevice {
  code: string;
  name: string;
  /** null: never seen. */
  days: number | null;
}

/** Decision D9: only the devices past the 7-day line, never-seen first, then the longest silent. */
export function lateDevices(devices: readonly DeviceHealth[], now: Date): LateDevice[] {
  return devices
    .filter((device) => device.stale)
    .map((device) => ({ code: device.code, name: device.displayName, days: device.lastSeenAt ? wholeDaysSince(new Date(device.lastSeenAt), now) : null }))
    .sort((a, b) => (b.days ?? Number.MAX_SAFE_INTEGER) - (a.days ?? Number.MAX_SAFE_INTEGER));
}

export type DeviceHealthProblem = 'offline' | 'forbidden' | 'server';

/** No tokens, a network error or a timeout is "offline"; a 403 is the role; any other API answer is the server. */
export function classifyDeviceHealthError(error: unknown): DeviceHealthProblem {
  if (error instanceof ApiError) return error.status === 403 ? 'forbidden' : 'server';
  return 'offline';
}
