import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '@alatif/db';
import { buildApp } from '../src/app';
import { registerTestDevice, startTestEnv, testConfig, tokenFor, type TestEnv } from './helpers';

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
  it('requires x-dev-secret when a secret is configured', async () => {
    const { db, pool } = createDb('postgres://unused:unused@127.0.0.1:1/unused');
    const app = buildApp({ db, cfg: { ...testConfig, devRoutesSecret: 's3cret' } });
    const payload = { userId: 'u1', companyId: '00000000-0000-4000-8000-000000000001' };
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload })).statusCode).toBe(401);
    const ok = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': 's3cret' } });
    expect(ok.statusCode).toBe(200);
    await app.close();
    await pool.end();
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

  it('returns the sync file key used for offline exports', async () => {
    const token = await tokenFor(env.app, 'acc-mahmoud');
    expect((await registerTestDevice(env.app, token, 'web')).syncFileKeyHex).toHaveLength(64);
  });
});
