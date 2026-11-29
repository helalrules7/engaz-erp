import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base64url, SignJWT } from 'jose';
import { eq } from 'drizzle-orm';
import { createDb, devices } from '@engaz/db';
import { DEV_COMPANY_ID } from '@engaz/domain';
import { deriveDeviceSyncKey } from '@engaz/sync';
import { buildApp } from '../src/app';
import { registerTestDevice, startTestEnv, TEST_DEV_SECRET, testConfig, tokenFor, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('health', () => {
  it('answers ok', async () => {
    const response = await env.app.inject({ method: 'GET', url: '/api/health' });
    expect(response.json()).toEqual({ ok: true });
  });
});

describe('dev token', () => {
  const offlineDb = () => createDb('postgres://unused:unused@127.0.0.1:1/unused');
  const payload = { userId: 'u1', companyId: '00000000-0000-4000-8000-000000000001' };

  it('is not registered when dev routes are off', async () => {
    const { db, pool } = offlineDb();
    const app = buildApp({ db, cfg: { ...testConfig, devRoutes: null } });
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload })).statusCode).toBe(404);
    await app.close();
    await pool.end();
  });

  it('always requires the x-dev-secret header', async () => {
    const { db, pool } = offlineDb();
    const app = buildApp({ db, cfg: testConfig });
    for (const headers of [{}, { 'x-dev-secret': 'wrong!' }, { 'x-dev-secret': `${TEST_DEV_SECRET}x` }]) {
      const response = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'dev_secret_required' });
    }
    const ok = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': TEST_DEV_SECRET } });
    expect(ok.statusCode).toBe(200);
    await app.close();
    await pool.end();
  });
});

describe('client errors stay 4xx', () => {
  it('returns 400 for malformed JSON', async () => {
    const token = await tokenFor(env.app, 'err-user');
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/devices/register',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(response.statusCode).toBe(400);
  });

  it('returns 415 for an unsupported content type', async () => {
    const token = await tokenFor(env.app, 'err-user');
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/devices/register',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'text/plain' },
      payload: 'kind=mobile',
    });
    expect(response.statusCode).toBe(415);
  });
});

describe('token rejection', () => {
  const secret = base64url.decode(testConfig.jwtSecretB64Url);
  const companyId = '00000000-0000-4000-8000-0000000000a1';
  const register = (token: string) =>
    env.app.inject({ method: 'POST', url: '/api/devices/register', headers: { authorization: `Bearer ${token}` }, payload: { kind: 'mobile' } });
  const sign = (opts: { key?: Uint8Array; aud?: string; exp?: string | number; claims?: Record<string, unknown> }) => {
    const jwt = new SignJWT(opts.claims ?? { company_id: companyId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setAudience(opts.aud ?? testConfig.jwtAudience)
      .setIssuedAt();
    if (opts.exp !== undefined) jwt.setExpirationTime(opts.exp);
    return jwt.sign(opts.key ?? secret);
  };

  it('rejects a token signed with another secret', async () => {
    expect((await register(await sign({ key: new TextEncoder().encode('x'.repeat(32)), exp: '1h' }))).statusCode).toBe(401);
  });
  it('rejects the wrong audience', async () => {
    expect((await register(await sign({ aud: 'someone-else', exp: '1h' }))).statusCode).toBe(401);
  });
  it('rejects an expired token', async () => {
    expect((await register(await sign({ exp: Math.floor(Date.now() / 1000) - 60 }))).statusCode).toBe(401);
  });
  it('rejects a malformed token', async () => {
    expect((await register('not-a-jwt')).statusCode).toBe(401);
  });
  it('rejects a token without exp', async () => {
    expect((await register(await sign({}))).statusCode).toBe(401);
  });
  it('rejects a company_id that is not a UUID', async () => {
    expect((await register(await sign({ exp: '1h', claims: { company_id: 'not-a-uuid' } }))).statusCode).toBe(401);
  });
});

describe('device registration', () => {
  it('rejects requests without a token', async () => {
    const response = await env.app.inject({ method: 'POST', url: '/api/devices/register', payload: { kind: 'mobile' } });
    expect(response.statusCode).toBe(401);
  });

  it('assigns sequential codes per kind and never reuses them', async () => {
    const token = await tokenFor(env.app, 'eng-karim');
    expect((await registerTestDevice(env.app, token, 'mobile')).code).toBe('M01');
    expect((await registerTestDevice(env.app, token, 'mobile')).code).toBe('M02');
    expect((await registerTestDevice(env.app, token, 'desktop')).code).toBe('D01');
  });

  it('gives every device its own sync file key, derived from the master key', async () => {
    const token = await tokenFor(env.app, 'acc-mahmoud');
    const first = await registerTestDevice(env.app, token, 'web');
    const second = await registerTestDevice(env.app, token, 'web');
    expect(first.syncFileKeyHex).toHaveLength(64);
    expect(first.syncFileKeyHex).not.toBe(second.syncFileKeyHex);
    expect(first.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, DEV_COMPANY_ID, first.deviceId));
  });

  it('counts revoked devices so codes are never reused', async () => {
    const companyId = '00000000-0000-4000-8000-0000000000b1';
    const token = await tokenFor(env.app, 'revoker', companyId);
    const first = await registerTestDevice(env.app, token, 'mobile');
    expect(first.code).toBe('M01');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, first.deviceId));
    expect((await registerTestDevice(env.app, token, 'mobile')).code).toBe('M02');
  });

  it('assigns distinct codes under concurrent registration', async () => {
    const token = await tokenFor(env.app, 'racer', '00000000-0000-4000-8000-0000000000c1');
    const results = await Promise.all(Array.from({ length: 10 }, () => registerTestDevice(env.app, token, 'mobile')));
    const codes = results.map((r) => r.code).sort();
    expect(codes).toEqual(Array.from({ length: 10 }, (_, i) => `M${String(i + 1).padStart(2, '0')}`));
  });
});
