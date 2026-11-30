// Type-only entry: Metro always resolves weak-device.native.ts or weak-device.web.ts first.

/** Decision D4: turn lite mode on by itself (spec 15: blur is heavy on Android and old devices). */
export declare function isWeakDevice(): boolean;
