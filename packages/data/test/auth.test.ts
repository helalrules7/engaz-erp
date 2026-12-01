import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId, syncScopeFor, type Role } from '@engaz/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, RequestTimeoutError, type LoginResponse } from '../src/api-client';
import { EngazConnector } from '../src/connector';
import { getLocalDevice } from '../src/device';
import { applyRefresh, completeLogin, getLocalPrincipal, getSession, normalizeApiUrl } from '../src/session';
import { createTokenManager, type AuthFailure, type RefreshLock } from '../src/token-manager';
import { createDraftVoucher } from '../src/vouchers';
import { PendingWorkError, wipeLocalData } from '../src/wipe';
import { makeTestDir, openRegisteredDb, openTestDb, voucherInput } from './helpers';

const login: LoginResponse = {
  accessToken: 'access-1',
  accessExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2099-01-01T00:00:00.000Z',
  user: {
    id: '0193a0c4-0000-7000-8000-0000000000e1',
    companyId: DEV_COMPANY_ID,
    displayName: 'م. كريم',
    role: 'engineer',
    approvalLimit: '0.00',
    projectIds: ['0193a0c4-0000-7000-8000-0000000000a1'],
  },
  device: { id: '0193a0c4-0000-7000-8000-0000000000d1', code: 'M04' },
  syncFileKeyHex: '33'.repeat(32),
  dbKeyEscrowHex: '44'.repeat(32),
};

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });

let db: PowerSyncDatabase | undefined;

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db?.close();
  db = undefined;
});

describe('completeLogin', () => {
  it('stores the device and the session, and builds the principal offline', async () => {
    db = await openTestDb();
    const device = await completeLogin(db, 'http://api.test', login);
    expect(device).toMatchObject({ deviceId: login.device.id, deviceCode: 'M04', syncFileKeyHex: login.syncFileKeyHex });
    expect(await getLocalPrincipal(db)).toEqual({
      userId: login.user.id,
      companyId: DEV_COMPANY_ID,
      deviceId: login.device.id,
      role: 'engineer',
      projectIds: login.user.projectIds,
      approvalLimit: '0.00',
    });
    expect((await getSession(db))?.apiUrl).toBe('http://api.test');
  });

  it('takes the approval limit from the synced company limits and the user override once they are here (A10)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', { ...login, user: { ...login.user, role: 'treasurer', projectIds: [] } });
    await db.execute(
      `INSERT INTO companies (id, name, approval_limit_accountant, approval_limit_treasurer, approval_limit_storekeeper, approval_limit_engineer, approval_limits_set_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [DEV_COMPANY_ID, 'dev', '100000.00', '20000.00', '0.00', '5000.00', '2026-11-29T08:00:00.000Z', '2026-11-01T00:00:00.000Z'],
    );
    await db.execute('INSERT INTO users (id, company_id, email, display_name, role, sync_scope, approval_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)', [
      login.user.id,
      DEV_COMPANY_ID,
      't@engaz.test',
      't',
      'treasurer',
      'treasury',
      '2026-11-01T00:00:00.000Z',
    ]);
    expect((await getLocalPrincipal(db)).approvalLimit).toBe('20000.00');
    await db.execute('UPDATE users SET approval_limit = ? WHERE id = ?', ['750.00', login.user.id]);
    expect((await getLocalPrincipal(db)).approvalLimit).toBe('750.00');
  });

  it('stores the API URL normalized, so a later startup compares like with like', async () => {
    db = await openTestDb();
    await completeLogin(db, 'HTTP://API.Test:80/', login);
    expect((await getSession(db))?.apiUrl).toBe('http://api.test');
  });
});

describe('getLocalPrincipal once the user row has synced', () => {
  const roleLimits = ['100000.00', '20000.00', '0.00', '5000.00'] as const;
  const syncCompany = (target: PowerSyncDatabase, limits: readonly string[] | null) =>
    target.execute(
      `INSERT INTO companies (id, name, approval_limit_accountant, approval_limit_treasurer, approval_limit_storekeeper, approval_limit_engineer, approval_limits_set_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [DEV_COMPANY_ID, 'dev', ...(limits ?? [null, null, null, null]), limits ? '2026-11-29T08:00:00.000Z' : null, '2026-11-01T00:00:00.000Z'],
    );
  const syncUser = (target: PowerSyncDatabase, role: Role) =>
    target.execute('INSERT INTO users (id, company_id, email, display_name, role, sync_scope, approval_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)', [
      login.user.id,
      DEV_COMPANY_ID,
      'u@engaz.test',
      'u',
      role,
      syncScopeFor(role),
      '2026-11-01T00:00:00.000Z',
    ]);
  const syncProjectLink = (target: PowerSyncDatabase, projectId: string) =>
    target.execute('INSERT INTO user_projects (id, company_id, user_id, project_id) VALUES (?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, login.user.id, projectId]);
  const asTreasurer: LoginResponse = { ...login, user: { ...login.user, role: 'treasurer', approvalLimit: '20000.00', projectIds: [] } };

  it('uses the synced role, and the limit of that role, over a wider role the session still claims', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', asTreasurer);
    await syncUser(db, 'engineer');
    expect(await getLocalPrincipal(db)).toMatchObject({ role: 'engineer', approvalLimit: '0.00' });
    await syncCompany(db, roleLimits);
    expect(await getLocalPrincipal(db)).toMatchObject({ role: 'engineer', approvalLimit: '5000.00' });
  });

  it('keeps only the session projects that the synced links still grant an engineer, and the session list before they sync', async () => {
    db = await openTestDb();
    const [kept, dropped, added] = ['0193a0c4-0000-7000-8000-0000000000a1', '0193a0c4-0000-7000-8000-0000000000a2', '0193a0c4-0000-7000-8000-0000000000a3'];
    await completeLogin(db, 'http://api.test', { ...login, user: { ...login.user, projectIds: [kept, dropped] } });
    expect((await getLocalPrincipal(db)).projectIds).toEqual([kept, dropped]);
    await syncUser(db, 'engineer');
    expect((await getLocalPrincipal(db)).projectIds).toEqual([]);
    await syncProjectLink(db, kept);
    await syncProjectLink(db, added);
    expect((await getLocalPrincipal(db)).projectIds).toEqual([kept]);
  });

  it('gives a non-owner 0.00 once the company row has synced without limits', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', asTreasurer);
    await syncCompany(db, null);
    await syncUser(db, 'treasurer');
    expect((await getLocalPrincipal(db)).approvalLimit).toBe('0.00');
  });

  it('gives the owner no limit', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', { ...login, user: { ...login.user, role: 'owner', approvalLimit: null, projectIds: [] } });
    await syncCompany(db, roleLimits);
    await syncUser(db, 'owner');
    expect(await getLocalPrincipal(db)).toMatchObject({ role: 'owner', approvalLimit: null });
  });
});

describe('normalizeApiUrl (review I7)', () => {
  it('treats a trailing slash, letter case and a default port as the same server', () => {
    expect(normalizeApiUrl('HTTPS://Api.Example.com/')).toBe(normalizeApiUrl('https://api.example.com'));
    expect(normalizeApiUrl('http://localhost:80/api/')).toBe('http://localhost/api');
    expect(normalizeApiUrl('http://10.0.2.2:3000')).not.toBe(normalizeApiUrl('https://10.0.2.2:3000'));
  });
});

describe('token manager', () => {
  it('reuses a valid access token and refreshes once, for concurrent callers, near expiry', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      json(200, { ...login, accessToken: 'access-2', refreshToken: 'refresh-2', accessExpiresAt: new Date(Date.now() + 900_000).toISOString() }),
    );
    let clock = Date.now();
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined, now: () => clock });
    tokens.setInitial(login);
    expect(await tokens.getAccessToken()).toBe('access-1');
    expect(fetchImpl).not.toHaveBeenCalled();
    clock += 850_000;
    expect(await Promise.all([tokens.getAccessToken(), tokens.getAccessToken()])).toEqual(['access-2', 'access-2']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await getSession(db))?.refreshToken).toBe('refresh-2');
  });

  it('reports a revoked device with its wipe flag (A6)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', { fetchImpl: async () => json(403, { error: 'device_revoked', wipe: true }) });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toBeInstanceOf(ApiError);
    expect(failures).toEqual([{ kind: 'device_revoked', wipe: true }]);
  });

  it('reports a device the server no longer knows as device_unknown, not as a sign-out (C1)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl: async () => json(403, { error: 'device_not_found' }) }), onAuthFailure: (failure) => failures.push(failure) });
    expect(tokens.handleApiError(new ApiError(403, 'device_not_found', { error: 'device_not_found' }))).toBe(true);
    expect(failures).toEqual([{ kind: 'device_unknown' }]);
  });

  it('serializes refreshes across tabs and sends the rotated token from inside the lock (review I4)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    let chain: Promise<unknown> = Promise.resolve();
    const lock: RefreshLock = {
      run<T>(fn: () => Promise<T>): Promise<T> {
        const next = chain.then(fn);
        chain = next.catch(() => undefined);
        return next;
      },
    };
    const sent: string[] = [];
    let n = 1;
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push((JSON.parse(String(init?.body)) as { refreshToken: string }).refreshToken);
      n += 1;
      return json(200, { ...login, accessToken: `access-${n}`, refreshToken: `refresh-${n}`, accessExpiresAt: new Date(Date.now() + 900_000).toISOString() });
    };
    const tabA = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined, lock });
    const tabB = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined, lock });
    await Promise.all([tabA.getAccessToken(), tabB.getAccessToken()]);
    expect(sent).toEqual(['refresh-1', 'refresh-2']);
  });

  it('signs out when the refresh token is refused', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', { fetchImpl: async () => json(401, { error: 'invalid_refresh' }) });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toThrow('HTTP 401: invalid_refresh');
    expect(failures).toEqual([{ kind: 'signed_out', reason: 'invalid_refresh' }]);
  });

  it('latches a definitive failure: later calls reject locally, without the server or a second report, until setInitial', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json(401, { error: 'invalid_refresh' }));
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: (failure) => failures.push(failure) });
    const first = await tokens.getAccessToken().catch((caught: unknown) => caught);
    const second = await tokens.getAccessToken().catch((caught: unknown) => caught);
    expect(first).toMatchObject({ status: 401, code: 'invalid_refresh' });
    expect(second).toBe(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(failures).toEqual([{ kind: 'signed_out', reason: 'invalid_refresh' }]);
    tokens.setInitial(login);
    expect(await tokens.getAccessToken()).toBe('access-1');
  });

  it('latches a failure reported from an API refusal too, so a still-valid cached token is not handed out', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json(500, { error: 'internal_error' }));
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: (failure) => failures.push(failure) });
    tokens.setInitial(login);
    const revoked = new ApiError(403, 'device_revoked', { error: 'device_revoked', wipe: true });
    expect(tokens.handleApiError(revoked)).toBe(true);
    await expect(tokens.getAccessToken()).rejects.toBe(revoked);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(failures).toEqual([{ kind: 'device_revoked', wipe: true }]);
  });

  it('gives up on a hung refresh after the request timeout, as a transient failure, and frees the refresh lock', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    let chain: Promise<unknown> = Promise.resolve();
    const lock: RefreshLock = {
      run<T>(fn: () => Promise<T>): Promise<T> {
        const next = chain.then(fn);
        chain = next.catch(() => undefined);
        return next;
      },
    };
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal);
      if (signals.length === 1) return new Promise<Response>(() => undefined); // never answers, ignores the signal
      return json(200, { ...login, accessToken: 'access-2', refreshToken: 'refresh-2', accessExpiresAt: new Date(Date.now() + 900_000).toISOString() });
    });
    const failures: AuthFailure[] = [];
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl, timeoutMs: 50 }), onAuthFailure: (failure) => failures.push(failure), lock });
    const error = await tokens.getAccessToken().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RequestTimeoutError);
    expect(tokens.handleApiError(error)).toBe(false);
    expect(signals[0]?.aborted).toBe(true);
    expect(failures).toEqual([]);
    expect((await getSession(db))?.refreshToken).toBe('refresh-1');
    expect(await tokens.getAccessToken()).toBe('access-2');
  });

  it.each([
    [429, 'rate_limited'],
    [429, 'too_many_attempts'],
    [503, 'busy'],
    [500, 'internal_error'],
  ])('treats HTTP %i %s as transient: no sign-out, no wipe', async (status, code) => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', {
      fetchImpl: async () => new Response(JSON.stringify({ error: code }), { status, headers: { 'retry-after': '7' } }),
    });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    const error = await tokens.getAccessToken().catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status, code, retryAfterSeconds: 7 });
    expect(failures).toEqual([]);
    expect(tokens.handleApiError(error)).toBe(false);
    expect((await getSession(db))?.refreshToken).toBe('refresh-1');
  });

  it('signs out for user_disabled and ignores device_mismatch', async () => {
    db = await openTestDb();
    const failures: AuthFailure[] = [];
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test'), onAuthFailure: (failure) => failures.push(failure) });
    expect(tokens.handleApiError(new ApiError(403, 'user_disabled', { error: 'user_disabled' }))).toBe(true);
    expect(tokens.handleApiError(new ApiError(403, 'device_mismatch', { error: 'device_mismatch' }))).toBe(false);
    expect(failures).toEqual([{ kind: 'signed_out', reason: 'user_disabled' }]);
  });

  it('ignores an import refusal about the file\'s device: it is never a refusal of this device (review I1)', async () => {
    db = await openTestDb();
    const failures: AuthFailure[] = [];
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test'), onAuthFailure: (failure) => failures.push(failure) });
    for (const code of ['source_device_revoked', 'source_device_not_found', 'source_user_missing']) {
      expect(tokens.handleApiError(new ApiError(403, code, { error: code })), code).toBe(false);
    }
    expect(failures).toEqual([]);
  });

  it('refreshes inside navigator.locks "engaz-refresh" by default and reads the session inside it (R-M2)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const requested: string[] = [];
    let chain: Promise<unknown> = Promise.resolve();
    vi.stubGlobal('navigator', {
      locks: {
        request: <T,>(name: string, callback: () => Promise<T>): Promise<T> => {
          requested.push(name);
          const next = chain.then(callback);
          chain = next.catch(() => undefined);
          return next;
        },
      },
    });
    const sent: string[] = [];
    let n = 1;
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push((JSON.parse(String(init?.body)) as { refreshToken: string }).refreshToken);
      n += 1;
      return json(200, { ...login, accessToken: `access-${n}`, refreshToken: `refresh-${n}`, accessExpiresAt: new Date(Date.now() + 900_000).toISOString() });
    };
    const tabA = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined });
    const tabB = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined });
    await Promise.all([tabA.getAccessToken(), tabB.getAccessToken()]);
    expect(requested).toEqual(['engaz-refresh', 'engaz-refresh']);
    expect(sent).toEqual(['refresh-1', 'refresh-2']);
  });

  it('stays quiet when the network is down, so offline work goes on', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', {
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toThrow('fetch failed');
    expect(failures).toEqual([]);
  });
});

describe('api client', () => {
  it('turns error bodies into ApiError and accepts an empty 204', async () => {
    const api = createApiClient('http://api.test', {
      fetchImpl: async (input) => (String(input).endsWith('/logout') ? json(204, null) : json(429, { error: 'too_many_attempts', retryAfterSeconds: 900 })),
    });
    await expect(api.logout('r', 'd')).resolves.toEqual({});
    const error = await api.login('x@engaz.test', 'p', { kind: 'web' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'too_many_attempts', body: { retryAfterSeconds: 900 } });
  });
  it('keeps the dbKeyEscrowHex of a device_revoked login refusal and the Retry-After header', async () => {
    const api = createApiClient('http://api.test', {
      fetchImpl: async () => new Response(JSON.stringify({ error: 'device_revoked', wipe: false, dbKeyEscrowHex: 'ab' }), { status: 403, headers: { 'retry-after': '1' } }),
    });
    const error = await api.login('x@engaz.test', 'p', { kind: 'web', deviceId: 'd' }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 403, code: 'device_revoked', body: { wipe: false, dbKeyEscrowHex: 'ab' }, retryAfterSeconds: 1 });
  });

  it('times a request out after 15 seconds by default', async () => {
    vi.useFakeTimers();
    const api = createApiClient('http://api.test', { fetchImpl: () => new Promise<Response>(() => undefined) });
    let settled: unknown = 'pending';
    const refresh = api.refresh('r', 'd').then(
      () => 'resolved',
      (caught: unknown) => caught,
    );
    void refresh.then((value) => (settled = value));
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(await refresh).toBeInstanceOf(RequestTimeoutError);
  });

  it('gives a sync-file import 120 seconds, since a large file takes longer than the default', async () => {
    vi.useFakeTimers();
    const api = createApiClient('http://api.test', { fetchImpl: () => new Promise<Response>(() => undefined) });
    let settled: unknown = 'pending';
    const imported = api.importSyncFile('t', 'file').then(
      () => 'resolved',
      (caught: unknown) => caught,
    );
    void imported.then((value) => (settled = value));
    await vi.advanceTimersByTimeAsync(119_999);
    expect(settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(await imported).toMatchObject({ name: 'RequestTimeoutError', timeoutMs: 120_000 });
  });
});

describe('connector', () => {
  it('reports an upload refusal to the session layer and keeps the transaction queued', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const seen: ApiError[] = [];
    const connector = new EngazConnector({
      apiUrl: 'http://api.test',
      powersyncUrl: 'http://ps.test',
      getToken: async () => 't',
      getDeviceId: async () => 'd',
      fetchImpl: async () => json(403, { error: 'device_revoked', wipe: true }),
      onApiError: (error) => seen.push(error),
    });
    await expect(connector.uploadData(db)).rejects.toThrow('HTTP 403');
    expect(seen.map((error) => [error.code, error.body.wipe])).toEqual([['device_revoked', true]]);
    expect(await db.getNextCrudTransaction()).not.toBeNull();
  });
});

describe('wipeLocalData', () => {
  it('removes synced rows, pending uploads and local-only tables once the caller has dealt with pending work', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    await db.execute("INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, 2026, 11, 'open')", [newId(), DEV_COMPANY_ID]);
    await wipeLocalData(db, { discardPending: true });
    expect((await db.get<{ n: number }>('SELECT count(*) AS n FROM periods')).n).toBe(0);
    expect((await db.getUploadQueueStats()).count).toBe(0);
    expect(await getLocalDevice(db)).toBeNull();
    expect(await getSession(db)).toBeNull();
  });

  it('refuses to wipe while ops wait to upload, so local work is never lost silently', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const pending = (await db.getUploadQueueStats()).count;
    expect(pending).toBeGreaterThan(0);
    const refused = await wipeLocalData(db).catch((caught: unknown) => caught);
    expect(refused).toBeInstanceOf(PendingWorkError);
    expect((refused as PendingWorkError).pending).toBe(pending);
    expect((await db.getUploadQueueStats()).count).toBe(pending);
    expect(await getLocalDevice(db)).not.toBeNull();
  });

  const insertPeriod = (target: PowerSyncDatabase, id: string) =>
    target.execute("INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, 2026, 12, 'open')", [id, DEV_COMPANY_ID]);

  /** A write that lands while sync shuts down: after the fast pre-check, before the clear. */
  function writeDuringDisconnect(target: PowerSyncDatabase, periodId: string): void {
    const disconnect = target.disconnect.bind(target);
    vi.spyOn(target, 'disconnect').mockImplementation(async () => {
      await insertPeriod(target, periodId);
      await disconnect();
    });
  }

  it('checks the queue again under the write lock, so an op written while sync disconnects is not wiped', async () => {
    db = await openRegisteredDb();
    const periodId = newId();
    writeDuringDisconnect(db, periodId);
    expect((await db.getUploadQueueStats()).count).toBe(0);
    const refused = await wipeLocalData(db).catch((caught: unknown) => caught);
    expect(refused).toBeInstanceOf(PendingWorkError);
    expect((refused as PendingWorkError).pending).toBe(1);
    expect((await db.getUploadQueueStats()).count).toBe(1);
    expect(await db.getOptional('SELECT id FROM periods WHERE id = ?', [periodId])).not.toBeNull();
    expect(await getLocalDevice(db)).not.toBeNull();
  });

  it('with discardPending clears that op as well, resets the sync status like disconnectAndClear, and leaves the database usable', async () => {
    const dbLocation = makeTestDir();
    const seeded = await openTestDb(dbLocation);
    // A finished full sync, as the sync client records it (priority 2^31 - 1 = every bucket).
    await seeded.execute('INSERT INTO ps_sync_state (priority, last_synced_at) VALUES (2147483647, unixepoch())');
    await seeded.close();
    db = await openTestDb(dbLocation);
    expect(db.currentStatus.hasSynced).toBe(true);
    await completeLogin(db, 'http://api.test', login);
    writeDuringDisconnect(db, newId());
    await wipeLocalData(db, { discardPending: true });
    expect((await db.getUploadQueueStats()).count).toBe(0);
    expect((await db.get<{ n: number }>('SELECT count(*) AS n FROM periods')).n).toBe(0);
    expect(await getSession(db)).toBeNull();
    expect(db.currentStatus.hasSynced).toBe(false);
    await completeLogin(db, 'http://api.test', login);
    await insertPeriod(db, newId());
    expect((await db.getUploadQueueStats()).count).toBe(1);
    expect(await getLocalDevice(db)).not.toBeNull();
  });

  it('with expectedPending discards only the exported ops: an op written after the export refuses the wipe, under the write lock', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const exported = (await db.getUploadQueueStats()).count;
    const periodId = newId();
    writeDuringDisconnect(db, periodId);
    const refused = await wipeLocalData(db, { discardPending: true, expectedPending: exported }).catch((caught: unknown) => caught);
    expect(refused).toBeInstanceOf(PendingWorkError);
    expect((refused as PendingWorkError).pending).toBe(exported + 1);
    expect((await db.getUploadQueueStats()).count).toBe(exported + 1);
    expect(await db.getOptional('SELECT id FROM periods WHERE id = ?', [periodId])).not.toBeNull();
    expect(await getLocalDevice(db)).not.toBeNull();
  });

  it('with expectedPending still wipes when the queue holds exactly the exported ops', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const exported = (await db.getUploadQueueStats()).count;
    await wipeLocalData(db, { discardPending: true, expectedPending: exported });
    expect((await db.getUploadQueueStats()).count).toBe(0);
    expect(await getLocalDevice(db)).toBeNull();
  });
});

describe('applyRefresh (D1, review I2)', () => {
  it('stores the sync-file key a refresh brings, so exports seal with the current master after a rotation', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const tokens = { accessToken: 'access-2', accessExpiresAt: login.accessExpiresAt, refreshToken: 'refresh-2', refreshExpiresAt: login.refreshExpiresAt };
    await applyRefresh(db, { ...tokens, user: login.user, syncFileKeyHex: '55'.repeat(32) });
    expect((await getLocalDevice(db))?.syncFileKeyHex).toBe('55'.repeat(32));
    // A server from before M1c sends no key: the stored one stays, and the refresh token still rotates.
    await applyRefresh(db, { ...tokens, refreshToken: 'refresh-3', user: login.user });
    expect([(await getLocalDevice(db))?.syncFileKeyHex, (await getSession(db))?.refreshToken]).toEqual(['55'.repeat(32), 'refresh-3']);
  });
});
