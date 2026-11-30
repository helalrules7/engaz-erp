import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/node';
import { onTestFinished } from 'vitest';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, type Role } from '@engaz/domain';
import { saveLocalDevice } from '../src/device';
import { saveSession } from '../src/session';

export const TEST_DEVICE_ID = '0193a0c4-0000-7000-8000-0000000000d1';
export const TEST_USER_ID = '0193a0c4-0000-7000-8000-0000000000e1';
export const TEST_CASH_BOX_ID = '0193a0c4-0000-7000-8000-0000000000b1';
export const TEST_PROJECT_ID = '0193a0c4-0000-7000-8000-0000000000a1';

/** A temp dir that goes away when the current test finishes, after its afterEach hooks (final review: leaked engaz-ps-* dirs). */
export function makeTestDir(prefix = 'engaz-ps-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Without a dir: a fresh one, and the database is closed (a second close is a no-op) and its dir removed when the test
 * finishes. With a dir, the caller owns both (the crash test reopens one, and its child process runs outside vitest).
 */
export async function openTestDb(dir?: string): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: 'test.db', dbLocation: dir ?? makeTestDir() } });
  // onTestFinished runs in reverse order: this close comes before the removal of the dir that makeTestDir registered.
  if (dir === undefined) onTestFinished(() => db.close());
  await db.init();
  return db;
}

export interface RegisteredDbOptions {
  deviceCode?: string;
  role?: Role;
  projectIds?: string[];
  dir?: string;
  /** Owner device of the seeded cash box; null = no owner. Defaults to this device. */
  cashBoxOwner?: string | null;
}

/** A signed-in device (default: a treasurer) with one synced cash box it owns. */
export async function openRegisteredDb(codeOrOptions: string | RegisteredDbOptions = {}): Promise<PowerSyncDatabase> {
  const options: RegisteredDbOptions = typeof codeOrOptions === 'string' ? { deviceCode: codeOrOptions } : codeOrOptions;
  const db = await openTestDb(options.dir);
  await saveLocalDevice(db, {
    deviceId: TEST_DEVICE_ID,
    deviceCode: options.deviceCode ?? 'M01',
    companyId: DEV_COMPANY_ID,
    userId: TEST_USER_ID,
    syncFileKeyHex: '22'.repeat(32),
  });
  await saveSession(db, {
    userId: TEST_USER_ID,
    companyId: DEV_COMPANY_ID,
    role: options.role ?? 'treasurer',
    displayName: 'tester',
    approvalLimit: '0.00',
    projectIds: options.projectIds ?? [],
    refreshToken: 'refresh-1',
    refreshExpiresAt: '2099-01-01T00:00:00.000Z',
    apiUrl: 'http://api.test',
  });
  const owner = options.cashBoxOwner === undefined ? TEST_DEVICE_ID : options.cashBoxOwner;
  await db.execute(
    'INSERT INTO cash_boxes (id, company_id, name, kind, account_code, project_id, owner_device_id, owner_user_id, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)',
    [TEST_CASH_BOX_ID, DEV_COMPANY_ID, 'خزنة الموقع', 'cash', '1101-SITE', owner, owner === null ? null : TEST_USER_ID, '2026-11-01T00:00:00.000Z'],
  );
  // The server sends cash boxes down; drop this local insert from the upload queue so tests see only their own writes.
  const seeded = await db.getNextCrudTransaction();
  await seeded?.complete();
  return db;
}

export const voucherInput = {
  docDate: '2026-11-28',
  amount: '48600',
  cashBoxId: TEST_CASH_BOX_ID,
  expenseAccount: '5201-LABOR',
  projectId: null,
  memo: 'يوميات',
};
