// Type-only entry: Metro always resolves backups.native.ts or backups.web.ts first.

/** Native keeps exported copies in the app documents directory; the web's copies are browser downloads. */
export declare const BACKUPS_SUPPORTED: boolean;
/** Sync file names, newest first by the time in the name, whatever the device code. */
export declare function listBackups(): Promise<string[]>;
export declare function shareBackup(name: string): Promise<void>;
/** Only when a newer copy of the same device code exists (review I1); throws SyncFileError otherwise. */
export declare function deleteBackup(name: string): Promise<void>;
/** Deletes what planPrune names for this device code; returns how many went. */
export declare function pruneBackups(currentDeviceCode: string): Promise<number>;
