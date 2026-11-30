// Type-only entry: Metro always resolves backups.native.ts or backups.web.ts first.
import type { AbstractPowerSyncDatabase } from '@powersync/common';

/** Native keeps exported copies in the app documents directory; the web's copies are browser downloads. */
export declare const BACKUPS_SUPPORTED: boolean;
/** Sync file names, newest first by the time in the name, whatever the device code. */
export declare function listBackups(): Promise<string[]>;
export declare function shareBackup(name: string): Promise<void>;
/**
 * Only a copy this registration wrote, while a later one of the same device code is still on the device (controller
 * decision, Task 13 review), checked against the record and the directory; throws SyncFileError otherwise.
 */
export declare function deleteBackup(db: AbstractPowerSyncDatabase, name: string): Promise<void>;
/** Deletes what planPrune names among the copies this registration wrote; returns how many went. */
export declare function pruneBackups(db: AbstractPowerSyncDatabase): Promise<number>;
