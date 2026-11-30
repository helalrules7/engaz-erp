import { isStale, wholeDaysSince } from '@engaz/domain';

/** Spec 5.12 for the user of this device: null while it synced within STALE_DEVICE_DAYS, else the whole days since. */
export function staleNotice(lastSyncedAt: Date | null, now: Date): { days: number } | null {
  if (lastSyncedAt === null || !isStale(lastSyncedAt, now)) return null;
  return { days: wholeDaysSince(lastSyncedAt, now) };
}
