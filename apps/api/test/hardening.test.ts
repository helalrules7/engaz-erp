import { createDb } from '@engaz/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { errorForLog } from '../src/errors';
import { startTestEnv, testConfig, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv({ ...testConfig, corsOrigins: ['https://app.example.com'] });
});

afterAll(async () => {
  await env.stop();
});

describe('API hardening (M1c)', () => {
  it('answers CORS only for the configured origins (M0 report: cors origin:true)', async () => {
    const preflight = (origin: string) =>
      env.app.inject({ method: 'OPTIONS', url: '/api/auth/login', headers: { origin, 'access-control-request-method': 'POST' } });
    expect((await preflight('https://app.example.com')).headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect((await preflight('https://elsewhere.example.net')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it("never shows Fastify's internal error codes (M0 report)", async () => {
    const textPlain = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'text/plain' }, payload: 'x' });
    expect(textPlain.statusCode).toBe(415);
    expect(textPlain.json()).toEqual({ error: 'unsupported_media_type' });
    const broken = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json' }, payload: '{"identifier":' });
    expect(broken.statusCode).toBe(400);
    expect(broken.json()).toEqual({ error: 'bad_request' });
    const missing = await env.app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'not_found' });
  });

  it('drops a __proto__ key and goes on, instead of refusing the whole body (decision C9, M1a T12)', async () => {
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"__proto__":{"admin":true},"identifier":"nobody@engaz.test","password":"wrong-password-1","device":{"kind":"web"}}',
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'invalid_credentials' });
  });

  it('says ready only while the database answers', async () => {
    expect((await env.app.inject({ method: 'GET', url: '/api/ready' })).json()).toEqual({ ok: true });
    const { db, pool } = createDb('postgres://engaz:nothing@127.0.0.1:1/engaz');
    const offline = buildApp({ db, cfg: testConfig });
    try {
      const response = await offline.inject({ method: 'GET', url: '/api/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: 'db_unavailable' });
    } finally {
      await offline.close();
      await pool.end();
    }
  });

  it('keeps query parameters and row values out of a logged error (M1a final review: secrets in logs)', () => {
    const cause = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505', detail: 'Key (email)=(owner@x.test) already exists.' });
    const error = Object.assign(new Error('Failed query: select * from engaz_login_lookup($1)\nparams: owner@x.test'), { cause });
    const logged = JSON.stringify(errorForLog(error));
    expect(logged).not.toContain('owner@x.test');
    expect(logged).toContain('engaz_login_lookup');
    expect(logged).toContain('23505');
  });
});
