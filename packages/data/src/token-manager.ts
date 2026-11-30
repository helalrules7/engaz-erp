import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ApiError, type ApiClient } from './api-client';
import { requireLocalDevice } from './device';
import { applyRefresh, getSession, NotSignedInError } from './session';

/** device_unknown: the server no longer knows this device (another user's device, or a server restored from backup, C1). */
export type AuthFailure = { kind: 'device_revoked'; wipe: boolean } | { kind: 'signed_out'; reason: string } | { kind: 'device_unknown' };

/** Runs fn while no other tab of this origin runs it (review I4). */
export interface RefreshLock {
  run<T>(fn: () => Promise<T>): Promise<T>;
}

interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

/**
 * One refresh at a time inside one process. Not used by the app since M1b: the pre-PIN wipe check no longer refreshes
 * (review R2), and only one token manager is live per session. Kept for the day a second refresher joins a process.
 */
export function createSerialLock(): RefreshLock {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    run<T>(fn: () => Promise<T>): Promise<T> {
      const next = tail.then(fn);
      tail = next.catch(() => undefined);
      return next;
    },
  };
}

/** navigator.locks on the web (several tabs share one database); none on native, where one process owns the database. */
function webRefreshLock(): RefreshLock | null {
  const locks = (globalThis as { navigator?: { locks?: LockManagerLike } }).navigator?.locks;
  return locks ? { run: <T>(fn: () => Promise<T>): Promise<T> => locks.request<T>('engaz-refresh', fn) } : null;
}

export interface TokenManager {
  /**
   * A valid access token; refreshes (once, for all concurrent callers) when less than a minute is left.
   * After an auth failure was reported, rejects with the same error without asking the server, until setInitial.
   */
  getAccessToken(): Promise<string>;
  /** Starts from the tokens of a fresh login, and clears a latched auth failure. */
  setInitial(tokens: { accessToken: string; accessExpiresAt: string }): void;
  /** Reacts to an API refusal; returns true when it was an auth failure the app must act on (and latches it). */
  handleApiError(error: unknown): boolean;
}

export interface TokenManagerOptions {
  db: AbstractPowerSyncDatabase;
  api: ApiClient;
  onAuthFailure: (failure: AuthFailure) => void;
  now?: () => number;
  /** Defaults to navigator.locks where it exists. */
  lock?: RefreshLock;
}

const REFRESH_MARGIN_MS = 60_000;

export function createTokenManager(options: TokenManagerOptions): TokenManager {
  const now = options.now ?? Date.now;
  let access: { token: string; expiresAt: number } | null = null;
  let inflight: Promise<string> | null = null;
  /** The error behind a reported auth failure: getAccessToken rejects with it, locally, until setInitial. */
  let latched: { error: unknown } | null = null;

  const lock = options.lock ?? webRefreshLock();

  function report(failure: AuthFailure, error: unknown): true {
    latched = { error };
    options.onAuthFailure(failure);
    return true;
  }

  function handleApiError(error: unknown): boolean {
    if (!(error instanceof ApiError)) return false; // offline or a server fault: keep working, retry later
    if (error.status === 403 && error.code === 'device_revoked') return report({ kind: 'device_revoked', wipe: error.body.wipe === true }, error);
    if (error.status === 403 && error.code === 'device_not_found') return report({ kind: 'device_unknown' }, error);
    if ((error.status === 403 && error.code === 'user_disabled') || (error.status === 401 && error.code === 'invalid_refresh')) {
      return report({ kind: 'signed_out', reason: error.code }, error);
    }
    return false;
  }

  /** Reads the session inside the lock, so a token another tab just rotated is the one sent. */
  function refreshNow(): Promise<string> {
    return lock ? lock.run(refreshOnce) : refreshOnce();
  }

  async function refreshOnce(): Promise<string> {
    const [device, session] = await Promise.all([requireLocalDevice(options.db), getSession(options.db)]);
    if (!session) {
      const error = new NotSignedInError('No session to refresh');
      report({ kind: 'signed_out', reason: 'no_session' }, error);
      throw error;
    }
    try {
      const response = await options.api.refresh(session.refreshToken, device.deviceId);
      await applyRefresh(options.db, response);
      access = { token: response.accessToken, expiresAt: Date.parse(response.accessExpiresAt) };
      return response.accessToken;
    } catch (error) {
      handleApiError(error);
      throw error;
    }
  }

  return {
    setInitial(tokens) {
      latched = null;
      access = { token: tokens.accessToken, expiresAt: Date.parse(tokens.accessExpiresAt) };
    },
    async getAccessToken() {
      if (latched) throw latched.error;
      if (access && access.expiresAt - now() > REFRESH_MARGIN_MS) return access.token;
      inflight ??= refreshNow().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    handleApiError,
  };
}
