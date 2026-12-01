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

  it('rejects trust-all proxy ranges, out-of-range prefixes and empty lists', () => {
    for (const bad of ['0.0.0.0/0', '::/0', '10.0.0.0/33', 'fd00::/129', ',', ' , ', '10.0.0.0/08x', '10.0.0.0/-1']) {
      expect(() => loadConfig({ ...base, TRUST_PROXY: bad }), bad).toThrow('TRUST_PROXY');
    }
    for (const good of ['10.0.0.0/8', '127.0.0.1', 'loopback', 'uniquelocal']) {
      expect(loadConfig({ ...base, TRUST_PROXY: good }).trustProxy).toEqual([good]);
    }
  });

  it('accepts ENABLE_DEV_ROUTES only as unset, 0 or 1', () => {
    for (const bad of ['true', 'yes', '01', ' 1', 'on']) {
      expect(() => loadConfig({ ...base, ENABLE_DEV_ROUTES: bad }), bad).toThrow('ENABLE_DEV_ROUTES');
    }
    expect(loadConfig({ ...base, ENABLE_DEV_ROUTES: '0' }).devRoutes).toBeNull();
  });

  it('compares NODE_ENV to production case-insensitively', () => {
    const dev = { ...base, ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'x'.repeat(40) };
    expect(() => loadConfig({ ...dev, NODE_ENV: 'Production' })).toThrow('production');
    expect(() => loadConfig({ ...dev, NODE_ENV: 'PRODUCTION' })).toThrow('production');
  });

  it('throws when a required variable is unset', () => {
    for (const name of ['PS_JWT_SECRET_B64URL', 'SYNC_FILE_KEY_HEX', 'DATABASE_URL'] as const) {
      const { [name]: _removed, ...rest } = base;
      expect(() => loadConfig(rest), name).toThrow(name);
    }
  });

  it('lists the CORS origins exactly, with the dev web and the desktop app by default (M1c)', () => {
    expect(loadConfig(base).corsOrigins).toEqual(['http://localhost:8081', 'http://127.0.0.1:40031']);
    expect(loadConfig({ ...base, CORS_ORIGINS: 'https://app.example.com, http://127.0.0.1:40031' }).corsOrigins).toEqual(['https://app.example.com', 'http://127.0.0.1:40031']);
    expect(() => loadConfig({ ...base, CORS_ORIGINS: '*' })).toThrow('CORS_ORIGINS');
    expect(() => loadConfig({ ...base, CORS_ORIGINS: 'https://app.example.com/path' })).toThrow('CORS_ORIGINS');
  });

  it('takes the previous master keys as a list, newest first, each different from the current one and from each other (R-M6, D1)', () => {
    expect(loadConfig(base).previousSyncFileKeysHex).toEqual([]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: '' }).previousSyncFileKeysHex).toEqual([]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'cd'.repeat(32) }).previousSyncFileKeysHex).toEqual(['cd'.repeat(32)]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: `${'cd'.repeat(32)}, ${'ef'.repeat(32)}` }).previousSyncFileKeysHex).toEqual(['cd'.repeat(32), 'ef'.repeat(32)]);
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'ab'.repeat(32) })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: `${'cd'.repeat(32)},${'CD'.repeat(32)}` })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'xyz' })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
  });
});
