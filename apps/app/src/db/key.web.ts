import { desktopBridge } from './desktop-bridge';
import type { KeyVault } from './key';
import { browserVault } from './key.browser';
import { createDesktopVault, hasDesktopEscrowCopy } from './key.desktop';
import { chooseVault } from './vault-choice';

const bridge = desktopBridge();
let chosen: KeyVault | null = null;

/** Web and desktop share this bundle: the desktop app gets the keychain vault, a browser the PIN-wrapped one (A16). */
function vault(): KeyVault {
  if (chosen === null) {
    const copies = { browser: browserVault.hasProtectedKey() || browserVault.hasEscrowCopy(), desktopEscrow: hasDesktopEscrowCopy() };
    const choice = chooseVault(bridge, copies);
    chosen = bridge && choice === 'desktop' ? createDesktopVault(bridge) : browserVault;
  }
  return chosen;
}

/**
 * The vault is chosen when first used, and again after every wipe (review m10): a desktop profile from before M1c
 * keeps the browser vault until its first wipe, then moves to the keychain, with no window reload.
 */
export const keyVault: KeyVault = {
  get pinUnlocksKey() {
    return vault().pinUnlocksKey;
  },
  get pinKdf() {
    return vault().pinKdf;
  },
  loadKey: () => vault().loadKey(),
  createKey: () => vault().createKey(),
  databaseKey: (key) => vault().databaseKey(key),
  protectWithPin: (key, pin, escrow) => vault().protectWithPin(key, pin, escrow),
  unlockWithPin: (pin) => vault().unlockWithPin(pin),
  dropPinCopy: () => vault().dropPinCopy(),
  unlockWithEscrow: (escrowKeyHex) => vault().unlockWithEscrow(escrowKeyHex),
  rewrapEscrow: (key, escrow) => vault().rewrapEscrow(key, escrow),
  resealKey: (key) => vault().resealKey(key),
  escrowDeviceId: () => vault().escrowDeviceId(),
  hasProtectedKey: () => vault().hasProtectedKey(),
  hasEscrowCopy: () => vault().hasEscrowCopy(),
  async destroy() {
    await vault().destroy();
    chosen = null;
  },
  dbFilename: () => vault().dbFilename(),
};
