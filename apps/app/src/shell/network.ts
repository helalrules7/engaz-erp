// Type-only entry: Metro always resolves network.native.ts or network.web.ts first.

/** Decision D11: whether the device has any network at all; null when the platform cannot tell. */
export declare function hasNetwork(): Promise<boolean | null>;
