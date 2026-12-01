/** The escrow keys a password login returns (A5, C2): the current one and, while the server's master key rotates, one per previous master, newest first (R-M6, D1). */
export interface EscrowKeys {
  current: string;
  previous: string[];
}

/** From a login refusal body (revoked without wipe, user disabled); null when it carries no escrow key. */
export function escrowKeysFrom(body: Record<string, unknown>): EscrowKeys | null {
  const current = body.dbKeyEscrowHex;
  if (typeof current !== 'string') return null;
  const previous = body.dbKeyEscrowPreviousHex;
  return { current, previous: Array.isArray(previous) ? previous.filter((key): key is string => typeof key === 'string') : [] };
}

/** The state of this device's escrow copy right after a password login, seen with the login's escrow key. */
export interface EscrowCopyState {
  exists: boolean;
  opensWithCurrent: boolean;
}

/**
 * Review N7 (R-M6, D1): whether the app writes the escrow copy with the escrow key of a password login that just finished.
 * An existing copy that does not open with it (it was wrapped under an older master) is wrapped again on every vault, so
 * devices.escrow_key_id stays true. A missing copy is written only where no PIN setup will write it (pinUnlocksKey false:
 * the desktop, from Task 13): the browser's setupPin writes its copy with this same login's key, and a copy written
 * earlier would leave an escrow-only profile behind when the tab closes before the PIN (the next boot would then ask
 * for the password, and another user would meet the erase prompt: M1b started fresh there).
 */
export function shouldWriteEscrowAfterLogin(copy: EscrowCopyState, pinUnlocksKey: boolean): boolean {
  if (copy.exists) return !copy.opensWithCurrent;
  return !pinUnlocksKey;
}

/** Tries the current key, then each previous one in order, and says whether an older one opened the copy, so the caller wraps it again. */
export function openEscrowCopy(keys: EscrowKeys, unlock: (keyHex: string) => string | null): { key: string; previous: boolean } | null {
  for (const [index, keyHex] of [keys.current, ...keys.previous].entries()) {
    const key = unlock(keyHex);
    if (key !== null) return { key, previous: index > 0 };
  }
  return null;
}
