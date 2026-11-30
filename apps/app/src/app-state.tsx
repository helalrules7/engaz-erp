import type { AbstractPowerSyncDatabase } from '@powersync/common';
import {
  ApiError,
  EngazConnector,
  PendingWorkError,
  buildSyncFile,
  completeLogin,
  createApiClient,
  createTokenManager,
  getLocalDevice,
  getLocalPrincipal,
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
import { Alert, Platform, Share } from 'react-native';
import { API_URL, DEVICE_KIND, POWERSYNC_URL } from './config';
import { keyVault } from './db/key';
import { openDb } from './db/open';

export type Phase =
  | { name: 'booting' }
  | { name: 'login'; message?: string }
  | { name: 'pin-setup' }
  | { name: 'locked'; message?: string }
  | { name: 'limits-setup' }
  | { name: 'ready' }
  | { name: 'blocked'; message: string }
  | { name: 'error'; message: string };

export const api = createApiClient(API_URL);

/** Login stopped because this installation still holds work that never reached the server (local-work rule, C1). */
export class LocalWorkKeptError extends Error {
  override name = 'LocalWorkKeptError';

  /** null: the web database is locked, so nobody can count what is inside. */
  constructor(readonly pending: number | null) {
    super(pending === null ? 'The locked local data was kept' : `${pending} pending operations were kept`);
  }
}

interface AppState {
  phase: Phase;
  db: AbstractPowerSyncDatabase | null;
  tokens: TokenManager | null;
  /** Why sync is paused while local work goes on behind the PIN (expired session, revoked device, disabled user, unknown device). */
  syncBlock: string | null;
  /** The database is open and only sync is paused, so the login screen may go back to local work. */
  canResume: boolean;
  login(identifier: string, password: string): Promise<void>;
  setupPin(pin: string): Promise<void>;
  unlock(pin: string): Promise<void>;
  /** A10: leaves the owner's mandatory first-run screen once the server saved the limits. */
  approvalLimitsSaved(): void;
  /** To the password screen to resume sync; the database stays open. */
  reauthenticate(): void;
  /** Back from the password screen to local work, with sync still paused. */
  resume(): void;
  /** Writes the pending ops to a sync file (spec 5.11) and returns how many there were. */
  exportPendingWork(): Promise<number>;
  signOut(): Promise<void>;
  wipe(): Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}

/** 429 and 503 carry Retry-After (Task 15): say when to try again. */
export function retryAfterText(cause: ApiError): string {
  return cause.retryAfterSeconds === undefined ? 'حاول تاني بعد شوية' : `حاول تاني بعد ${cause.retryAfterSeconds} ثانية`;
}

export function errorText(cause: unknown): string {
  if (cause instanceof ApiError && (cause.status === 429 || cause.status === 503)) return `السيرفر مشغول. ${retryAfterText(cause)}`;
  if (cause instanceof PendingWorkError) return `على الجهاز ده ${cause.pending} عملية ماترفعتش. صدّرها في ملف مزامنة الأول`;
  return cause instanceof Error ? cause.message : String(cause);
}

function ask(title: string, message: string, confirmLabel: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'إلغاء', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** Spec 5.11: the pending ops as one encrypted `.ezsync` file: a download on the web, the share sheet on the phone. */
async function saveSyncFile(opened: AbstractPowerSyncDatabase): Promise<number> {
  const pending = (await opened.getUploadQueueStats()).count;
  const file = await buildSyncFile(opened);
  const name = `engaz-${new Date().toISOString().slice(0, 10)}.ezsync`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([file], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return pending;
  }
  // M1a: the system share sheet (WhatsApp, e-mail, Files). A file picker comes with the real screens in M1b.
  const result = await Share.share({ title: name, message: file });
  if (result.action !== Share.sharedAction) throw new Error('ملف المزامنة ماتبعتش');
  return pending;
}

/** How a cleared wipe may treat the upload queue. */
interface WipeClearance {
  discardPending: boolean;
}

/**
 * The binding rule "local work is never lost": every wipe except the owner's revoke + wipe (A6) comes through here.
 * Nothing pending: go ahead, but the wipe still refuses an op written after this count (PendingWorkError). Work
 * pending: export a sync file first, then a second, explicit yes; only then may the wipe discard the queue. A locked
 * web database (nothing can be counted): only an explicit choice after a warning that unuploaded work will be lost.
 * null: keep everything.
 */
async function clearForWipe(opened: AbstractPowerSyncDatabase | null, why: string): Promise<WipeClearance | null> {
  if (!opened) {
    const confirmed = await ask(
      'البيانات مقفولة',
      `${why}\nالبيانات اللي على المتصفح ده مقفولة، ومش هينفع نعرف فيها شغل ماترفعش ولا لأ. لو مسحتها، أي شغل ماترفعش هيضيع نهائي.`,
      'امسح نهائي',
    );
    return confirmed ? { discardPending: false } : null;
  }
  const pending = (await opened.getUploadQueueStats()).count;
  if (pending === 0) return { discardPending: false };
  const exportFirst = await ask('فيه شغل ماترفعش', `${why}\nعلى الجهاز ده ${pending} عملية لسه ماوصلتش للسيرفر. لازم تصدّرها في ملف مزامنة الأول.`, 'تصدير ملف المزامنة');
  if (!exportFirst) return null;
  await saveSyncFile(opened);
  const confirmed = await ask('اتصدّر الملف', `اتصدّر ملف فيه ${pending} عملية. ابعته للمحاسب يستورده. تمسح بيانات الجهاز دلوقتي؟`, 'امسح');
  return confirmed ? { discardPending: true } : null;
}

const KEPT = 'شغلك المحلي محفوظ على الجهاز.';

/** What the home screen says while sync waits; local work goes on (local-work rule). */
function syncBlockText(failure: AuthFailure): string {
  switch (failure.kind) {
    case 'device_revoked':
      return `الجهاز ده اتلغى من الإدارة. ${KEPT} صدّر ملف مزامنة وابعته للمحاسب.`;
    case 'device_unknown':
      return `السيرفر مش عارف الجهاز ده. ${KEPT} صدّر ملف مزامنة وابعته للمحاسب.`;
    case 'signed_out':
      return failure.reason === 'user_disabled'
        ? `الحساب ده اتوقف. ${KEPT} صدّر ملف مزامنة وابعته للمحاسب.`
        : `الجلسة خلصت. ${KEPT} سجّل دخول بالباسورد عشان المزامنة ترجع.`;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ name: 'booting' });
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [tokens, setTokens] = useState<TokenManager | null>(null);
  const [syncBlock, setSyncBlock] = useState<string | null>(null);
  const dbRef = useRef<AbstractPowerSyncDatabase | null>(null);
  /** Web: the database key between opening and protectWithPin (a fresh key, or the one the escrow copy gave back). */
  const pendingKey = useRef<string | null>(null);
  const lastLogin = useRef<LoginResponse | null>(null);
  /** The live connector; null while sync is paused. A wipe that a late op refused reconnects with it. */
  const connectorRef = useRef<EngazConnector | null>(null);
  /** Bumped by every start and wipe, so a token manager of a replaced session can no longer act. */
  const generation = useRef(0);
  /** A wipe in progress: a second auth failure waits for it instead of wiping twice. */
  const wiping = useRef<Promise<void> | null>(null);
  /** Native A5: the PIN locked out, so the password login asks for a new PIN instead of keeping the forgotten one. */
  const pinLockedOut = useRef(false);
  const booted = useRef(false);

  async function openWith(key: string): Promise<AbstractPowerSyncDatabase> {
    const opened = await openDb(key, await keyVault.dbFilename());
    dbRef.current = opened;
    setDb(opened);
    return opened;
  }

  /** C2: the escrow key from a password login reopens the web database that a PIN lockout closed. */
  async function openWithEscrow(escrowKeyHex: string): Promise<AbstractPowerSyncDatabase> {
    const key = keyVault.unlockWithEscrow(escrowKeyHex);
    if (!key) throw new Error('مفتاح الاسترجاع مش مطابق للبيانات اللي على المتصفح ده');
    pendingKey.current = key;
    return openWith(key);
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
          setPhase({ name: 'login', message: message ?? 'سجّل دخول بالباسورد عشان تفتح بياناتك' });
          return;
        }
        // No copy of the key left: that file can never be opened again, so start a new one.
        await keyVault.destroy();
        pendingKey.current = await keyVault.createKey();
        await openWith(pendingKey.current);
        setPhase({ name: 'login', message });
        return;
      }
      const opened = await openWith((await keyVault.loadKey()) ?? (await keyVault.createKey()));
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
      return;
    }
    if (normalizeApiUrl(session.apiUrl) !== normalizeApiUrl(API_URL)) {
      const pending = (await opened.getUploadQueueStats()).count;
      if (pending === 0) {
        await wipe('السيرفر اتغير، سجّل دخول تاني', false);
        return;
      }
      // Review I7: a server change never wipes pending work; the data belongs to the old server.
      setPhase({
        name: 'blocked',
        message: `البيانات دي بتاعة السيرفر ${session.apiUrl}، وفيها ${pending} عملية ماوصلتلوش. صدّرها في ملف مزامنة وابعته للمحاسب، وبعدين امسح بيانات الجهاز.`,
      });
      return;
    }
    await start(opened);
  }

  /** A10: the owner sets the role limits before any other screen, once per company. */
  async function needsApprovalLimits(opened: AbstractPowerSyncDatabase, manager: TokenManager): Promise<boolean> {
    const principal = await getLocalPrincipal(opened);
    if (principal.role !== 'owner') return false;
    const local = await opened.getOptional<{ set_at: string | null }>('SELECT approval_limits_set_at AS set_at FROM companies WHERE id = ?', [principal.companyId]);
    if (local?.set_at) return false;
    try {
      return !(await api.getApprovalLimits(await manager.getAccessToken())).configured;
    } catch (cause) {
      // An auth refusal (expired session, revoked device) is not "offline": go to the home screen with the sync banner,
      // and the screen comes back after the password login runs start() again (review R-M3).
      // Offline before the company row arrived: still ask. Saving waits for the network.
      return !(cause instanceof ApiError);
    }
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
    setSyncBlock(null);
    const connector = new EngazConnector({
      apiUrl: API_URL,
      powersyncUrl: POWERSYNC_URL,
      getToken: () => manager.getAccessToken(),
      getDeviceId: async () => (await getLocalDevice(opened))?.deviceId ?? '',
      onApiError: (error) => {
        manager.handleApiError(error);
      },
    });
    connectorRef.current = connector;
    // Keeps retrying in the background while offline; never blocks the UI.
    opened.connect(connector).catch(() => undefined);
    setPhase((await needsApprovalLimits(opened, manager)) ? { name: 'limits-setup' } : { name: 'ready' });
  }

  async function handleFailure(failure: AuthFailure): Promise<void> {
    if (failure.kind === 'device_revoked' && failure.wipe) {
      // A6: the owner's revoke + wipe is the one wipe that never asks, and the only one allowed to drop pending work
      // without an export: a stolen device must not keep the data.
      await wipe('الجهاز اتلغى من الإدارة واتمسح', true);
      return;
    }
    // Local work is never lost (expired session, revoked without wipe, disabled user, unknown device): data and upload
    // queue stay, local work goes on behind the PIN, and only sync waits. The next password login reuses this device.
    // device_unknown is never wiped here: the login screen's guarded wipe (export first) is its only way out (C1).
    connectorRef.current = null;
    setTokens(null);
    setSyncBlock(syncBlockText(failure));
    await dbRef.current?.disconnect();
  }

  /** discardPending: only after an export and an explicit yes (clearForWipe), or for the owner's revoke + wipe (A6). */
  function wipe(message: string, discardPending: boolean): Promise<void> {
    wiping.current ??= runWipe(message, discardPending).finally(() => {
      wiping.current = null;
    });
    return wiping.current;
  }

  async function runWipe(message: string, discardPending: boolean): Promise<void> {
    const current = dbRef.current;
    if (current) {
      try {
        await wipeLocalData(current, { discardPending });
      } catch (cause) {
        if (cause instanceof PendingWorkError) {
          // Local work is never lost: the wipe stops and the key stays. A late refusal leaves sync disconnected, so
          // reconnect: the new op uploads, or the user exports it from the message this error shows.
          const connector = connectorRef.current;
          if (connector) current.connect(connector).catch(() => undefined);
          throw cause;
        }
        // Any other failure: the key goes below, so the old file can never be read again (A6).
      }
      setPhase({ name: 'booting' });
      await current.close().catch(() => undefined);
    }
    generation.current += 1;
    connectorRef.current = null;
    dbRef.current = null;
    setDb(null);
    setTokens(null);
    setSyncBlock(null);
    pendingKey.current = null;
    lastLogin.current = null;
    pinLockedOut.current = false;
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
        await wipe('الجهاز اتلغى من الإدارة واتمسح', true);
        return;
      }
      if (error.code === 'device_revoked' || error.code === 'user_disabled') {
        // C3 + R-M4: revoked without wipe, or the account is disabled. The data stays: export it, then wipe to start clean.
        const wasOpen = opened !== null;
        if (!opened && typeof error.body.dbKeyEscrowHex === 'string') opened = await openWithEscrow(error.body.dbKeyEscrowHex);
        if (!opened) throw error;
        // A PIN that locked out does not count: the blocked screen (export, guarded wipe) is the way on, as on the web.
        const hasLocalPin = keyVault.pinUnlocksKey ? keyVault.hasProtectedKey() : !pinLockedOut.current && (await hasPin(opened));
        if (wasOpen && hasLocalPin) {
          // R-M8: the local PIN still works, so go back to the home screen with the banner; export and wipe live there.
          setSyncBlock(syncBlockText(error.code === 'device_revoked' ? { kind: 'device_revoked', wipe: false } : { kind: 'signed_out', reason: 'user_disabled' }));
          setPhase({ name: 'ready' });
          return;
        }
        setPhase({
          name: 'blocked',
          message:
            error.code === 'device_revoked'
              ? 'الجهاز ده اتلغى من الإدارة وبياناته لسه عليه. صدّر الشغل اللي ماترفعش في ملف مزامنة وابعته للمحاسب، وبعدين امسح بيانات الجهاز عشان تسجّل كجهاز جديد.'
              : 'الحساب ده اتوقف وبيانات الجهاز لسه عليه. صدّر الشغل اللي ماترفعش في ملف مزامنة وابعته للمحاسب، وبعدين امسح بيانات الجهاز.',
        });
        return;
      }
      if (error.code === 'device_unknown') {
        // C1 + A7: this installation holds another user's device (or one the server lost). The user-switch guard runs
        // here, before completeLogin could overwrite that device: count, export, then a second yes.
        const clearance = await clearForWipe(opened, 'الجهاز ده عليه بيانات جهاز مش بتاعك.');
        if (!clearance) throw new LocalWorkKeptError(opened ? (await opened.getUploadQueueStats()).count : null);
        await wipe('اتمسحت بيانات الجهاز القديمة', clearance.discardPending);
        return login(identifier, password);
      }
      throw error;
    }
    if (!opened) opened = await openWithEscrow(response.dbKeyEscrowHex);
    // A7: completeLogin replaces local_device and local_session. The server answers device_unknown for anyone else's
    // device (handled above); this check makes sure no other path overwrites a device that may hold pending work.
    const before = await getLocalDevice(opened);
    if (before && (before.deviceId !== response.device.id || before.userId !== response.user.id)) {
      throw new LocalWorkKeptError((await opened.getUploadQueueStats()).count);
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
    if (!opened) throw new Error('The database is not open');
    if (keyVault.pinUnlocksKey) {
      const key = pendingKey.current;
      const response = lastLogin.current;
      if (!key || !response) throw new Error('No key to protect');
      // A5 + C2: two copies, behind the PIN and behind this device's escrow key.
      await keyVault.protectWithPin(key, pin, { keyHex: response.dbKeyEscrowHex, deviceId: response.device.id });
      pendingKey.current = null;
    } else {
      // setPin resets the lock, so it runs only here: at first run or right after a password login (Task 16 review).
      await setPin(opened, pin, keyVault.pinKdf);
      pinLockedOut.current = false;
    }
    await start(opened, lastLogin.current ?? undefined);
  }

  async function unlock(pin: string): Promise<void> {
    if (keyVault.pinUnlocksKey) {
      const result = await keyVault.unlockWithPin(pin);
      if (!result.ok) {
        if (result.locked) {
          // A5 + C2 on the web: only the PIN copy goes. The escrow copy stays, so a password login reopens the same database.
          keyVault.dropPinCopy();
          setPhase({ name: 'login', message: 'الـ PIN اتقفل بعد 5 محاولات غلط. سجّل دخول بالباسورد؛ بياناتك محفوظة' });
          return;
        }
        setPhase({ name: 'locked', message: `PIN غلط، فاضل ${result.attemptsLeft} محاولات` });
        return;
      }
      const opened = await openWith(result.dbKeyHex);
      await afterOpen(opened, undefined, true);
      return;
    }
    const opened = dbRef.current;
    if (!opened) throw new Error('The database is not open');
    const check = await verifyPin(opened, pin);
    if (check.ok) {
      await afterOpen(opened, undefined, true);
      return;
    }
    if (check.locked) {
      // A5 on native: an online password login unlocks the PIN again and asks for a new one; local data stays.
      pinLockedOut.current = true;
      setPhase({ name: 'login', message: 'الـ PIN اتقفل. سجّل دخول بالباسورد؛ بياناتك محفوظة' });
      return;
    }
    setPhase({ name: 'locked', message: `PIN غلط، فاضل ${check.attemptsLeft} محاولات` });
  }

  async function exportPendingWork(): Promise<number> {
    const opened = dbRef.current;
    if (!opened) throw new Error('البيانات مقفولة؛ سجّل دخول بالباسورد الأول');
    return saveSyncFile(opened);
  }

  async function signOut(): Promise<void> {
    const opened = dbRef.current;
    if (!opened) return;
    // A7 + local-work rule: with work pending, export first and wipe only after an explicit yes.
    const clearance = await clearForWipe(opened, 'تسجيل الخروج بيمسح بيانات الجهاز.');
    if (!clearance) return;
    const [device, session] = await Promise.all([getLocalDevice(opened), getSession(opened)]);
    // Wipe first: an op written meanwhile refuses the wipe, and the device must stay signed in to upload it.
    await wipe('اتسجّل الخروج', clearance.discardPending);
    // Retires the device on the server (A7). Best effort: the local data and key are already gone.
    if (device && session) api.logout(session.refreshToken, device.deviceId).catch(() => undefined);
  }

  async function wipeDevice(): Promise<void> {
    const clearance = await clearForWipe(dbRef.current, 'مسح بيانات الجهاز.');
    if (!clearance) return;
    await wipe('اتمسحت بيانات الجهاز', clearance.discardPending);
  }

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void boot();
  }, []);

  const value: AppState = {
    phase,
    db,
    tokens,
    syncBlock,
    canResume: syncBlock !== null && db !== null,
    login,
    setupPin,
    unlock,
    approvalLimitsSaved: () => setPhase({ name: 'ready' }),
    reauthenticate: () => setPhase({ name: 'login', message: syncBlock ?? undefined }),
    resume: () => setPhase({ name: 'ready' }),
    exportPendingWork,
    signOut,
    wipe: wipeDevice,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
