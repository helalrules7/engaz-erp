import type { Language } from '@engaz/i18n';

// Type-only entry: Metro always resolves direction.native.ts or direction.web.ts first.

/** 'restarting': native is reloading to change the layout direction; render nothing more. */
export declare function applyDirection(language: Language): Promise<'ready' | 'restarting'>;
