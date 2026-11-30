import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { SyncFileError } from './errors';

/** The web's copies are browser downloads, outside the app: nothing to list, share or prune here. */
export const BACKUPS_SUPPORTED = false;

export async function listBackups(): Promise<string[]> {
  return [];
}

export async function shareBackup(_name: string): Promise<void> {
  throw new SyncFileError('syncFiles.notBackup');
}

export async function deleteBackup(_db: AbstractPowerSyncDatabase, _name: string): Promise<void> {
  throw new SyncFileError('syncFiles.notBackup');
}

export async function pruneBackups(_db: AbstractPowerSyncDatabase): Promise<number> {
  return 0;
}
