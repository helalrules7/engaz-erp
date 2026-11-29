import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, migrateDb, type Db } from '@engaz/db';
import { DEV_COMPANY_ID, type DeviceKind } from '@engaz/domain';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../src/app';
import type { ApiConfig } from '../src/config';

export const TEST_DEV_SECRET = 'test-dev-secret-0123456789abcdef0123';

export const testConfig: ApiConfig = {
  databaseUrl: 'set-by-testcontainers',
  host: '127.0.0.1',
  port: 0,
  trustProxy: false,
  jwtSecretB64Url: 'ZGV2LXNlY3JldC1kZXYtc2VjcmV0LWRldi1zZWNyZXQtMTI',
  jwtAudience: 'engaz-dev',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  authRateLimitPerMinute: 10_000,
  powersyncUrl: 'http://localhost:8080',
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
  devRoutes: { secret: TEST_DEV_SECRET },
};

export interface TestEnv {
  app: FastifyInstance;
  db: Db;
  pool: pg.Pool;
  container: StartedPostgreSqlContainer;
  stop: () => Promise<void>;
}

export async function startTestEnv(cfg: ApiConfig = testConfig): Promise<TestEnv> {
  const container = await new PostgreSqlContainer('postgres:18').withCommand(['postgres', '-c', 'wal_level=logical']).start();
  const { db, pool } = createDb(container.getConnectionUri());
  await migrateDb(db);
  const app = buildApp({ db, cfg });
  await app.ready();
  return {
    app,
    db,
    pool,
    container,
    stop: async () => {
      await app.close();
      await pool.end();
      await container.stop();
    },
  };
}

export async function tokenFor(app: FastifyInstance, userId: string, companyId = DEV_COMPANY_ID): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/dev/token',
    headers: { 'x-dev-secret': TEST_DEV_SECRET },
    payload: { userId, companyId },
  });
  if (response.statusCode !== 200) throw new Error(`tokenFor failed: ${response.statusCode} ${response.body}`);
  return (response.json() as { token: string }).token;
}

export interface TestDevice {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export async function registerTestDevice(app: FastifyInstance, token: string, kind: DeviceKind): Promise<TestDevice> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/devices/register',
    headers: { authorization: `Bearer ${token}` },
    payload: { kind },
  });
  if (response.statusCode !== 200) throw new Error(`registerTestDevice failed: ${response.statusCode} ${response.body}`);
  return response.json() as TestDevice;
}
