import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, migrateDb, type Db } from '@alatif/db';
import { DEV_COMPANY_ID, type DeviceKind } from '@alatif/domain';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../src/app';
import type { ApiConfig } from '../src/config';

export const testConfig: ApiConfig = {
  databaseUrl: 'set-by-testcontainers',
  jwtSecretB64Url: 'ZGV2LXNlY3JldC1kZXYtc2VjcmV0LWRldi1zZWNyZXQtMTI',
  jwtAudience: 'alatif-dev',
  powersyncUrl: 'http://localhost:8080',
  syncFileKeyHex: '11'.repeat(32),
  enableDevRoutes: true,
  devRoutesSecret: null,
};

export interface TestEnv {
  app: FastifyInstance;
  db: Db;
  pool: pg.Pool;
  container: StartedPostgreSqlContainer;
  stop: () => Promise<void>;
}

export async function startTestEnv(cfg: ApiConfig = testConfig): Promise<TestEnv> {
  const container = await new PostgreSqlContainer('postgres:18').start();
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
  const response = await app.inject({ method: 'POST', url: '/api/dev/token', payload: { userId, companyId } });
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
