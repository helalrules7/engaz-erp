import type { AbstractPowerSyncDatabase } from '@powersync/common';
import {
  ApiError,
  EngazConnector,
  NotSignedInError,
  PendingWorkError,
  checkRemoteWipe,
  completeLogin,
  createTokenManager,
  getLocalDevice,
  getSession,
  hasPin,
  normalizeApiUrl,
  setPin,
  unlockPinAfterPasswordLogin,
  verifyPin,
  wipeLocalData,
  type AuthFailure,
  type LoginResponse,
  type TokenManager,
} from '@engaz/data';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ask } from '../ask';
import { API_URL, DEVICE_KIND, POWERSYNC_URL } from '../config';
import { keyVault } from '../db/key';
import { openDb } from '../db/open';
import { startupKey } from '../db/startup-key';
import { t } from '../i18n/runtime';
import { saveSyncFile } from '../sync-files/export';
import { api } from './api';
import { clearForWipe, countPending } from './clear-for-wipe';
import { needsApprovalLimits } from './limits';
import { errorText, syncBlockText } from './messages';
import { escrowKeysFrom, openEscrowCopy, shouldWriteEscrowAfterLogin, type EscrowKeys } from './escrow';
import { syncBlockKindOf, type SyncBlockKind } from './sync-block';
import { LocalWorkKeptError, type AppState, type Phase } from './types';
import { isUploadRefusal } from './upload-refusal';
import { clearLocalData } from './wipe-flow';
import { covers, type WipeClearance } from './wipe-rules';

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ name: 'booting' });
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [tokens, setTokens] = useState<TokenManager | null>(null);
  const [blockKind, setBlockKind] = useState<SyncBlockKind | null>(null);
  const [uploadRefused, setUploadRefused] = useState<string | null>(null);
  const dbRef = useRef<AbstractPowerSyncDatabase | null>(null);
  /** Web: the database key between opening and protectWithPin (a fresh key, or the one the escrow copy gave back). */
  const pendingKey = useRef<string | null>(null);
  /** The key the open database was opened with (every vault); a password login makes the escrow copy open with its escrow key (D1). */
  const openKey = useRef<string | null>(null);
  const lastLogin = useRef<LoginResponse | null>(null);
  /** The live connector; null while sync is paused. A wipe that a late op refused reconnects with it. */
  const connectorRef = useRef<EngazConnector | null>(null);
  /** Bumped by every start and wipe, so a token manager, an unlock or a limits check of a replaced session can no longer act. */
  const generation = useRef(0);
  /** The wipe in progress: a later call joins it, unless it needs more than this one may do (see wipe). */
  const wiping = useRef<{ done: Promise<void>; clearance: WipeClearance } | null>(null);
  /** A10: the server said this owner's limits are not set. Nothing reaches the home screen until they are saved. */
  const limitsRequired = useRef(false);
  /** Native A5: the PIN locked out, so the password login asks for a new PIN instead of keeping the forgotten one. */
  const pinLockedOut = useRef(false);
  const booted = useRef(false);
  /** retryBoot is single-flight: a second press while it runs does nothing. */
  const retrying = useRef(false);

  async function openWith(key: string): Promise<AbstractPowerSyncDatabase> {
    // Decision C3: native opens a database made from M1c on with SQLCipher's raw-key form.
    const opened = await openDb(await keyVault.databaseKey(key), await keyVault.dbFilename());
    dbRef.current = opened;
    openKey.current = key;
    setDb(opened);
    return opened;
  }

  /**
   * C2: the escrow key from a password login reopens the web database that a PIN lockout closed. R-M6 + D1: a copy
   * wrapped before the master key rotated opens with a previous key and is wrapped again with the current one at once.
   */
  async function openWithEscrow(keys: EscrowKeys, deviceId: string): Promise<AbstractPowerSyncDatabase> {
    const opened = openEscrowCopy(keys, (hex) => keyVault.unlockWithEscrow(hex));
    if (!opened) throw new Error(t('state.escrowMismatch'));
    if (opened.previous) keyVault.rewrapEscrow(opened.key, { keyHex: keys.current, deviceId });
    pendingKey.current = opened.key;
    const reopened = await openWith(opened.key);
    // D2 (review I5): the desktop's keychain copy was lost or unreadable; the same key goes back into the keychain. Best
    // effort: without it the next start asks for the password again, and the database stays the same one.
    await keyVault.resealKey(opened.key).catch((cause: unknown) => console.warn('ENGAZ: the database key was not sealed into the keychain again', cause));
    return reopened;
  }

  async function boot(message?: string): Promise<void> {
    try {
      if (keyVault.pinUnlocksKey) {
        if (keyVault.hasProtectedKey()) {
          setPhase({ name: 'locked', message });
          return;
        }
        if (keyVault.hasEscrowCopy()) {
          // C2: the PIN copy is gone (5 wrong PINs); the database waits, closed, for a password login.
          setPhase({ name: 'login', message: message ?? t('state.loginToOpen') });
          return;
        }
        // No copy of the key left: that file can never be opened again, so start a new one.
        await keyVault.destroy();
        pendingKey.current = await keyVault.createKey();
        await openWith(pendingKey.current);
        setPhase({ name: 'login', message });
        return;
      }
      // D2 (review I5): a keychain copy that is gone or cannot be read, beside an escrow copy, waits for the password
      // login that reopens the same database: never a new key over it, and never the error screen.
      const key = await startupKey(keyVault);
      if (key === null) {
        setPhase({ name: 'login', message: message ?? t('state.keychainLost') });
        return;
      }
      const opened = await openWith(key);
      await afterOpen(opened, message, false);
    } catch (cause) {
      setPhase({ name: 'error', message: errorText(cause) });
    }
  }

  async function afterOpen(opened: AbstractPowerSyncDatabase, message: string | undefined, pinChecked: boolean): Promise<void> {
    const session = await getSession(opened);
    if (!session) {
      setPhase({ name: 'login', message });
      return;
    }
    if (!keyVault.pinUnlocksKey && !(await hasPin(opened))) {
      // The first login stopped before its PIN was saved.
      setPhase({ name: 'pin-setup' });
      return;
    }
    if (!pinChecked) {
      setPhase({ name: 'locked', message });
      // Reviews I3 + R2, native only: the web key sits behind the PIN, so a web wipe waits for the next password login.
      if (!keyVault.pinUnlocksKey) wipeIfRemotelyRevoked(opened);
      return;
    }
    if (normalizeApiUrl(session.apiUrl) !== normalizeApiUrl(API_URL)) {
      const pending = (await opened.getUploadQueueStats()).count;
      if (pending === 0) {
        await wipe(t('state.serverChanged'), { discardPending: false });
        return;
      }
      // Review I7: a server change never wipes pending work; the data belongs to the old server.
      setPhase({ name: 'blocked', message: t('state.serverChangedBlocked', { server: session.apiUrl, count: pending }) });
      return;
    }
    // M1b T11-m7: the checks above awaited the database; a wipe that started meanwhile, or a newer database, owns it now.
    if (wiping.current || dbRef.current !== opened) return;
    await start(opened);
  }

  /**
   * Reviews I3 + R2: a stolen phone wipes even if nobody unlocks it. One non-rotating status call beside the PIN screen;
   * it never holds the screen up and never spends the refresh token. Only the owner's revoke + wipe acts here.
   */
  function wipeIfRemotelyRevoked(opened: AbstractPowerSyncDatabase): void {
    checkRemoteWipe({ db: opened, api, apiUrl: API_URL })
      .then(async (revoked) => {
        // Only the database that was asked about: a wipe and a new login may have replaced it meanwhile.
        if (revoked && dbRef.current === opened) await wipe(t('state.revokedWiped'), { discardPending: true });
      })
      .catch((cause: unknown) => setPhase({ name: 'error', message: errorText(cause) }));
  }

  /** After start or a retry: the limits screen while the limits are (or were found) missing, otherwise home. */
  async function enterWork(opened: AbstractPowerSyncDatabase, manager: TokenManager, expected: number): Promise<void> {
    const check = await needsApprovalLimits(opened, manager);
    // Review R3: a wipe or a newer start happened while the server answered; that one owns the screen now.
    if (generation.current !== expected) return;
    if (check.required) limitsRequired.current = true;
    else if (check.error === undefined) limitsRequired.current = false; // set, or not the owner; an auth refusal keeps what we knew
    setPhase(limitsRequired.current ? { name: 'limits-setup', message: check.error } : { name: 'ready' });
  }

  /** Back to local work (resume, a login refused with a working PIN): never past the A10 screen while the limits are missing. */
  function backToWork(): void {
    setPhase(limitsRequired.current ? { name: 'limits-setup' } : { name: 'ready' });
  }

  async function checkApprovalLimits(): Promise<void> {
    const opened = dbRef.current;
    if (!opened || !tokens) {
      setPhase({ name: 'limits-setup', message: t('state.syncPausedLogin') });
      return;
    }
    await enterWork(opened, tokens, generation.current);
  }

  async function start(opened: AbstractPowerSyncDatabase, initial?: { accessToken: string; accessExpiresAt: string }): Promise<void> {
    const current = ++generation.current;
    let reported = false;
    const manager = createTokenManager({
      db: opened,
      api,
      onAuthFailure: (failure) => {
        // Idempotent: one reaction per session, none from a session a later login or wipe replaced.
        if (reported || current !== generation.current) return;
        reported = true;
        handleFailure(failure).catch((cause: unknown) => setPhase({ name: 'error', message: errorText(cause) }));
      },
    });
    if (initial) manager.setInitial(initial);
    setTokens(manager);
    setBlockKind(null);
    setUploadRefused(null);
    const connector = new EngazConnector({
      apiUrl: API_URL,
      powersyncUrl: POWERSYNC_URL,
      getToken: () => manager.getAccessToken(),
      // Final review M9: no device means nobody is signed in on this database; never send an empty id (400 forever).
      getDeviceId: async () => {
        const device = await getLocalDevice(opened);
        if (!device) throw new NotSignedInError('This installation has no registered device');
        return device.deviceId;
      },
      onApiError: (error) => {
        if (current !== generation.current) return;
        // Final review M9 + m7: the lamp shows a refusal that never heals by retrying, until an upload goes through.
        const handled = manager.handleApiError(error);
        if (isUploadRefusal(error.status, handled)) setUploadRefused(error.code);
      },
      onUploaded: () => {
        if (current === generation.current) setUploadRefused(null);
      },
    });
    connectorRef.current = connector;
    // Keeps retrying in the background while offline; never blocks the UI.
    opened.connect(connector).catch(() => undefined);
    await enterWork(opened, manager, current);
  }

  async function handleFailure(failure: AuthFailure): Promise<void> {
    if (failure.kind === 'device_revoked' && failure.wipe) {
      // A6: the owner's revoke + wipe is the one wipe that never asks, and the only one allowed to drop pending work
      // without an export: a stolen device must not keep the data.
      await wipe(t('state.revokedWiped'), { discardPending: true });
      return;
    }
    // Local work is never lost (expired session, revoked without wipe, disabled user, unknown device): data and upload
    // queue stay, local work goes on behind the PIN, and only sync waits. The next password login reuses this device.
    // device_unknown is never wiped here: the login screen's guarded wipe (export first) is its only way out (C1).
    connectorRef.current = null;
    setTokens(null);
    setBlockKind(syncBlockKindOf(failure));
    await dbRef.current?.disconnect();
  }

  /**
   * Single-flight. discardPending: only after an export and an explicit yes (clearForWipe), or for the owner's revoke +
   * wipe (A6). A later call joins the running wipe unless it may discard more: a running wipe that keeps pending work
   * (or only the exported ops) may still refuse, so the A6 revoke + wipe runs again after it instead of being dropped.
   */
  function wipe(message: string, clearance: WipeClearance): Promise<void> {
    const running = wiping.current;
    if (running && covers(running.clearance, clearance)) return running.done;
    const done = (running ? running.done.catch(() => undefined) : Promise.resolve()).then(() => runWipe(message, clearance));
    const entry = { done, clearance };
    wiping.current = entry;
    done
      .finally(() => {
        if (wiping.current === entry) wiping.current = null;
      })
      .catch(() => undefined);
    return done;
  }

  /** wipeLocalData disconnected sync before it failed; reconnect so queued work uploads. No-op while sync is paused (connectorRef null). */
  function reconnect(opened: AbstractPowerSyncDatabase): void {
    const connector = connectorRef.current;
    if (connector) opened.connect(connector).catch(() => undefined);
  }

  /** Drops everything the replaced session left (not the database key): its token manager, connector, banners and callbacks. */
  function resetSession(): void {
    generation.current += 1;
    connectorRef.current = null;
    dbRef.current = null;
    openKey.current = null;
    setDb(null);
    setTokens(null);
    setBlockKind(null);
    setUploadRefused(null);
  }

  async function runWipe(message: string, clearance: WipeClearance): Promise<void> {
    const current = dbRef.current;
    if (current) {
      // Final review I2: every decision after a failed wipe lives in clearLocalData (wipe-flow.ts) and is unit-tested.
      await clearLocalData(
        {
          wipeLocal: (granted) => wipeLocalData(current, granted),
          isPendingWork: (cause) => cause instanceof PendingWorkError,
          countPending: () => countPending(current),
          confirmForget: (cause) => ask(t('state.forgetTitle'), t('state.forgetBody', { reason: errorText(cause) }), t('state.forgetConfirm')),
          // M1b T11-m6: clearLocalData syncs again only while the session row is still there.
          hasSession: async () => (await getSession(current)) !== null,
          reconnect: async () => reconnect(current),
        },
        clearance,
      );
      setPhase({ name: 'booting' });
      await current.close().catch(() => undefined);
    }
    resetSession();
    pendingKey.current = null;
    lastLogin.current = null;
    pinLockedOut.current = false;
    limitsRequired.current = false;
    await keyVault.destroy();
    await boot(message);
  }

  async function login(identifier: string, password: string): Promise<void> {
    let opened = dbRef.current;
    // A7: a device left by M0 or by a half-finished login has no session; start clean. wipeLocalData refuses if work is pending.
    if (opened && (await getLocalDevice(opened)) && !(await getSession(opened))) await wipeLocalData(opened);
    // Web after a PIN lockout the database is closed; the escrow copy names the device to log in as (C2).
    const deviceId = opened ? (await getLocalDevice(opened))?.deviceId : (keyVault.escrowDeviceId() ?? undefined);
    let response: LoginResponse;
    try {
      response = await api.login(identifier, password, { kind: DEVICE_KIND, ...(deviceId ? { deviceId } : {}) });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code === 'device_revoked' && error.body.wipe === true) {
        await wipe(t('state.revokedWiped'), { discardPending: true });
        return;
      }
      if (error.code === 'device_revoked' || error.code === 'user_disabled') {
        // C3 + R-M4: revoked without wipe, or the account is disabled. The data stays: export it, then wipe to start clean.
        const wasOpen = opened !== null;
        const escrow = escrowKeysFrom(error.body);
        const escrowDevice = keyVault.escrowDeviceId();
        if (!opened && escrow && escrowDevice) opened = await openWithEscrow(escrow, escrowDevice);
        if (!opened) throw error;
        // A PIN that locked out does not count: the blocked screen (export, guarded wipe) is the way on, as on the web.
        const hasLocalPin = keyVault.pinUnlocksKey ? keyVault.hasProtectedKey() : !pinLockedOut.current && (await hasPin(opened));
        if (wasOpen && hasLocalPin) {
          // R-M8: the local PIN still works, so go back to the home screen with the banner; export and wipe live there.
          setBlockKind(error.code === 'device_revoked' ? 'revoked' : 'disabled');
          backToWork();
          return;
        }
        setPhase({ name: 'blocked', message: error.code === 'device_revoked' ? t('state.blocked.revoked') : t('state.blocked.disabled') });
        return;
      }
      if (error.code === 'device_unknown') {
        // C1 + A7: this installation holds another user's device (or one the server lost). The user-switch guard runs
        // here, before completeLogin could overwrite that device: count, export, then a second yes.
        const clearance = await clearForWipe(opened, t('state.otherDevice'));
        if (!clearance) throw new LocalWorkKeptError(await countPending(opened));
        await wipe(t('state.oldDataWiped'), clearance);
        return login(identifier, password);
      }
      throw error;
    }
    if (!opened) opened = await openWithEscrow({ current: response.dbKeyEscrowHex, previous: response.dbKeyEscrowPreviousHex ?? [] }, response.device.id);
    // A7: completeLogin replaces local_device and local_session. The server answers device_unknown for anyone else's
    // device (handled above); this check makes sure no other path overwrites a device that may hold pending work.
    const before = await getLocalDevice(opened);
    if (before && (before.deviceId !== response.device.id || before.userId !== response.user.id)) {
      throw new LocalWorkKeptError((await opened.getUploadQueueStats()).count);
    }
    // D1 (review I2, N7): from now on the escrow copy opens with this login's escrow key: wrapped again when it opened only
    // with an older master's key (every vault), and written when the device has none only where no PIN setup will write
    // it (the desktop, Task 13): the browser's setupPin writes its copy with this same key, and a copy written before the
    // PIN would leave an escrow-only profile if the tab closes first. Native keeps no copy: rewrapEscrow does nothing there.
    // Before completeLogin (Task 6 fix round 1): the server moves devices.escrow_key_id, which the old-key check reads, to
    // this login's master only when the device presents the refresh token completeLogin stores, so a stored login token
    // always means the copy was already wrapped again. It is safe because every escrow key the server hands out is derived
    // for response.device.id: a copy opens only with keys of its own device (here and in openWithEscrow). The device check
    // above is not what makes it safe.
    const keyNow = openKey.current;
    const copy = { exists: keyVault.hasEscrowCopy(), opensWithCurrent: keyVault.unlockWithEscrow(response.dbKeyEscrowHex) !== null };
    if (keyNow !== null && shouldWriteEscrowAfterLogin(copy, keyVault.pinUnlocksKey)) {
      keyVault.rewrapEscrow(keyNow, { keyHex: response.dbKeyEscrowHex, deviceId: response.device.id });
    }
    await completeLogin(opened, API_URL, response);
    if (!keyVault.pinUnlocksKey) await unlockPinAfterPasswordLogin(opened);
    lastLogin.current = response;
    const needsPin = keyVault.pinUnlocksKey ? !keyVault.hasProtectedKey() : pinLockedOut.current || !(await hasPin(opened));
    if (needsPin) {
      setPhase({ name: 'pin-setup' });
      return;
    }
    await start(opened, response);
  }

  async function setupPin(pin: string): Promise<void> {
    const opened = dbRef.current;
    // Review m9: the PIN screen shows these through errorText, so they come from the catalog, never raw English.
    if (!opened) throw new Error(t('state.dbNotOpen'));
    if (keyVault.pinUnlocksKey) {
      const key = pendingKey.current;
      const response = lastLogin.current;
      if (!key || !response) throw new Error(t('state.noKeyToProtect'));
      // A5 + C2: two copies, behind the PIN and behind this device's escrow key.
      await keyVault.protectWithPin(key, pin, { keyHex: response.dbKeyEscrowHex, deviceId: response.device.id });
      pendingKey.current = null;
    } else {
      // setPin resets the lock, so it runs only here: at first run or right after a password login (M1a Task 16 review).
      await setPin(opened, pin, keyVault.pinKdf);
      pinLockedOut.current = false;
    }
    await start(opened, lastLogin.current ?? undefined);
  }

  async function unlock(pin: string): Promise<void> {
    // Review R3: the pre-PIN check may wipe while the PIN is checked; then the login screen is up and stays up.
    const expected = generation.current;
    if (keyVault.pinUnlocksKey) {
      const result = await keyVault.unlockWithPin(pin);
      if (generation.current !== expected || wiping.current) return;
      if (!result.ok) {
        if (result.locked) {
          // A5 + C2 on the web: only the PIN copy goes. The escrow copy stays, so a password login reopens the same database.
          keyVault.dropPinCopy();
          setPhase({ name: 'login', message: t('state.pinLockedWeb') });
          return;
        }
        setPhase({ name: 'locked', message: t('state.pinWrong', { left: result.attemptsLeft }) });
        return;
      }
      const opened = await openWith(result.dbKeyHex);
      await afterOpen(opened, undefined, true);
      return;
    }
    const opened = dbRef.current;
    if (!opened) throw new Error(t('state.dbNotOpen'));
    const check = await verifyPin(opened, pin);
    // R3: also not while a wipe runs (it bumps generation only at its end); no sync may start on a database being wiped.
    if (generation.current !== expected || dbRef.current !== opened || wiping.current) return;
    if (check.ok) {
      await afterOpen(opened, undefined, true);
      return;
    }
    if (check.locked) {
      // A5 on native: an online password login unlocks the PIN again and asks for a new one; local data stays.
      pinLockedOut.current = true;
      setPhase({ name: 'login', message: t('state.pinLockedNative') });
      return;
    }
    setPhase({ name: 'locked', message: t('state.pinWrong', { left: check.attemptsLeft }) });
  }

  async function exportPendingWork(): Promise<number> {
    const opened = dbRef.current;
    if (!opened) throw new Error(t('state.dataLockedLoginFirst'));
    return saveSyncFile(opened);
  }

  async function signOut(): Promise<void> {
    const opened = dbRef.current;
    if (!opened) return;
    // A7 + local-work rule: with work pending, export first and wipe only after an explicit yes.
    const clearance = await clearForWipe(opened, t('state.signOutWipes'));
    if (!clearance) return;
    const [device, session] = await Promise.all([getLocalDevice(opened), getSession(opened)]);
    // Wipe first: an op written meanwhile refuses the wipe, and the device must stay signed in to upload it.
    await wipe(t('state.signedOut'), clearance);
    // Retires the device on the server (A7). Best effort: the local data and key are already gone.
    if (device && session) api.logout(session.refreshToken, device.deviceId).catch(() => undefined);
  }

  async function wipeDevice(): Promise<void> {
    const clearance = await clearForWipe(dbRef.current, t('state.wipeDevice'));
    if (!clearance) return;
    await wipe(t('state.deviceWiped'), clearance);
  }

  /** Final review M2: close what may be half open, then boot again. */
  async function retryBoot(): Promise<void> {
    if (retrying.current) return;
    retrying.current = true;
    try {
      const current = dbRef.current;
      resetSession();
      setPhase({ name: 'booting' });
      await current?.close().catch(() => undefined);
      await boot();
    } finally {
      retrying.current = false;
    }
  }

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one boot per app start (the booted guard); boot must not rerun on a render.
  }, []);

  const value: AppState = {
    phase,
    db,
    tokens,
    syncBlock: blockKind === null ? null : syncBlockText(blockKind),
    syncBlockKind: blockKind,
    uploadRefused,
    canResume: blockKind !== null && db !== null,
    login,
    setupPin,
    unlock,
    approvalLimitsSaved: () => {
      limitsRequired.current = false;
      setPhase({ name: 'ready' });
    },
    checkApprovalLimits,
    reauthenticate: () => setPhase({ name: 'login', message: blockKind === null ? undefined : syncBlockText(blockKind) }),
    resume: backToWork,
    exportPendingWork,
    signOut,
    wipe: wipeDevice,
    retryBoot,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
