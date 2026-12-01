import { isIP } from 'node:net';

export interface ApiConfig {
  databaseUrl: string;
  host: string;
  port: number;
  /** The proxy addresses Fastify trusts; false = no proxy. Never true and never a hop count (review I6). */
  trustProxy: string[] | false;
  jwtSecretB64Url: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  authRateLimitPerMinute: number;
  /** Master key (32 bytes hex). Each device's sync-file key is derived from it (packages/sync deriveDeviceSyncKey). */
  syncFileKeyHex: string;
  /**
   * R-M6 + D1 (review I2): the masters before the rotations, newest first, kept while a device may still bring a sync
   * file or an escrow copy sealed with one of them (infra/server/master-key.sh drop decides when one may go); else empty.
   */
  previousSyncFileKeysHex: string[];
  ingestLockTimeoutMs: number;
  /** null = /api/dev/* not registered. */
  devRoutes: { secret: string } | null;
  /** Browser origins that may call the API (CORS). Native apps send no Origin; the server's web is same-origin. */
  corsOrigins: string[];
}

/** The Expo web dev server and the desktop app's own origin (apps/desktop, port 40031). */
export const DEFAULT_CORS_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:40031'];

/** M0 report (cors origin:true): exact origins only, never a wildcard, a path or another scheme. */
function parseCorsOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === '') return DEFAULT_CORS_ORIGINS;
  const origins = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  for (const origin of origins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS has a value that is not an origin: ${origin}`);
    }
    if (parsed.origin !== origin || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
      throw new Error(`CORS_ORIGINS must list exact origins such as https://example.com, not ${origin}`);
    }
  }
  return origins;
}

/** Names proxy-addr understands: loopback, link-local and the private ranges (IPv4 and IPv6). */
const PROXY_RANGE_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);

/**
 * Review I6: "trust every hop" (true) makes request.ip the left-most X-Forwarded-For value, which the client writes,
 * so the per-IP rate limit (A2) would not hold. A hop count does not help either: Fastify 5.12 fails closed on a
 * number and trusts no hop, so every client would share the proxy's address. Only explicit addresses: staging uses
 * `uniquelocal` (the nginx on the host reaches the container from the Docker bridge, a private address).
 */
function parseTrustProxy(raw: string | undefined): string[] | false {
  if (raw === undefined || raw.trim() === '') return false;
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  if (entries.length === 0) throw new Error('TRUST_PROXY lists no proxy address');
  const valid = entries.every((entry) => {
    if (PROXY_RANGE_NAMES.has(entry)) return true;
    const [address = '', bits, extra] = entry.split('/');
    const family = isIP(address);
    if (extra !== undefined || family === 0) return false;
    if (bits === undefined) return true;
    if (!/^\d{1,3}$/.test(bits)) return false;
    const prefix = Number.parseInt(bits, 10);
    if (prefix === 0) throw new Error(`TRUST_PROXY must not trust every address (${entry}); list the real proxy range`);
    return prefix <= (family === 4 ? 32 : 128);
  });
  if (!valid) throw new Error('TRUST_PROXY must list proxy IPs, CIDRs (IPv4 /1-32, IPv6 /1-128) or loopback/linklocal/uniquelocal (never true, never a hop count)');
  return entries;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  const positiveInt = (name: string, fallback: number): number => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
    return value;
  };

  const jwtSecretB64Url = required('PS_JWT_SECRET_B64URL');
  if (Buffer.from(jwtSecretB64Url, 'base64url').length < 32) throw new Error('PS_JWT_SECRET_B64URL must decode to at least 32 bytes');
  const syncFileKeyHex = required('SYNC_FILE_KEY_HEX');
  if (!/^[0-9a-f]{64}$/i.test(syncFileKeyHex)) throw new Error('SYNC_FILE_KEY_HEX must be 64 hex characters');
  const previousRaw = env.SYNC_FILE_KEY_PREVIOUS_HEX?.trim() ?? '';
  const previousSyncFileKeysHex = previousRaw === '' ? [] : previousRaw.split(',').map((entry) => entry.trim());
  const seen = new Set([syncFileKeyHex.toLowerCase()]);
  for (const previous of previousSyncFileKeysHex) {
    if (!/^[0-9a-f]{64}$/i.test(previous)) throw new Error('SYNC_FILE_KEY_PREVIOUS_HEX must list 64-hex keys, newest first, separated by commas (or be empty)');
    if (seen.has(previous.toLowerCase())) throw new Error('SYNC_FILE_KEY_PREVIOUS_HEX must not repeat a key or hold SYNC_FILE_KEY_HEX');
    seen.add(previous.toLowerCase());
  }

  let devRoutes: ApiConfig['devRoutes'] = null;
  if (env.ENABLE_DEV_ROUTES !== undefined && env.ENABLE_DEV_ROUTES !== '0' && env.ENABLE_DEV_ROUTES !== '1') {
    throw new Error('ENABLE_DEV_ROUTES must be unset, 0 or 1');
  }
  if (env.ENABLE_DEV_ROUTES === '1') {
    if (env.NODE_ENV?.toLowerCase() === 'production') throw new Error('ENABLE_DEV_ROUTES is not allowed in production');
    const secret = env.DEV_ROUTES_SECRET ?? '';
    if (secret.length < 32) throw new Error('ENABLE_DEV_ROUTES=1 needs DEV_ROUTES_SECRET with at least 32 characters');
    devRoutes = { secret };
  }

  return {
    databaseUrl: required('DATABASE_URL'),
    host: env.API_HOST || '127.0.0.1',
    port: positiveInt('API_PORT', 3000),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    jwtSecretB64Url,
    jwtAudience: env.JWT_AUDIENCE || 'engaz-dev',
    accessTokenTtlSeconds: positiveInt('ACCESS_TOKEN_TTL_SECONDS', 900),
    refreshTokenTtlDays: positiveInt('REFRESH_TOKEN_TTL_DAYS', 30),
    authRateLimitPerMinute: positiveInt('AUTH_RATE_LIMIT_PER_MINUTE', 10),
    syncFileKeyHex,
    previousSyncFileKeysHex,
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
    devRoutes,
    corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
  };
}
