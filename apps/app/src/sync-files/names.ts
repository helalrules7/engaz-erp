import type { MessageKey } from '@engaz/i18n';

const NAME = /^engaz-sync-([DWM]\d{2,})-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.ezsync$/;

/** After every export, this many of the newest copies this registration wrote are kept; no other copy is ever pruned. */
export const BACKUPS_KEPT = 5;

/** Sorts by time and names the device; ':' and '.' are left out of the timestamp for file systems and share targets. */
export function syncFileName(deviceCode: string, at: Date): string {
  return `engaz-sync-${deviceCode}-${at.toISOString().replace(/[:.]/g, '-')}.ezsync`;
}

/** "2026-11-30T10-05-06-789Z" from a file name back to the time it holds; Invalid Date when it holds none. */
export function syncFileTime(at: string): Date {
  return new Date(at.replace(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1T$2:$3:$4.$5Z'));
}

/** Only a name this app writes: a real time that gives the same name back (no 30 February), and no path. */
export function parseSyncFileName(name: string): { deviceCode: string; at: string } | null {
  const match = NAME.exec(name);
  if (!match) return null;
  const [, deviceCode = '', at = ''] = match;
  const time = syncFileTime(at);
  return !Number.isNaN(time.getTime()) && syncFileName(deviceCode, time) === name ? { deviceCode, at } : null;
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Newest first by the time in the name, whatever the device code. Display order only: a device clock can be wrong. */
export function compareNewestFirst(a: string, b: string): number {
  const time = (name: string) => parseSyncFileName(name)?.at ?? '';
  return byText(time(b), time(a)) || byText(b, a);
}

/**
 * The sync files this registration wrote (`written`, its local-only record in write order, oldest first) that are
 * still in the directory (`present`), oldest first. A name written twice counts where it was written last.
 */
function ownCopies(written: readonly string[], present: readonly string[]): string[] {
  const onDevice = new Set(present);
  const seen = new Set<string>();
  const newestFirst: string[] = [];
  for (const name of [...written].reverse()) {
    if (seen.has(name) || !onDevice.has(name) || parseSyncFileName(name) === null) continue;
    seen.add(name);
    newestFirst.push(name);
  }
  return newestFirst.reverse();
}

/**
 * Controller decision (Task 13 review, Ahmed's rule I1): the copies to delete after an export, oldest first. Only copies
 * this registration wrote are candidates, and the newest `keep` of them by write order stay, so the fresh copy always
 * does. Every other file stays: a copy of an earlier registration or another device may be the only one that holds its
 * work, and neither its device code (codes repeat after a server restore or on another server) nor the time in its
 * name (clocks can be wrong) can tell. Within one registration each export holds every op still pending when it was
 * made, so a later copy covers what the earlier ones hold.
 */
export function planPrune(written: readonly string[], present: readonly string[], keep: number = BACKUPS_KEPT): string[] {
  const own = ownCopies(written, present);
  return own.slice(0, Math.max(0, own.length - Math.max(1, keep)));
}

/**
 * The delete by hand (controller decision): only for a copy this registration wrote, while a copy it wrote later with
 * the same device code is still on the device, which holds everything in this one that has not reached the server.
 */
export function hasNewerCopy(written: readonly string[], present: readonly string[], name: string): boolean {
  const own = ownCopies(written, present);
  const target = parseSyncFileName(name);
  const index = own.indexOf(name);
  if (!target || index < 0) return false;
  return own.slice(index + 1).some((later) => parseSyncFileName(later)?.deviceCode === target.deviceCode);
}

/** Why a delete by hand is refused, in the order the checks run: not a file here, not one this registration wrote, no later same-code copy. null: allowed. */
export function deleteRefusal(written: readonly string[], present: readonly string[], name: string): MessageKey | null {
  if (!present.includes(name)) return 'syncFiles.notBackup';
  if (!written.includes(name)) return 'syncFiles.notOwnCopy';
  if (!hasNewerCopy(written, present, name)) return 'syncFiles.lastOfDevice';
  return null;
}
