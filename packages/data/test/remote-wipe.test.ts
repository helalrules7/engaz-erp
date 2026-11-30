import { DEV_COMPANY_ID } from '@engaz/domain';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient, type LoginResponse } from '../src/api-client';
import { checkRemoteWipe } from '../src/remote-wipe';
import { completeLogin, getSession } from '../src/session';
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

async function signedInDb(apiUrl = API_URL) {
  const db = await openTestDb();
  await completeLogin(db, apiUrl, login);
  return db;
}

// Reviews I3 and R2: before the PIN on native, one non-rotating call asks whether the owner revoked + wiped this device.
describe('checkRemoteWipe', () => {
  it('asks the status route with the stored token and device, and says wipe only for revoked with wipe', async () => {
    const db = await signedInDb();
    const calls: { url: string; body: unknown }[] = [];
    const api = createApiClient(API_URL, {
      fetchImpl: async (input, init) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body)) as unknown });
        return json(200, { revoked: true, wipe: true });
      },
    });
    expect(await checkRemoteWipe({ db, api, apiUrl: API_URL })).toBe(true);
    expect(calls).toEqual([{ url: `${API_URL}/api/auth/device-status`, body: { refreshToken: 'refresh-1', deviceId: login.device.id } }]);
  });

  it.each<[string, () => Promise<Response>]>([
    ['an active device', async () => json(200, { revoked: false })],
    ['revoked without wipe', async () => json(200, { revoked: true, wipe: false })],
    ['a string "true" revoked', async () => json(200, { revoked: 'true', wipe: true })],
    ['an empty 2xx body', async () => new Response('', { status: 200 })],
    ['an html 2xx body', async () => new Response('<html>', { status: 200 })],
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
  ])('changes nothing for %s: no wipe, the stored session stays as it was', async (_label, answer) => {
    const db = await signedInDb();
    const api = createApiClient(API_URL, { fetchImpl: answer, timeoutMs: 50 });
    expect(await checkRemoteWipe({ db, api, apiUrl: API_URL })).toBe(false);
    expect((await getSession(db))?.refreshToken).toBe('refresh-1');
  });

  it('asks nothing and writes nothing when a session exists but the device row is missing', async () => {
    const db = await signedInDb();
    await db.execute('DELETE FROM local_device');
    const fetchImpl = vi.fn(async () => json(200, { revoked: true, wipe: true }));
    expect(await checkRemoteWipe({ db, api: createApiClient(API_URL, { fetchImpl }), apiUrl: API_URL })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await getSession(db))?.refreshToken).toBe('refresh-1');
    expect(await db.getAll('SELECT * FROM local_device')).toEqual([]);
  });

  it('asks nothing without a session', async () => {
    const db = await openTestDb();
    const fetchImpl = vi.fn(async () => json(200, { revoked: true, wipe: true }));
    expect(await checkRemoteWipe({ db, api: createApiClient(API_URL, { fetchImpl }), apiUrl: API_URL })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('never sends the refresh token of another server (the API URL changed)', async () => {
    const db = await signedInDb('http://old-server.test');
    const fetchImpl = vi.fn(async () => json(200, { revoked: true, wipe: true }));
    expect(await checkRemoteWipe({ db, api: createApiClient(API_URL, { fetchImpl }), apiUrl: API_URL })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
