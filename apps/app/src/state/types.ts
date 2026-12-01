import type { AbstractPowerSyncDatabase } from '@powersync/common';
import type { TokenManager } from '@engaz/data';
import type { SyncBlockKind } from './sync-block';

export type Phase =
  | { name: 'booting' }
  | { name: 'login'; message?: string }
  | { name: 'pin-setup' }
  | { name: 'locked'; message?: string }
  /** message: why the server could not say whether the limits are set (busy, offline); the screen offers a retry. */
  | { name: 'limits-setup'; message?: string }
  | { name: 'ready' }
  | { name: 'blocked'; message: string }
  | { name: 'error'; message: string };

/** Login stopped because this installation still holds work that never reached the server (local-work rule, C1). */
export class LocalWorkKeptError extends Error {
  override name = 'LocalWorkKeptError';

  /** null: the web database is locked, so nobody can count what is inside. */
  constructor(readonly pending: number | null) {
    super(pending === null ? 'The locked local data was kept' : `${pending} pending operations were kept`);
  }
}

export interface AppState {
  phase: Phase;
  db: AbstractPowerSyncDatabase | null;
  tokens: TokenManager | null;
  /** Why sync is paused while local work goes on behind the PIN (expired session, revoked device, disabled user, unknown device). */
  syncBlock: string | null;
  /** The same reason as a kind (M1b re-review): decides whether the password login is offered. */
  syncBlockKind: SyncBlockKind | null;
  /** Final review M9: the code of the last upload the server refused with a 4xx the app cannot fix; null after an accepted upload. */
  uploadRefused: string | null;
  /** The database is open and only sync is paused, so the login screen may go back to local work. */
  canResume: boolean;
  login(identifier: string, password: string): Promise<void>;
  setupPin(pin: string): Promise<void>;
  unlock(pin: string): Promise<void>;
  /** A10: leaves the owner's mandatory first-run screen once the server saved the limits. */
  approvalLimitsSaved(): void;
  /** A10: asks the server again whether the limits are set, after it was busy or unreachable. */
  checkApprovalLimits(): Promise<void>;
  /** To the password screen to resume sync; the database stays open. */
  reauthenticate(): void;
  /** Back from the password screen to local work, with sync still paused; an owner without limits goes back to A10. */
  resume(): void;
  /** Writes the pending ops to a sync file (spec 5.11) and returns how many there were. */
  exportPendingWork(): Promise<number>;
  signOut(): Promise<void>;
  wipe(): Promise<void>;
  /** Final review M2: boot again after a failure that may pass (keystore not ready after a reboot, a web DB lock held by another tab). */
  retryBoot(): Promise<void>;
}
