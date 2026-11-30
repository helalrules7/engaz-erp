// Type-only entry: Metro always resolves pick.native.ts or pick.web.ts first.

/**
 * Decision D15 (changed by Ahmed): importing works on the web, the desktop and the phone. null: the picker was closed
 * without a file. Throws SyncFileError for a file larger than any sync file, or one the device could not read.
 */
export declare function pickSyncFile(): Promise<{ name: string; text: string } | null>;
