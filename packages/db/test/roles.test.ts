import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { companies, createDb, migrateDb, projects, withTenant, type Db } from '../src/index';
import { failsWith } from './sqlstate';

const A = '00000000-0000-4000-8000-0000000000a1';
const PROJECT = '0193a0c4-0000-7000-8000-00000000a001';
const API_PASSWORD = 'api-role-test-password-0123456789';
const SYNC_PASSWORD = 'sync-role-test-password-0123456789';
const ROLES_SQL = readFileSync(new URL('../sql/server-roles.sql', import.meta.url), 'utf8');

let container: StartedPostgreSqlContainer;
const pools: { end(): Promise<void> }[] = [];
let owner: Db;
let api: Db;
let sync: Db;

function connect(user?: string, password?: string): Db {
  const url = new URL(container.getConnectionUri());
  if (user && password) {
    url.username = user;
    url.password = password;
  }
  const { db, pool } = createDb(url.toString());
  pools.push(pool);
  return db;
}

/** Runs the script the way the server does: psql as the owner, passwords only in the environment. */
async function runRolesScriptWith(env: string): Promise<{ exitCode: number; output: string }> {
  const command = `${env} psql -v ON_ERROR_STOP=1 -U ${container.getUsername()} -d ${container.getDatabase()} -f /engaz/server-roles.sql`;
  return container.exec(['sh', '-c', command]);
}

async function runRolesScript(): Promise<void> {
  const result = await runRolesScriptWith(`ENGAZ_API_DB_PASSWORD='${API_PASSWORD}' ENGAZ_POWERSYNC_DB_PASSWORD='${SYNC_PASSWORD}'`);
  if (result.exitCode !== 0) throw new Error(`server-roles.sql failed:\n${result.output}`);
}

/** A type, not an interface: drizzle's execute<T> wants a Record<string, unknown>, and an interface is not one. */
type RoleRow = {
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolbypassrls: boolean;
  rolreplication: boolean;
  owned: number;
};

async function role(name: string): Promise<RoleRow> {
  const result = await owner.execute<RoleRow>(sql`
    SELECT r.rolcanlogin, r.rolsuper, r.rolbypassrls, r.rolreplication,
      ((SELECT count(*) FROM pg_class c WHERE c.relowner = r.oid) + (SELECT count(*) FROM pg_proc p WHERE p.proowner = r.oid))::int AS owned
    FROM pg_roles r WHERE r.rolname = ${name}`);
  const row = result.rows[0];
  if (!row) throw new Error(`role ${name} is missing`);
  return row;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18')
    .withCommand(['postgres', '-c', 'wal_level=logical'])
    .withCopyContentToContainer([{ content: ROLES_SQL, target: '/engaz/server-roles.sql' }])
    .start();
  owner = connect();
  await migrateDb(owner);
  await runRolesScript();
  await owner.insert(companies).values({ id: A, name: 'A' });
  await owner.insert(projects).values({ id: PROJECT, companyId: A, code: 'P1', name: 'A1' });
  api = connect('engaz_api', API_PASSWORD);
  sync = connect('engaz_powersync', SYNC_PASSWORD);
});

afterAll(async () => {
  for (const pool of pools) await pool.end();
  await container.stop();
});

describe('database roles (M1c, M1a final review T4)', () => {
  it('keeps engaz_app a group role: no login, never above RLS, owns nothing', async () => {
    expect(await role('engaz_app')).toEqual({ rolcanlogin: false, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
  });

  it('gives the API login role only engaz_app: it owns nothing and cannot change a table', async () => {
    expect(await role('engaz_api')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
    const member = await owner.execute<{ member: boolean }>(sql`SELECT pg_has_role('engaz_api', 'engaz_app', 'MEMBER') AS member`);
    expect(member.rows[0]?.member).toBe(true);
    await expect(api.execute(sql`ALTER TABLE projects ADD COLUMN stray integer`)).rejects.toSatisfy(failsWith('42501'));
  });

  it('lets the API role see company data only through withTenant, and use the login lookup', async () => {
    expect(await api.select().from(projects)).toEqual([]);
    expect((await withTenant(api, A, (tx) => tx.select().from(projects))).map((row) => row.id)).toEqual([PROJECT]);
    expect((await api.execute(sql`SELECT * FROM engaz_login_lookup('nobody@a.test')`)).rows).toEqual([]);
  });

  it('gives the PowerSync role a read of the published tables for its first snapshot and nothing to write', async () => {
    expect(await role('engaz_powersync')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: true, rolreplication: true, owned: 0 });
    expect((await sync.select().from(projects)).map((row) => row.id)).toEqual([PROJECT]);
    await expect(sync.insert(projects).values({ id: '0193a0c4-0000-7000-8000-00000000a002', companyId: A, code: 'P2', name: 'x' })).rejects.toSatisfy(failsWith('42501'));
  });

  it('gives the PowerSync role no SELECT on unpublished tables (review I4)', async () => {
    for (const table of ['user_credentials', 'refresh_sessions']) {
      await expect(sync.execute(sql`SELECT count(*) FROM ${sql.identifier(table)}`)).rejects.toSatisfy(failsWith('42501'));
    }
    const granted = await owner.execute<{ name: string }>(
      sql`SELECT table_name AS name FROM information_schema.role_table_grants WHERE grantee = 'engaz_powersync' AND privilege_type = 'SELECT' ORDER BY 1`,
    );
    const published = await owner.execute<{ name: string }>(sql`SELECT tablename AS name FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY 1`);
    expect(published.rows.length).toBeGreaterThan(0);
    expect(granted.rows.map((row) => row.name)).toEqual(published.rows.map((row) => row.name));
  });

  it('runs again on a redeploy without changing anything, and takes back every old grant first', async () => {
    await owner.execute(sql`GRANT SELECT ON user_credentials, refresh_sessions TO engaz_powersync`);
    await runRolesScript();
    expect(await role('engaz_api')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
    expect(await role('engaz_powersync')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: true, rolreplication: true, owned: 0 });
    for (const table of ['user_credentials', 'refresh_sessions']) {
      await expect(sync.execute(sql`SELECT count(*) FROM ${sql.identifier(table)}`)).rejects.toSatisfy(failsWith('42501'));
    }
    const granted = await owner.execute<{ name: string }>(
      sql`SELECT table_name AS name FROM information_schema.role_table_grants WHERE grantee = 'engaz_powersync' AND privilege_type = 'SELECT' ORDER BY 1`,
    );
    const published = await owner.execute<{ name: string }>(sql`SELECT tablename AS name FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY 1`);
    expect(granted.rows.map((row) => row.name)).toEqual(published.rows.map((row) => row.name));
  });

  it('stops without echoing the API password when the PowerSync password is unset', async () => {
    const result = await runRolesScriptWith(`ENGAZ_API_DB_PASSWORD='${API_PASSWORD}'`);
    expect(result.exitCode).not.toBe(0);
    expect(result.output).toContain('ENGAZ_POWERSYNC_DB_PASSWORD is not set');
    // psql's error window is about 30 characters, so look for the tail of the password, not the whole of it.
    expect(result.output).not.toContain(API_PASSWORD.slice(-12));
  });
});
