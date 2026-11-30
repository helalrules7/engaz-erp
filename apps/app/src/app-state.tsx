import type { AbstractPowerSyncDatabase } from '@powersync/common';
import {
  ApiError,
  EngazConnector,
  PendingWorkError,
  buildSyncFile,
  checkRemoteWipe,
  completeLogin,
  createApiClient,
  createSerialLock,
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
import { Platform, Share } from 'react-native';
import { ask } from './ask';
import { API_URL, DEVICE_KIND, POWERSYNC_URL } from './config';
import { keyVault } from './db/key';
import { openDb } from './db/open';
import { keepSyncFileCopy } from './sync-file-copy';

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

export const api = createApiClient(API_URL);

/**
 * Native: the pre-PIN wipe check (review I3) and each session's token manager refresh one at a time, so neither sends a
 * refresh token the other just rotated. The web keeps navigator.locks across its tabs.
 */
const refreshLock = Platform.OS === 'web' ? undefined : createSerialLock();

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

/** Sorts by time and names the device; ':' and '.' are left out of the timestamp for file systems and share targets. */
function syncFileName(deviceCode: string, at: Date): string {
  return `engaz-sync-${deviceCode}-${at.toISOString().replace(/[:.]/g, '-')}.ezsync`;
}

/**
 * Spec 5.11: the pending ops as one encrypted `.ezsync` file. First a copy that survives the wipe (native: the app
 * documents directory; web: the browser download), then the share sheet on the phone. Returns how many ops it holds.
 */
async function saveSyncFile(opened: AbstractPowerSyncDatabase): Promise<number> {
  const now = new Date();
  const pending = (await opened.getUploadQueueStats()).count;
  const file = await buildSyncFile(opened, now);
  const name = syncFileName((await getLocalDevice(opened))?.deviceCode ?? 'device', now);
  await keepSyncFileCopy(name, file);
  if (Platform.OS === 'web') return pending;
  // M1a: the system share sheet (WhatsApp, e-mail, Files). A file picker comes with the real screens in M1b.
  // Android reports sharedAction as soon as the chooser opens, so this proves nothing; the copy above is the safety net.
  const result = await Share.share({ title: name, message: file });
  if (result.action !== Share.sharedAction) throw new Error('ملف المزامنة ماتبعتش. فيه نسخة منه محفوظة على الجهاز');
  return pending;
}

/** How a cleared wipe may treat the upload queue (the options of wipeLocalData). */
interface WipeClearance {
  discardPending: boolean;
  /** After an export: the ops in that file. The wipe refuses any other count, under its write lock. */
  expectedPending?: number;
}

/**
 * Whether a running wipe already does what `next` asks. A wipe that keeps pending work does not cover one allowed to
 * discard it; one that may discard only the exported ops does not cover one that may discard everything (A6).
 */
function covers(running: WipeClearance, next: WipeClearance): boolean {
  if (!next.discardPending) return true;
  return running.discardPending && (running.expectedPending === undefined || running.expectedPending === next.expectedPending);
}

/** null: the database is locked (web PIN lockout) or unreadable (the error screen), so nobody can count what is inside. */
async function countPending(opened: AbstractPowerSyncDatabase | null): Promise<number | null> {
  if (!opened) return null;
  return opened.getUploadQueueStats().then(
    (stats) => stats.count,
    () => null,
  );
}

/**
 * The binding rule "local work is never lost": every wipe except the owner's revoke + wipe (A6) comes through here.
 * Nothing pending: go ahead, but the wipe still refuses an op written after this count (PendingWorkError). Work
 * pending: export a sync file first (a copy stays on the device), then a second, explicit yes; then count again, and
 * only the exported ops may be discarded. A locked or unreadable database (nothing can be counted): only an explicit
 * choice after a warning that unuploaded work will be lost. null: keep everything.
 */
async function clearForWipe(opened: AbstractPowerSyncDatabase | null, why: string): Promise<WipeClearance | null> {
  const pending = await countPending(opened);
  if (!opened || pending === null) {
    const confirmed = await ask(
      'البيانات مقفولة',
      `${why}\nالبيانات اللي على الجهاز ده مقفولة، ومش هينفع نعرف فيها شغل ماترفعش ولا لأ. لو مسحتها، أي شغل ماترفعش هيضيع نهائي.`,
      'امسح نهائي',
    );
    return confirmed ? { discardPending: false } : null;
  }
  if (pending === 0) return { discardPending: false };
  const exportFirst = await ask('فيه شغل ماترفعش', `${why}\nعلى الجهاز ده ${pending} عملية لسه ماوصلتش للسيرفر. لازم تصدّرها في ملف مزامنة الأول.`, 'تصدير ملف المزامنة');
  if (!exportFirst) return null;
  const exported = await saveSyncFile(opened);
  const confirmed = await ask(`اتصدّر ملف فيه ${exported} عملية`, 'الملف اتبعت فعلاً للمحاسب؟ (فيه نسخة محفوظة على الجهاز)', 'اتبعت، امسح');
  if (!confirmed) return null;
  const now = (await opened.getUploadQueueStats()).count;
  if (now !== exported) {
    throw new Error(`عدد العمليات اللي ماترفعتش اتغير من ساعة التصدير (الملف فيه ${exported}، ودلوقتي ${now}). صدّر ملف مزامنة تاني.`);
  }
  return { discardPending: true, expectedPending: exported };
}

/** What the limits screen says when the server could not answer whether the limits are set. */
function limitsCheckText(cause: unknown): string {
  return `ماقدرناش نتأكد من الحدود: ${cause instanceof ApiError ? errorText(cause) : 'مفيش اتصال بالسيرفر'}`;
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
  /** The wipe in progress: a later call joins it, unless it needs more than this one may do (see wipe). */
  const wiping = useRef<{ done: Promise<void>; clearance: WipeClearance } | null>(null);
  /** A10: the server said this owner's limits are not set. Nothing reaches the home screen until they are saved. */
  const limitsRequired = useRef(false);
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
      // Review I3, native only: the web key sits behind the PIN, so a web wipe waits for the next password login.
      if (!keyVault.pinUnlocksKey) wipeIfRemotelyRevoked(opened);
      return;
    }
    if (normalizeApiUrl(session.apiUrl) !== normalizeApiUrl(API_URL)) {
      const pending = (await opened.getUploadQueueStats()).count;
      if (pending === 0) {
        await wipe('السيرفر اتغير، سجّل دخول تاني', { discardPending: false });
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

  /**
   * Review I3: a stolen phone wipes even if nobody unlocks it. Runs beside the PIN screen and never holds it up; only the
   * owner's revoke + wipe acts here (the A6 wipe, whenever the answer comes). Anything else waits for start() after unlock.
   */
  function wipeIfRemotelyRevoked(opened: AbstractPowerSyncDatabase): void {
    checkRemoteWipe({ db: opened, api, apiUrl: API_URL, ...(refreshLock ? { lock: refreshLock } : {}) })
      .then(async (revoked) => {
        // Only the database that was asked about: a wipe and a new login may have replaced it meanwhile.
        if (revoked && dbRef.current === opened) await wipe('الجهاز اتلغى من الإدارة واتمسح', { discardPending: true });
      })
      .catch((cause: unknown) => setPhase({ name: 'error', message: errorText(cause) }));
  }

  /**
   * A10: the owner sets the role limits before any other screen, once per company. error: the server gave no answer;
   * with required false that was an auth refusal, so the limits are still unknown.
   */
  async function needsApprovalLimits(opened: AbstractPowerSyncDatabase, manager: TokenManager): Promise<{ required: boolean; error?: string }> {
    const principal = await getLocalPrincipal(opened);
    if (principal.role !== 'owner') return { required: false };
    const local = await opened.getOptional<{ set_at: string | null }>('SELECT approval_limits_set_at AS set_at FROM companies WHERE id = ?', [principal.companyId]);
    if (local?.set_at) return { required: false };
    try {
      return { required: !(await api.getApprovalLimits(await manager.getAccessToken())).configured };
    } catch (cause) {
      // Only an auth refusal (401/403: expired session, revoked device) leaves for the home screen with the sync banner;
      // the screen comes back after the password login runs start() again (review R-M3). Anything else (offline, 5xx,
      // 503 busy, 429) keeps the owner on the limits screen with the error and a retry.
      return { required: !(cause instanceof ApiError && (cause.status === 401 || cause.status === 403)), error: limitsCheckText(cause) };
    }
  }

  /** After start or a retry: the limits screen while the limits are (or were found) missing, otherwise home. */
  async function enterWork(opened: AbstractPowerSyncDatabase, manager: TokenManager): Promise<void> {
    const check = await needsApprovalLimits(opened, manager);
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
      setPhase({ name: 'limits-setup', message: 'المزامنة واقفة؛ سجّل دخول بالباسورد' });
      return;
    }
    await enterWork(opened, tokens);
  }

  async function start(opened: AbstractPowerSyncDatabase, initial?: { accessToken: string; accessExpiresAt: string }): Promise<void> {
    const current = ++generation.current;
    let reported = false;
    const manager = createTokenManager({
      db: opened,
      api,
      ...(refreshLock ? { lock: refreshLock } : {}),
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
    await enterWork(opened, manager);
  }

  async function handleFailure(failure: AuthFailure): Promise<void> {
    if (failure.kind === 'device_revoked' && failure.wipe) {
      // A6: the owner's revoke + wipe is the one wipe that never asks, and the only one allowed to drop pending work
      // without an export: a stolen device must not keep the data.
      await wipe('الجهاز اتلغى من الإدارة واتمسح', { discardPending: true });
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

  async function runWipe(message: string, clearance: WipeClearance): Promise<void> {
    const current = dbRef.current;
    if (current) {
      try {
        await wipeLocalData(current, clearance);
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
        await wipe('الجهاز اتلغى من الإدارة واتمسح', { discardPending: true });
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
          backToWork();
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
        if (!clearance) throw new LocalWorkKeptError(await countPending(opened));
        await wipe('اتمسحت بيانات الجهاز القديمة', clearance);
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
    await wipe('اتسجّل الخروج', clearance);
    // Retires the device on the server (A7). Best effort: the local data and key are already gone.
    if (device && session) api.logout(session.refreshToken, device.deviceId).catch(() => undefined);
  }

  async function wipeDevice(): Promise<void> {
    const clearance = await clearForWipe(dbRef.current, 'مسح بيانات الجهاز.');
    if (!clearance) return;
    await wipe('اتمسحت بيانات الجهاز', clearance);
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
    approvalLimitsSaved: () => {
      limitsRequired.current = false;
      setPhase({ name: 'ready' });
    },
    checkApprovalLimits,
    reauthenticate: () => setPhase({ name: 'login', message: syncBlock ?? undefined }),
    resume: backToWork,
    exportPendingWork,
    signOut,
    wipe: wipeDevice,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
