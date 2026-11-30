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

const w1 = newId();
const w2 = newId();
const upEngineer = newId();
/** A stray scope row: a storekeeper must never get project data from it, the site stream is gated on the site role. */
const upStorekeeper = newId();
/** Added by the "adds a project to an engineer" change test. */
const upEngineer2 = newId();
const periodA = newId();
const periodB = newId();
/** Written last in the seed: a client that sees it has replicated everything before it. */
const periodMarker = newId();
const entryId = journalEntryId(v1, 1);
const line1 = journalLineId(entryId, 1);
const line2 = journalLineId(entryId, 2);
const auditId = newId();
const ownerB = newId();
/** A company-B voucher tagged with the engineer's device and a company-A project: tenant filters must drop it. */
const vCross = newId();

const TABLES = ['companies', 'users', 'user_projects', 'periods', 'projects', 'cash_boxes', 'warehouses', 'payment_vouchers', 'journal_entries', 'journal_lines', 'audit_log'] as const;
type Table = (typeof TABLES)[number];
type State = Record<Table, string[]>;

const sorted = (ids: string[]): string[] => [...ids].sort();
const NOTHING: State = Object.fromEntries(TABLES.map((table) => [table, []])) as unknown as State;
const state = (rows: Partial<State>): State => {
  const full = { ...NOTHING, ...rows };
  return Object.fromEntries(TABLES.map((table) => [table, sorted(full[table])])) as unknown as State;
};

/** A8: exactly the rows every role's device must hold after its first sync, by id. */
const EVERYTHING: Partial<State> = {
  companies: [A],
  users: [...Object.values(userIds)],
  user_projects: [upEngineer, upStorekeeper],
  periods: [periodA, periodMarker],
  projects: [p1, p2],
  cash_boxes: [mainBox, custodyBox, bankBox],
  warehouses: [w1, w2],
  payment_vouchers: [v1, v2, v3, vE],
  journal_entries: [entryId],
  journal_lines: [line1, line2],
  audit_log: [auditId],
};
const EXPECTED: Record<Role, State> = {
  owner: state(EVERYTHING),
  accountant: state(EVERYTHING),
  auditor: state(EVERYTHING),
  treasurer: state({ companies: [A], users: [userIds.treasurer], periods: [periodA, periodMarker], projects: [p1, p2], cash_boxes: [mainBox, custodyBox, bankBox], payment_vouchers: [v1, v2, v3, vE] }),
  storekeeper: state({ companies: [A], users: [userIds.storekeeper], user_projects: [upStorekeeper], periods: [periodA, periodMarker], projects: [p1, p2], warehouses: [w1] }),
  engineer: state({ companies: [A], users: [userIds.engineer], user_projects: [upEngineer], periods: [periodA, periodMarker], projects: [p1], cash_boxes: [custodyBox], payment_vouchers: [v1, vE] }),
};

function voucher(id: string, companyId: string, deviceId: string, projectId: string | null) {
  return {
    id,
    companyId,
    deviceId,
    status: 'draft',
    docDate: '2026-11-20',
    amount: '10.00',
    cashBoxId: mainBox,
    cashAccount: '1101',
    expenseAccount: '5201',
    projectId,
    rev: 1,
    createdAt: new Date('2026-11-20T08:00:00.000Z'),
  };
}

async function seed(): Promise<void> {
  const db = stack.db;
  await db.insert(companies).values([
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ]);
  await db.insert(users).values([
    ...ROLES.map((role) => ({ id: userIds[role], companyId: A, email: `${role}-${A}@engaz.test`, displayName: role, role, syncScope: syncScopeFor(role) })),
    { id: ownerB, companyId: B, email: `owner-${B}@engaz.test`, displayName: 'b', role: 'owner', syncScope: 'full' },
  ]);
  await db.insert(devices).values(
    ROLES.map((role, index) => ({ id: deviceIds[role], companyId: A, userId: userIds[role], kind: 'mobile', code: `M${String(index + 1).padStart(2, '0')}` })),
  );
  await db.insert(projects).values([
    { id: p1, companyId: A, code: 'P1', name: 'p1' },
    { id: p2, companyId: A, code: 'P2', name: 'p2' },
    { id: pB, companyId: B, code: 'P1', name: 'b1' },
  ]);
  await db.insert(userProjects).values([
    { id: upEngineer, companyId: A, userId: userIds.engineer, projectId: p1 },
    { id: upStorekeeper, companyId: A, userId: userIds.storekeeper, projectId: p1 },
  ]);
  await db.insert(periods).values([
    { id: periodA, companyId: A, year: 2026, month: 11, status: 'open' },
    { id: periodB, companyId: B, year: 2026, month: 11, status: 'open' },
  ]);
  await db.insert(cashBoxes).values([
    { id: mainBox, companyId: A, name: 'main', kind: 'cash', accountCode: '1101', ownerDeviceId: deviceIds.treasurer, ownerUserId: userIds.treasurer },
    { id: custodyBox, companyId: A, name: 'custody', kind: 'custody', accountCode: '1301', projectId: p1, ownerDeviceId: deviceIds.engineer, ownerUserId: userIds.engineer },
    { id: bankBox, companyId: A, name: 'bank', kind: 'bank', accountCode: '1201', ownerDeviceId: deviceIds.accountant, ownerUserId: userIds.accountant },
  ]);
  await db.insert(warehouses).values([
    { id: w1, companyId: A, name: 'w1', ownerDeviceId: deviceIds.storekeeper, ownerUserId: userIds.storekeeper },
    { id: w2, companyId: A, name: 'w2' },
  ]);
  await db.insert(paymentVouchers).values([
    voucher(v1, A, deviceIds.treasurer, p1),
    voucher(v2, A, deviceIds.treasurer, p2),
    voucher(v3, A, deviceIds.treasurer, null),
    voucher(vB, B, newId(), pB),
    voucher(vE, A, deviceIds.engineer, p2),
    voucher(vCross, B, deviceIds.engineer, p1),
  ]);
  await db.insert(journalEntries).values({ id: entryId, companyId: A, documentId: v1, postingVersion: 1, entryDate: '2026-11-20' });
  await db.insert(journalLines).values([
    { id: line1, companyId: A, entryId, lineNo: 1, account: '5201', projectId: p1, debit: '10.00', credit: '0.00' },
    { id: line2, companyId: A, entryId, lineNo: 2, account: '1101', projectId: null, debit: '0.00', credit: '10.00' },
  ]);
  await db.insert(auditLog).values({ id: auditId, companyId: A, userId: userIds.treasurer, deviceId: deviceIds.treasurer, action: 'pv.create', tableName: 'payment_vouchers', rowId: v1 });
  // Last on purpose: the first-sync wait below keys on it.
  await db.insert(periods).values({ id: periodMarker, companyId: A, year: 2026, month: 12, status: 'open' });
}

async function syncedClient(role: Role): Promise<PowerSyncDatabase> {
  const dir = mkdtempSync(join(tmpdir(), `engaz-streams-${role}-`));
  dirs.push(dir);
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${role}.db`, dbLocation: dir } });
  clients.set(role, db);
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
  await waitFor(async () => (await db.getOptional('SELECT id FROM periods WHERE id = ?', [periodMarker])) !== null);
  return db;
}

async function snapshot(db: PowerSyncDatabase): Promise<State> {
  const entries = await Promise.all(TABLES.map(async (table) => [table, (await db.getAll<{ id: string }>(`SELECT id FROM ${table} ORDER BY id`)).map((row) => row.id)] as const));
  return Object.fromEntries(entries) as State;
}

/** Waits until the device holds exactly this row set in every table, then asserts it (so a failure shows the diff). */
async function expectState(role: Role, expected: State): Promise<void> {
  const db = clients.get(role)!;
  await waitFor(async () => JSON.stringify(await snapshot(db)) === JSON.stringify(expected)).catch(() => undefined);
  expect(await snapshot(db), role).toEqual(expected);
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
    'a %s device receives exactly its scoped rows (by id) and nothing from another company or a stray scope row',
    async (role) => {
      const db = await syncedClient(role);
      expect(await snapshot(db), role).toEqual(EXPECTED[role]);
      // Nothing of company B, in particular not the company-B voucher tagged with the engineer's device and a company-A project.
      expect(await db.getAll('SELECT id FROM payment_vouchers WHERE id IN (?, ?)', [vB, vCross])).toEqual([]);
    },
    120_000,
  );

  it('gives the engineer the voucher of their project and every voucher its own device wrote, never a company-B one (review I8)', async () => {
    const rows = await clients.get('engineer')!.getAll<{ id: string }>('SELECT id FROM payment_vouchers ORDER BY id');
    expect(rows.map((row) => row.id)).toEqual(sorted([v1, vE]));
  });

  it('gives a storekeeper with a stray user_projects row no project vouchers (the site stream is gated on the site role)', async () => {
    expect(await clients.get('storekeeper')!.getAll('SELECT id FROM payment_vouchers')).toEqual([]);
  });
});

// Sequential on purpose (vitest runs the tests of one file in order; this vitest has no describe.sequential): these tests mutate the one shared server state and the shared clients, and each expected
// state builds on the previous mutations (accountant disabled, then engineer project added, then engineer disabled...).
describe('scope changes reach devices without a new token', () => {
  it('removes company data and the own bank box from a user who gets disabled, keeps company, periods and the own user row', async () => {
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.accountant));
    await expectState(
      'accountant',
      state({ companies: [A], users: [userIds.accountant], periods: [periodA, periodMarker] }),
    );
  }, 120_000);

  it('adds a project to an engineer and its vouchers follow', async () => {
    await stack.db.insert(userProjects).values({ id: upEngineer2, companyId: A, userId: userIds.engineer, projectId: p2 });
    // v1, v2 and vE (vE was already there through own_device_vouchers; one row, not two).
    await expectState(
      'engineer',
      state({ companies: [A], users: [userIds.engineer], user_projects: [upEngineer, upEngineer2], periods: [periodA, periodMarker], projects: [p1, p2], cash_boxes: [custodyBox], payment_vouchers: [v1, v2, vE] }),
    );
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

  it('takes the owned cash box and projects off a disabled engineer at once and keeps only the voucher its device wrote (review I8)', async () => {
    expect((await snapshot(clients.get('engineer')!)).cash_boxes).toEqual([custodyBox]);
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.engineer));
    await expectState(
      'engineer',
      state({ companies: [A], users: [userIds.engineer], user_projects: [upEngineer, upEngineer2], periods: [periodA, periodMarker], payment_vouchers: [vE] }),
    );
  }, 120_000);

  it('takes the owned warehouse and the project list off a disabled storekeeper', async () => {
    expect((await snapshot(clients.get('storekeeper')!)).warehouses).toEqual([w1]);
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.storekeeper));
    await expectState(
      'storekeeper',
      state({ companies: [A], users: [userIds.storekeeper], user_projects: [upStorekeeper], periods: [periodA, periodMarker] }),
    );
  }, 120_000);
});
