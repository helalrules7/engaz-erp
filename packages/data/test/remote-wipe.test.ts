import { DEV_COMPANY_ID } from '@engaz/domain';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient, type LoginResponse } from '../src/api-client';
import { checkRemoteWipe } from '../src/remote-wipe';
import { completeLogin, getSession } from '../src/session';
import { createSerialLock, createTokenManager } from '../src/token-manager';
import { openTestDb } from './helpers';

const API_URL = 'http://api.test';

const login: LoginResponse = {
  accessToken: 'access-1',
  accessExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2099-01-01T00:00:00.000Z',
  user: { id: '0193a0c4-0000-7000-8000-0000000000e1', companyId: DEV_COMPANY_ID, displayName: 'أمين', role: 'treasurer', approvalLimit: '0.00', projectIds: [] },
  device: { id: '0193a0c4-0000-7000-8000-0000000000d1', code: 'M04' },
  syncFileKeyHex: '33'.repeat(32),
  dbKeyEscrowHex: '44'.repeat(32),
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const rotated = (n: number) => json(200, { ...login, accessToken: `access-${n}`, refreshToken: `refresh-${n}`, accessExpiresAt: new Date(Date.now() + 900_000).toISOString() });

async function signedInDb(apiUrl = API_URL) {
  const db = await openTestDb();
  await completeLogin(db, apiUrl, login);
  return db;
}

// Review I3: before the PIN on native, one refresh asks whether the owner revoked + wiped this device.
describe('checkRemoteWipe', () => {
  it('says wipe only for the owner\'s revoke + wipe (403 device_revoked, wipe true)', async () => {
    const db = await signedInDb();
    const api = createApiClient(API_URL, { fetchImpl: async () => json(403, { error: 'device_revoked', wipe: true }) });
    expect(await checkRemoteWipe({ db, api, apiUrl: API_URL })).toBe(true);
  });

  it.each<[string, () => Promise<Response>]>([
    ['403 device_revoked without wipe', async () => json(403, { error: 'device_revoked', wipe: false })],
    ['403 user_disabled', async () => json(403, { error: 'user_disabled' })],
    ['403 device_not_found', async () => json(403, { error: 'device_not_found' })],
    ['401 invalid_refresh', async () => json(401, { error: 'invalid_refresh' })],
    ['429 rate_limited', async () => json(429, { error: 'rate_limited' })],
    ['503 busy', async () => json(503, { error: 'busy' })],
    ['500 internal_error', async () => json(500, { error: 'internal_error' })],
    [
      'offline',
      async () => {
        throw new TypeError('fetch failed');
      },
    ],
    ['no answer before the timeout', () => new Promise<Response>(() => undefined)],
  ])('changes nothing for %s: no wipe, the stored session stays', async (_label, answer) => {
    const db = await signedInDb();
    const api = createApiClient(API_URL, { fetchImpl: answer, timeoutMs: 50 });
    expect(await checkRemoteWipe({ db, api, apiUrl: API_URL })).toBe(false);
    expect((await getSession(db))?.refreshToken).toBe('refresh-1');
  });

  it('stores a successful refresh, and a token manager on the same lock then sends the rotated token, not the spent one', async () => {
    const db = await signedInDb();
    const sent: string[] = [];
    let n = 1;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked!: () => void;
    const firstAsked = new Promise<void>((resolve) => (asked = resolve));
    const fetchImpl = async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push((JSON.parse(String(init?.body)) as { refreshToken: string }).refreshToken);
      if (sent.length === 1) {
        asked();
        await held;
      }
      n += 1;
      return rotated(n);
    };
    const api = createApiClient(API_URL, { fetchImpl });
    const lock = createSerialLock();
    const check = checkRemoteWipe({ db, api, apiUrl: API_URL, lock });
    // The PIN is entered while the check still waits for the server: the session's token manager starts its refresh.
    await firstAsked;
    const tokens = createTokenManager({ db, api, onAuthFailure: () => undefined, lock });
    const token = tokens.getAccessToken();
    release();
    expect(await check).toBe(false);
    expect(await token).toBe('access-3');
    expect(sent).toEqual(['refresh-1', 'refresh-2']);
    expect((await getSession(db))?.refreshToken).toBe('refresh-3');
  });

  it('asks nothing without a session', async () => {
    const db = await openTestDb();
    const fetchImpl = vi.fn(async () => rotated(2));
    expect(await checkRemoteWipe({ db, api: createApiClient(API_URL, { fetchImpl }), apiUrl: API_URL })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('never sends the refresh token of another server (the API URL changed)', async () => {
    const db = await signedInDb('http://old-server.test');
    const fetchImpl = vi.fn(async () => json(403, { error: 'device_revoked', wipe: true }));
    expect(await checkRemoteWipe({ db, api: createApiClient(API_URL, { fetchImpl }), apiUrl: API_URL })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
