import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  auditLog,
  cashBoxes,
  companies,
  devices,
  journalEntries,
  journalLines,
  paymentVouchers,
  periods,
  projects,
  userProjects,
  users,
  warehouses,
} from '@engaz/db';
import { AppSchema } from '@engaz/db/client-schema';
import { journalEntryId, journalLineId, newId, ROLES, syncScopeFor, toMoney, type Role } from '@engaz/domain';
import { issueAccessToken } from '../src/auth/tokens';
import { testConfig } from './helpers';
import { startSyncStack, type SyncStack } from './powersync-stack';

const A = newId();
const B = newId();
const userIds = Object.fromEntries(ROLES.map((role) => [role, newId()])) as Record<Role, string>;
const deviceIds = Object.fromEntries(ROLES.map((role) => [role, newId()])) as Record<Role, string>;
const p1 = newId();
const p2 = newId();
const pB = newId();
const mainBox = newId();
const custodyBox = newId();
const bankBox = newId();
const v1 = newId();
const v2 = newId();
const v3 = newId();
const vB = newId();
/** Written by the engineer's own device on p2, outside the engineer's projects (A15: held out_of_scope). */
const vE = newId();

let stack: SyncStack;
const clients = new Map<Role, PowerSyncDatabase>();
const dirs: string[] = [];

/** A8: what every role's device must hold after its first sync, and nothing more. */
const EVERYTHING = { companies: 1, users: 6, user_projects: 1, periods: 1, projects: 2, cash_boxes: 3, warehouses: 2, payment_vouchers: 4, journal_entries: 1, journal_lines: 2, audit_log: 1 };
const EXPECTED: Record<Role, Record<string, number>> = {
  owner: EVERYTHING,
  accountant: EVERYTHING,
  auditor: EVERYTHING,
  treasurer: { companies: 1, users: 1, user_projects: 0, periods: 1, projects: 2, cash_boxes: 3, warehouses: 0, payment_vouchers: 4, journal_entries: 0, journal_lines: 0, audit_log: 0 },
  storekeeper: { companies: 1, users: 1, user_projects: 0, periods: 1, projects: 2, cash_boxes: 0, warehouses: 1, payment_vouchers: 0, journal_entries: 0, journal_lines: 0, audit_log: 0 },
  engineer: { companies: 1, users: 1, user_projects: 1, periods: 1, projects: 1, cash_boxes: 1, warehouses: 0, payment_vouchers: 2, journal_entries: 0, journal_lines: 0, audit_log: 0 },
};

function voucher(id: string, companyId: string, deviceId: string, projectId: string | null) {
  return { id, companyId, deviceId, status: 'draft', docDate: '2026-11-20', amount: '10.00', cashAccount: '1101', expenseAccount: '5201', projectId };
}

async function seed(): Promise<void> {
  const db = stack.db;
  await db.insert(companies).values([
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ]);
  await db.insert(users).values([
    ...ROLES.map((role) => ({ id: userIds[role], companyId: A, email: `${role}-${A}@engaz.test`, displayName: role, role, syncScope: syncScopeFor(role) })),
    { id: newId(), companyId: B, email: `owner-${B}@engaz.test`, displayName: 'b', role: 'owner', syncScope: 'full' },
  ]);
  await db.insert(devices).values(
    ROLES.map((role, index) => ({ id: deviceIds[role], companyId: A, userId: userIds[role], kind: 'mobile', code: `M${String(index + 1).padStart(2, '0')}` })),
  );
  await db.insert(projects).values([
    { id: p1, companyId: A, code: 'P1', name: 'p1' },
    { id: p2, companyId: A, code: 'P2', name: 'p2' },
    { id: pB, companyId: B, code: 'P1', name: 'b1' },
  ]);
  await db.insert(userProjects).values({ id: newId(), companyId: A, userId: userIds.engineer, projectId: p1 });
  await db.insert(periods).values([
    { id: newId(), companyId: A, year: 2026, month: 11, status: 'open' },
    { id: newId(), companyId: B, year: 2026, month: 11, status: 'open' },
  ]);
  await db.insert(cashBoxes).values([
    { id: mainBox, companyId: A, name: 'main', kind: 'cash', accountCode: '1101', ownerDeviceId: deviceIds.treasurer, ownerUserId: userIds.treasurer },
    { id: custodyBox, companyId: A, name: 'custody', kind: 'custody', accountCode: '1301', projectId: p1, ownerDeviceId: deviceIds.engineer, ownerUserId: userIds.engineer },
    { id: bankBox, companyId: A, name: 'bank', kind: 'bank', accountCode: '1201', ownerDeviceId: deviceIds.accountant, ownerUserId: userIds.accountant },
  ]);
  await db.insert(warehouses).values([
    { id: newId(), companyId: A, name: 'w1', ownerDeviceId: deviceIds.storekeeper, ownerUserId: userIds.storekeeper },
    { id: newId(), companyId: A, name: 'w2' },
  ]);
  await db.insert(paymentVouchers).values([
    voucher(v1, A, deviceIds.treasurer, p1),
    voucher(v2, A, deviceIds.treasurer, p2),
    voucher(v3, A, deviceIds.treasurer, null),
    voucher(vB, B, newId(), pB),
    voucher(vE, A, deviceIds.engineer, p2),
  ]);
  const entryId = journalEntryId(v1, 1);
  await db.insert(journalEntries).values({ id: entryId, companyId: A, documentId: v1, postingVersion: 1, entryDate: '2026-11-20' });
  await db.insert(journalLines).values([
    { id: journalLineId(entryId, 1), companyId: A, entryId, lineNo: 1, account: '5201', projectId: p1, debit: '10.00', credit: '0.00' },
    { id: journalLineId(entryId, 2), companyId: A, entryId, lineNo: 2, account: '1101', projectId: null, debit: '0.00', credit: '10.00' },
  ]);
  await db.insert(auditLog).values({ id: newId(), companyId: A, userId: userIds.treasurer, deviceId: deviceIds.treasurer, action: 'pv.create', tableName: 'payment_vouchers', rowId: v1 });
}

async function syncedClient(role: Role): Promise<PowerSyncDatabase> {
  const dir = mkdtempSync(join(tmpdir(), `engaz-streams-${role}-`));
  dirs.push(dir);
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${role}.db`, dbLocation: dir } });
  await db.init();
  const { token } = await issueAccessToken(testConfig, {
    sub: userIds[role],
    company_id: A,
    device_id: deviceIds[role],
    role,
    project_ids: role === 'engineer' ? [p1] : [],
  });
  await db.connect(
    { fetchCredentials: async () => ({ endpoint: stack.powersyncUrl, token }), uploadData: async () => undefined },
    { connectionMethod: SyncStreamConnectionMethod.HTTP },
  );
  await db.waitForFirstSync();
  clients.set(role, db);
  return db;
}

async function count(db: PowerSyncDatabase, table: string): Promise<number> {
  return (await db.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)).n;
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 60_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('timed out waiting for the sync scope to change');
}

beforeAll(async () => {
  stack = await startSyncStack();
  await seed();
}, 240_000);

afterAll(async () => {
  for (const db of clients.values()) {
    await db.disconnect().catch(() => undefined);
    await db.close().catch(() => undefined);
  }
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  await stack?.stop();
});

describe('Sync Streams per role (spec 5.9, A8)', () => {
  it.each(ROLES)(
    'a %s device receives exactly its scoped rows and nothing from another company',
    async (role) => {
      const db = await syncedClient(role);
      for (const [table, expected] of Object.entries(EXPECTED[role])) {
        expect(await count(db, table), `${role}.${table}`).toBe(expected);
      }
      expect((await db.get<{ n: number }>('SELECT count(*) AS n FROM payment_vouchers WHERE company_id = ?', [B])).n).toBe(0);
    },
    120_000,
  );

  it('gives the engineer the voucher of their project and every voucher its own device wrote (review I8)', async () => {
    const rows = await clients.get('engineer')!.getAll<{ id: string }>('SELECT id FROM payment_vouchers');
    expect(rows.map((row) => row.id).sort()).toEqual([v1, vE].sort());
  });
});

describe('scope changes reach devices without a new token', () => {
  it('removes company data from a user who gets disabled', async () => {
    const db = clients.get('accountant')!;
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.accountant));
    await waitFor(async () => (await count(db, 'payment_vouchers')) === 0);
    expect(await count(db, 'journal_lines')).toBe(0);
  }, 120_000);

  it('adds a project to an engineer and its vouchers follow', async () => {
    const db = clients.get('engineer')!;
    await stack.db.insert(userProjects).values({ id: newId(), companyId: A, userId: userIds.engineer, projectId: p2 });
    // v1, v2 and vE (vE was already there through own_device_vouchers; one row, not two).
    await waitFor(async () => (await count(db, 'payment_vouchers')) === 3);
    expect(await count(db, 'projects')).toBe(2);
  }, 120_000);

  it('sends the owner role limits to every device in the company row (A10)', async () => {
    await stack.db
      .update(companies)
      .set({ approvalLimitAccountant: '100000.00', approvalLimitTreasurer: '20000.00', approvalLimitStorekeeper: '0.00', approvalLimitEngineer: '5000.00', approvalLimitsSetAt: new Date() })
      .where(eq(companies.id, A));
    const read = async (role: Role, column: string): Promise<string | null> => {
      const row = await clients.get(role)!.getOptional<{ value: string | number | null }>(`SELECT ${column} AS value FROM companies WHERE id = ?`, [A]);
      return row?.value === null || row?.value === undefined ? null : toMoney(String(row.value));
    };
    await waitFor(async () => (await read('treasurer', 'approval_limit_treasurer')) === '20000.00');
    await waitFor(async () => (await read('engineer', 'approval_limit_engineer')) === '5000.00');
  }, 120_000);

  it('takes the owned cash box off a disabled engineer at once and keeps the vouchers its device wrote (review I8)', async () => {
    const db = clients.get('engineer')!;
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.engineer));
    await waitFor(async () => (await count(db, 'cash_boxes')) === 0);
    await waitFor(async () => (await count(db, 'projects')) === 0);
    const own = await db.getAll<{ id: string }>('SELECT id FROM payment_vouchers WHERE device_id = ?', [deviceIds.engineer]);
    expect(own.map((row) => row.id)).toEqual([vE]);
  }, 120_000);
});
