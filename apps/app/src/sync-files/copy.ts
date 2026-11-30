// Type-only entry: Metro always resolves copy.native.ts or copy.web.ts first.

/**
 * Keeps a copy of an exported sync file where no wipe reaches it, before anything else happens to the file.
 * Native: the app documents directory, and returns its uri for sharing. Web: the browser download; returns null.
 */
export declare function keepSyncFileCopy(name: string, content: string): Promise<string | null>;
