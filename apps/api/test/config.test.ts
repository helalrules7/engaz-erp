import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5433/engaz',
  PS_JWT_SECRET_B64URL: Buffer.alloc(32, 7).toString('base64url'),
  SYNC_FILE_KEY_HEX: 'ab'.repeat(32),
};

describe('loadConfig', () => {
  it('binds 127.0.0.1 and keeps dev routes off by default', () => {
    const cfg = loadConfig(base);
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(3000);
    expect(cfg.devRoutes).toBeNull();
    expect(cfg.accessTokenTtlSeconds).toBe(900);
    expect(cfg.refreshTokenTtlDays).toBe(30);
    expect(cfg.authRateLimitPerMinute).toBe(10);
    expect(cfg.trustProxy).toBe(false);
  });

  it('parses TRUST_PROXY as proxy addresses only, never trust-everything or a hop count (review I6)', () => {
    expect(loadConfig({ ...base, TRUST_PROXY: 'uniquelocal' }).trustProxy).toEqual(['uniquelocal']);
    expect(loadConfig({ ...base, TRUST_PROXY: '2001:db8::1, 2001:db8:1::/48' }).trustProxy).toEqual(['2001:db8::1', '2001:db8:1::/48']);
    expect(() => loadConfig({ ...base, TRUST_PROXY: 'true' })).toThrow('TRUST_PROXY');
    expect(() => loadConfig({ ...base, TRUST_PROXY: '1' })).toThrow('TRUST_PROXY');
  });

  it('keeps dev routes off when only a secret is set', () => {
    expect(loadConfig({ ...base, DEV_ROUTES_SECRET: 'x'.repeat(40) }).devRoutes).toBeNull();
  });

  it('refuses ENABLE_DEV_ROUTES without a 32-character secret', () => {
    expect(() => loadConfig({ ...base, ENABLE_DEV_ROUTES: '1' })).toThrow('DEV_ROUTES_SECRET');
    expect(() => loadConfig({ ...base, ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'short' })).toThrow('DEV_ROUTES_SECRET');
  });

  it('refuses dev routes in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'x'.repeat(40) })).toThrow('production');
  });

  it('enables dev routes only with the flag and a long secret', () => {
    expect(loadConfig({ ...base, ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'x'.repeat(40) }).devRoutes).toEqual({ secret: 'x'.repeat(40) });
  });

  it('rejects a short JWT secret, a malformed sync key and a bad port', () => {
    expect(() => loadConfig({ ...base, PS_JWT_SECRET_B64URL: 'c2hvcnQ' })).toThrow('PS_JWT_SECRET_B64URL');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_HEX: 'zz' })).toThrow('SYNC_FILE_KEY_HEX');
    expect(() => loadConfig({ ...base, API_PORT: 'abc' })).toThrow('API_PORT');
  });
});
