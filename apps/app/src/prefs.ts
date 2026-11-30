// Type-only entry: Metro always resolves prefs.native.ts or prefs.web.ts first.

/**
 * UI preferences of this installation. Not secrets; they outlive any wipe of the local data. directionRestart: '1'
 * while a reload for the layout direction is in flight (native only, review m8).
 */
export type PrefKey = 'language' | 'theme' | 'lite' | 'sidebar' | 'directionRestart';

export declare function readPref(key: PrefKey): Promise<string | null>;
export declare function writePref(key: PrefKey, value: string): Promise<void>;
