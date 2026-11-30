// Type-only entry: Metro always resolves pick-logo.native.ts or pick-logo.web.ts first.
export { LogoReadError, LogoTooLargeError } from './logo-error';

/** Decision D12: the logo is picked on the web and the desktop; phones only show it. */
export declare const LOGO_PICK_SUPPORTED: boolean;
/** A PNG, JPEG or WebP data URL within COMPANY_LOGO_MAX_CHARS; null when the dialog closed. Throws LogoTooLargeError. */
export declare function pickLogo(): Promise<string | null>;
