import type { AbstractPowerSyncDatabase } from '@powersync/common';

// Type-only entry: Metro always resolves open.native.ts or open.web.ts first.
export declare function openDb(): Promise<AbstractPowerSyncDatabase>;
