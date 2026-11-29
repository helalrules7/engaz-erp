import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { auditLog, companies, createDb, migrateDb, projects, SYNCED_TABLES, users, withAppRole, withTenant, type Db } from '../src/index';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const projectA = '0193a0c4-0000-7000-8000-00000000a001';
const projectB = '0193a0c4-0000-7000-8000-00000000b001';
const ownerA = '0193a0c4-0000-7000-8000-00000000a0e1';

let container: StartedPostgreSqlContainer;
let db: Db;
let pool: pg.Pool;

function sqlStateOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') return record.code;
  return record.cause !== undefined ? sqlStateOf(record.cause) : null;
}

const failsWith = (code: string) => (error: unknown) => sqlStateOf(error) === code;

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
