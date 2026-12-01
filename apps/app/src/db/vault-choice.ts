import { DesktopBridgeMissingError } from './desktop-errors';

export interface BridgeKeyState {
  keyStoreAvailable: boolean;
  hasStoredKey: boolean;
}

/** The key copies a profile already holds. */
export interface ProfileCopies {
  /** The browser vault's PIN or escrow copy: a desktop profile from before M1c. */
  browser: boolean;
  /** The desktop vault's own escrow copy (D2). */
  desktopEscrow: boolean;
}

/**
 * Which vault a window uses (spec 5.12, A16, D2). A key sealed in the keychain store, or the desktop's escrow copy,
 * always wins: if the keychain fails later, the password login reopens the same database (D2), never a new empty one.
 * A desktop profile from before M1c whose key the browser vault wrapped keeps it until its next wipe (local work is
 * never lost); key.web.ts chooses again after every wipe, so that profile moves to the keychain then (review m10).
 * With no bridge but a desktop escrow copy (a missing or failed preload) it throws: the browser vault cannot see that
 * copy, and boot would delete the database file (review I1). A real browser never holds that copy.
 * Otherwise the keychain when it is a real one, else the browser vault.
 */
export function chooseVault(bridge: BridgeKeyState | null, copies: ProfileCopies): 'desktop' | 'browser' {
  if (!bridge) {
    if (copies.desktopEscrow) throw new DesktopBridgeMissingError();
    return 'browser';
  }
  if (bridge.hasStoredKey || copies.desktopEscrow) return 'desktop';
  return bridge.keyStoreAvailable && !copies.browser ? 'desktop' : 'browser';
}
