// Type-only entry: Metro always resolves sync-file-copy.native.ts or sync-file-copy.web.ts first.

/**
 * Keeps a copy of an exported sync file where no wipe reaches it, before anything else happens to the file.
 * Native: the app documents directory. Web: the browser download is the copy.
 */
export declare function keepSyncFileCopy(name: string, content: string): Promise<void>;
