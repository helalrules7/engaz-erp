const NAME = /^engaz-sync-([DWM]\d{2,})-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.ezsync$/;

/** Every export leaves a copy on the device; this many of the newest are always kept, besides the newest of each device code. */
export const BACKUPS_KEPT = 5;

/** Sorts by time and names the device; ':' and '.' are left out of the timestamp for file systems and share targets. */
export function syncFileName(deviceCode: string, at: Date): string {
  return `engaz-sync-${deviceCode}-${at.toISOString().replace(/[:.]/g, '-')}.ezsync`;
}

export function parseSyncFileName(name: string): { deviceCode: string; at: string } | null {
  const match = NAME.exec(name);
  return match ? { deviceCode: match[1] ?? '', at: match[2] ?? '' } : null;
}

interface Backup {
  name: string;
  deviceCode: string;
  at: string;
}

/** The sync files among `names`, newest first; the timestamp in the name sorts as text. */
function backupsNewestFirst(names: readonly string[]): Backup[] {
  return names
    .flatMap((name): Backup[] => {
      const parsed = parseSyncFileName(name);
      return parsed ? [{ name, ...parsed }] : [];
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Review I1 (Ahmed's rule): the copies to delete after an export, oldest first. Kept: the newest `keep` copies overall,
 * and the newest copy of every device code. Only copies of `currentDeviceCode` are ever deleted. After an export and a
 * wipe the exported ops leave the device on purpose and the next login registers a new device with a new code, so a
 * copy of another code may be the only one that holds that work. Within one code each export holds every op still
 * pending when it was made, so the newest copy of that code covers what its older copies hold. Files that are not sync
 * files are never touched.
 */
export function planPrune(names: readonly string[], currentDeviceCode: string, keep: number = BACKUPS_KEPT): string[] {
  const backups = backupsNewestFirst(names);
  const kept = new Set(backups.slice(0, Math.max(1, keep)).map((backup) => backup.name));
  const seenCodes = new Set<string>();
  for (const backup of backups) {
    if (seenCodes.has(backup.deviceCode)) continue;
    seenCodes.add(backup.deviceCode);
    kept.add(backup.name);
  }
  return backups
    .filter((backup) => backup.deviceCode === currentDeviceCode && !kept.has(backup.name))
    .map((backup) => backup.name)
    .reverse();
}

/** Review I1: a copy may be deleted by hand only when a newer copy of the same device code exists, which covers it. */
export function hasNewerCopy(names: readonly string[], name: string): boolean {
  const target = parseSyncFileName(name);
  if (!target) return false;
  return backupsNewestFirst(names).some((backup) => backup.deviceCode === target.deviceCode && backup.at > target.at);
}
