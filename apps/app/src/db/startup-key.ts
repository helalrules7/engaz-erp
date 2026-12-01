import type { KeyVault } from './key';

/**
 * D2 (review I5): the key a start opens the database with, for a vault whose key is not behind the PIN (native, the
 * desktop). null: the keychain copy is gone or cannot be read (Windows after an administrator reset the account
 * password, a profile moved to another computer) while an escrow copy is left, so the password login reopens that same
 * database. Never a new key while such a copy exists; without one, an unreadable keychain still reaches the error screen.
 */
export async function startupKey(vault: Pick<KeyVault, 'loadKey' | 'createKey' | 'hasEscrowCopy'>): Promise<string | null> {
  let stored: string | null;
  try {
    stored = await vault.loadKey();
  } catch (cause) {
    if (vault.hasEscrowCopy()) return null;
    throw cause;
  }
  if (stored !== null) return stored;
  if (vault.hasEscrowCopy()) return null;
  return vault.createKey();
}
