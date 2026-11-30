/** Sorts by time and names the device; ':' and '.' are left out of the timestamp for file systems and share targets. */
export function syncFileName(deviceCode: string, at: Date): string {
  return `engaz-sync-${deviceCode}-${at.toISOString().replace(/[:.]/g, '-')}.ezsync`;
}
