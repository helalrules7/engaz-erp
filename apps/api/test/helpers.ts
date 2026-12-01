import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  cashBoxes,
  companies,
  createDb,
  migrateDb,
  projects as projectsTable,
  userCredentials,
  userProjects,
  users as usersTable,
  type Db,
} from '@engaz/db';
import { DEV_COMPANY_ID, newId, ROLES, syncScopeFor, type CashBoxKind, type DeviceKind, type Role } from '@engaz/domain';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../src/app';
import { hashPassword } from '../src/auth/passwords';
import type { ApiConfig } from '../src/config';

export const TEST_DEV_SECRET = 'test-dev-secret-0123456789abcdef0123';
export const TEST_PASSWORD = 'test-password-123';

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
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
  corsOrigins: ['http://localhost:8081'],
  previousSyncFileKeysHex: [],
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

export interface SeededCompany {
  companyId: string;
  users: Record<Role, string>;
  emails: Record<Role, string>;
  projects: { p1: string; p2: string };
}

let passwordHash: Promise<string> | undefined;

/**
 * One user per role (password TEST_PASSWORD), two projects, and the engineer scoped to p1. Runs as the superuser.
 * No user has an approval override and the company has no role limits yet (A10), so every non-owner starts at 0.00.
 */
export async function seedTestCompany(db: Db, companyId: string = DEV_COMPANY_ID): Promise<SeededCompany> {
  passwordHash ??= hashPassword(TEST_PASSWORD);
  const hash = await passwordHash;
  const tag = newId().slice(-6);
  await db.insert(companies).values({ id: companyId, name: `Company ${tag}` }).onConflictDoNothing();
  const projects = { p1: newId(), p2: newId() };
  await db.insert(projectsTable).values([
    { id: projects.p1, companyId, code: `P1-${tag}`, name: 'Project 1' },
    { id: projects.p2, companyId, code: `P2-${tag}`, name: 'Project 2' },
  ]);
  const users = {} as Record<Role, string>;
  const emails = {} as Record<Role, string>;
  for (const role of ROLES) {
    const id = newId();
    users[role] = id;
    emails[role] = `${role}-${tag}@engaz.test`;
    await db.insert(usersTable).values({
      id,
      companyId,
      email: emails[role],
      displayName: role,
      role,
      syncScope: syncScopeFor(role),
      approvalLimit: null,
    });
    await db.insert(userCredentials).values({ userId: id, companyId, passwordHash: hash });
  }
  await db.insert(userProjects).values({ id: newId(), companyId, userId: users.engineer, projectId: projects.p1 });
  return { companyId, users, emails, projects };
}

export interface TestSession {
  token: string;
  refreshToken: string;
  userId: string;
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
  role: Role;
}

export async function loginAs(app: FastifyInstance, seeded: SeededCompany, role: Role, kind: DeviceKind = 'mobile'): Promise<TestSession> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifier: seeded.emails[role], password: TEST_PASSWORD, device: { kind } },
  });
  if (response.statusCode !== 200) throw new Error(`loginAs failed: ${response.statusCode} ${response.body}`);
  const body = response.json() as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; companyId: string };
    device: { id: string; code: string };
    syncFileKeyHex: string;
  };
  return {
    token: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    deviceId: body.device.id,
    code: body.device.code,
    companyId: body.user.companyId,
    syncFileKeyHex: body.syncFileKeyHex,
    role,
  };
}

/** A cash box owned by the session's device, inserted directly (the admin route comes in Task 10). */
export async function addCashBox(
  db: Db,
  session: TestSession,
  options: { kind?: CashBoxKind; accountCode?: string; projectId?: string | null } = {},
): Promise<string> {
  const id = newId();
  await db.insert(cashBoxes).values({
    id,
    companyId: session.companyId,
    name: `box-${id.slice(-4)}`,
    kind: options.kind ?? 'cash',
    accountCode: options.accountCode ?? '1101-SITE',
    projectId: options.projectId ?? null,
    ownerDeviceId: session.deviceId,
    ownerUserId: session.userId,
  });
  return id;
}
