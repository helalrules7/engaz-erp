import { isStale, wholeDaysSince } from '@engaz/domain';

/** Spec 5.12 for the user of this device: null while it synced within STALE_DEVICE_DAYS, else the whole days since. */
export function staleNotice(lastSyncedAt: Date | null, now: Date): { days: number } | null {
  if (lastSyncedAt === null || !isStale(lastSyncedAt, now)) return null;
  return { days: wholeDaysSince(lastSyncedAt, now) };
}

/**
 * M1b final re-review: while sync waits for a password login or an export (the paused-sync banner says so and offers
 * both), "connect the device to the internet" would be wrong: no stale card or banner until sync runs again.
 */
export function showStaleWarning(stale: boolean, syncPaused: boolean): boolean {
  return stale && !syncPaused;
}
