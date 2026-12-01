import type { PinKdfParams, UnwrapResult } from '@engaz/data';

export interface KeyVault {
  /** Web: the PIN unwraps the database key, so the database opens only after the PIN. Native: false. */
  readonly pinUnlocksKey: boolean;
  /** The argon2id parameters for a new PIN on this platform (see key.native.ts for why native differs). */
  readonly pinKdf: PinKdfParams;
  /** Native: the stored key or null. Web: always null, the raw key is never stored. */
  loadKey(): Promise<string | null>;
  /** A new random key. Native stores it at once; web keeps it in memory until protectWithPin. */
  createKey(): Promise<string>;
  /** Decision C3: the form the database opens with. Native: x'<hex>' for a key made from M1c on, else the hex text. Web: the key. */
  databaseKey(key: string): Promise<string>;
  /**
   * Web (A5, A16, C2): stores two wrapped copies of the key, one behind the PIN and one behind the device escrow key
   * from the password login, so a forgotten PIN never loses the database. Native: nothing to do.
   */
  protectWithPin(key: string, pin: string, escrow: { keyHex: string; deviceId: string } | null): Promise<void>;
  /** Web: the attempt is counted in storage before the slow derive, so closing the tab mid-check cannot reset it. */
  unlockWithPin(pin: string): Promise<UnwrapResult>;
  /** Web, after 5 wrong PINs: drops only the PIN copy; the escrow copy waits for the next password login (C2). */
  dropPinCopy(): void;
  /** Web: the key from the escrow copy, or null when there is none or this escrow key does not open it. */
  unlockWithEscrow(escrowKeyHex: string): string | null;
  /**
   * Web (R-M6, D1): writes the escrow copy with this escrow key, over any older one: a new device's first copy, or a
   * copy that opened only with an older master's key. Native: nothing to do (no escrow copy).
   */
  rewrapEscrow(key: string, escrow: { keyHex: string; deviceId: string }): void;
  /**
   * Desktop (D2, review I5): after the escrow copy reopened the database because the keychain copy was gone or could
   * not be read, seals the same key into the OS keychain again. Web and native: nothing to do.
   */
  resealKey(key: string): Promise<void>;
  /** Web: the device the escrow copy belongs to; the password login sends it so the server returns its escrow key. */
  escrowDeviceId(): string | null;
  hasProtectedKey(): boolean;
  hasEscrowCopy(): boolean;
  /** Forgets the key and switches to a new file name (A6), and deletes the old database file (web since M1a, native since M1c, review R-M10). */
  destroy(): Promise<void>;
  dbFilename(): Promise<string>;
}

// Type-only entry: Metro always resolves key.native.ts or key.web.ts first.
export declare const keyVault: KeyVault;
