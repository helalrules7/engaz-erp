import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/schema';
import {
  auditLog,
  companies,
  createDb,
  devices,
  migrateDb,
  projects,
  refreshSessions,
  SYNCED_TABLES,
  users,
  withAppRole,
  withTenant,
  type Db,
} from '../src/index';
import { failsWith } from './sqlstate';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const projectA = '0193a0c4-0000-7000-8000-00000000a001';
const projectB = '0193a0c4-0000-7000-8000-00000000b001';
const ownerA = '0193a0c4-0000-7000-8000-00000000a0e1';

let container: StartedPostgreSqlContainer;
let db: Db;
let pool: pg.Pool;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18').withCommand(['postgres', '-c', 'wal_level=logical']).start();
  ({ db, pool } = createDb(container.getConnectionUri()));
  await migrateDb(db);
  await db.insert(companies).values([
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ]);
  await db.insert(projects).values([
    { id: projectA, companyId: A, code: 'P1', name: 'A1' },
    { id: projectB, companyId: B, code: 'P1', name: 'B1' },
  ]);
});

afterAll(async () => {
  await pool.end();
  await container.stop();
});

describe('row-level security', () => {
  it('shows a tenant only its own rows without any WHERE clause', async () => {
    const rows = await withTenant(db, A, (tx) => tx.select().from(projects));
    expect(rows.map((row) => row.id)).toEqual([projectA]);
  });

  it('refuses to write a row for another company', async () => {
    await expect(
      withTenant(db, A, (tx) => tx.insert(projects).values({ id: '0193a0c4-0000-7000-8000-00000000a002', companyId: B, code: 'X', name: 'x' })),
    ).rejects.toSatisfy(failsWith('42501'));
  });

  it('returns nothing to the app role when no company is set', async () => {
    expect(await withAppRole(db, (tx) => tx.select().from(projects))).toEqual([]);
  });

  it('enables RLS on every table that has company_id', async () => {
    const result = await db.execute<{ relname: string; relrowsecurity: boolean }>(sql`
      SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE c.relkind = 'r' AND (c.relname = 'companies' OR EXISTS (
        SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'company_id' AND NOT a.attisdropped))`);
    expect(result.rows.length).toBe(15);
    expect(result.rows.filter((row) => !row.relrowsecurity).map((row) => row.relname)).toEqual([]);
  });

  it('keeps audit_log append-only, even for the table owner', async () => {
    const id = '0193a0c4-0000-7000-8000-00000000a0a1';
    await withTenant(db, A, (tx) => tx.insert(auditLog).values({ id, companyId: A, userId: ownerA, action: 'test.insert' }));
    await expect(db.execute(sql`UPDATE audit_log SET action = 'test.changed' WHERE id = ${id}`)).rejects.toSatisfy(failsWith('42501'));
    await expect(db.execute(sql`DELETE FROM audit_log WHERE id = ${id}`)).rejects.toSatisfy(failsWith('42501'));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`UPDATE audit_log SET action = 'x' WHERE id = ${id}`))).rejects.toSatisfy(failsWith('42501'));
  });

  it('finds a login across tenants only through the SECURITY DEFINER lookup', async () => {
    await db.insert(users).values({ id: ownerA, companyId: A, email: 'Owner@A.test', displayName: 'o', role: 'owner', syncScope: 'full' });
    const found = await withAppRole(db, (tx) => tx.execute<{ user_id: string; company_id: string }>(sql`SELECT * FROM engaz_login_lookup('owner@a.test')`));
    expect(found.rows).toEqual([{ user_id: ownerA, company_id: A }]);
    expect(await withAppRole(db, (tx) => tx.select().from(users))).toEqual([]);
  });

  it('rejects a sync scope that does not match the role', async () => {
    await expect(
      db.insert(users).values({ id: '0193a0c4-0000-7000-8000-00000000a0e2', companyId: A, email: 'x@a.test', displayName: 'x', role: 'engineer', syncScope: 'full' }),
    ).rejects.toSatisfy(failsWith('23514'));
  });
});

describe('company settings (A10)', () => {
  it('keeps the role approval limits all set or all empty, never negative', async () => {
    await expect(db.update(companies).set({ approvalLimitAccountant: '100.00' }).where(eq(companies.id, A))).rejects.toSatisfy(failsWith('23514'));
    await expect(
      db
        .update(companies)
        .set({ approvalLimitAccountant: '-1.00', approvalLimitTreasurer: '0.00', approvalLimitStorekeeper: '0.00', approvalLimitEngineer: '0.00', approvalLimitsSetAt: new Date() })
        .where(eq(companies.id, A)),
    ).rejects.toSatisfy(failsWith('23514'));
    await db
      .update(companies)
      .set({ approvalLimitAccountant: '100000.00', approvalLimitTreasurer: '0.00', approvalLimitStorekeeper: '0.00', approvalLimitEngineer: '0.00', approvalLimitsSetAt: new Date() })
      .where(eq(companies.id, B));
    const [row] = await db.select().from(companies).where(eq(companies.id, B));
    expect(row?.approvalLimitAccountant).toBe('100000.00');
  });
});

describe('PowerSync publication', () => {
  it('publishes exactly the synced tables', async () => {
    const result = await db.execute<{ tablename: string }>(sql`SELECT tablename FROM pg_publication_tables WHERE pubname = 'powersync'`);
    expect(result.rows.map((row) => row.tablename).sort()).toEqual([...SYNCED_TABLES].sort());
  });
});

describe('hardening (M1c, M1a final review T4)', () => {
  it('never lets a pooled connection carry a company into withAppRole', async () => {
    const single = new pg.Pool({ connectionString: container.getConnectionUri(), max: 1 });
    const singleDb: Db = drizzle({ client: single, schema });
    try {
      await withTenant(singleDb, A, (tx) => tx.select().from(projects));
      // A careless session-level setting on the only connection of the pool:
      await singleDb.execute(sql`select set_config('app.company_id', ${A}, false)`);
      expect(await withAppRole(singleDb, (tx) => tx.select().from(projects))).toEqual([]);
      expect((await withTenant(singleDb, B, (tx) => tx.select().from(projects))).map((row) => row.id)).toEqual([projectB]);
    } finally {
      await single.end();
    }
  });

  it("cannot update or delete another company's rows: RLS hides them", async () => {
    const updated = await withTenant(db, A, (tx) => tx.update(projects).set({ name: 'taken' }).where(eq(projects.id, projectB)).returning({ id: projects.id }));
    expect(updated).toEqual([]);
    const deleted = await withTenant(db, A, (tx) => tx.delete(projects).where(eq(projects.id, projectB)).returning({ id: projects.id }));
    expect(deleted).toEqual([]);
    const [row] = await db.select().from(projects).where(eq(projects.id, projectB));
    expect(row?.name).toBe('B1');
  });

  it('refuses DELETE and TRUNCATE of audit_log to the app role', async () => {
    const id = '0193a0c4-0000-7000-8000-00000000a0a2';
    await withTenant(db, A, (tx) => tx.insert(auditLog).values({ id, companyId: A, userId: ownerA, action: 'test.insert' }));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`DELETE FROM audit_log WHERE id = ${id}`))).rejects.toSatisfy(failsWith('42501'));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`TRUNCATE audit_log`))).rejects.toSatisfy(failsWith('42501'));
  });

  it("finds a refresh session's company only through engaz_refresh_lookup", async () => {
    const userId = '0193a0c4-0000-7000-8000-00000000a0e3';
    const deviceId = '0193a0c4-0000-7000-8000-00000000a0d1';
    const sessionId = '0193a0c4-0000-7000-8000-00000000a051';
    await db.insert(users).values({ id: userId, companyId: A, email: 'lookup@a.test', displayName: 'l', role: 'auditor', syncScope: 'full' });
    await db.insert(devices).values({ id: deviceId, companyId: A, userId, kind: 'web', code: 'W91' });
    await db.insert(refreshSessions).values({ id: sessionId, companyId: A, userId, deviceId, tokenHash: 'hash-lookup-a', expiresAt: new Date(Date.now() + 86_400_000) });
    const found = await withAppRole(db, (tx) => tx.execute<{ session_id: string; company_id: string }>(sql`SELECT * FROM engaz_refresh_lookup('hash-lookup-a')`));
    expect(found.rows).toEqual([{ session_id: sessionId, company_id: A }]);
    expect(await withAppRole(db, (tx) => tx.select().from(refreshSessions))).toEqual([]);
  });

  it('refuses a set time with a missing role limit, and role limits with no set time (A10)', async () => {
    await expect(
      db
        .update(companies)
        .set({ approvalLimitAccountant: null, approvalLimitTreasurer: '0.00', approvalLimitStorekeeper: '0.00', approvalLimitEngineer: '0.00', approvalLimitsSetAt: new Date() })
        .where(eq(companies.id, A)),
    ).rejects.toSatisfy(failsWith('23514'));
    await expect(
      db
        .update(companies)
        .set({ approvalLimitAccountant: '1.00', approvalLimitTreasurer: '1.00', approvalLimitStorekeeper: '1.00', approvalLimitEngineer: '1.00', approvalLimitsSetAt: null })
        .where(eq(companies.id, A)),
    ).rejects.toSatisfy(failsWith('23514'));
  });

  it('refuses a negative per-user approval limit', async () => {
    await expect(
      db.insert(users).values({ id: '0193a0c4-0000-7000-8000-00000000a0e4', companyId: A, email: 'neg@a.test', displayName: 'n', role: 'accountant', syncScope: 'full', approvalLimit: '-0.01' }),
    ).rejects.toSatisfy(failsWith('23514'));
  });

  it('accepts a zero per-user approval limit', async () => {
    const id = '0193a0c4-0000-7000-8000-00000000a0e5';
    await db.insert(users).values({ id, companyId: A, email: 'zero@a.test', displayName: 'z', role: 'accountant', syncScope: 'full', approvalLimit: '0.00' });
    const [row] = await db.select().from(users).where(eq(users.id, id));
    expect(row?.approvalLimit).toBe('0.00');
  });
});
