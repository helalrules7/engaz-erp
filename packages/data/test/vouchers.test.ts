import type { PowerSyncDatabase } from '@powersync/node';
import { auditEntryRowSchema, DEV_COMPANY_ID, newId } from '@engaz/domain';
import { decryptSyncFile } from '@engaz/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { requireLocalDevice, saveLocalDevice } from '../src/device';
import { buildSyncFile, exportPendingOps, listSyncExports, recordSyncExport, SyncFileTooLargeError } from '../src/export';
import { trialBalance, VOUCHERS_SQL } from '../src/queries';
import { getSession, saveSession } from '../src/session';
import {
  createDraftVoucher,
  discardDraftVoucher,
  finalizeVoucher,
  InvalidVoucherError,
  isPeriodClosed,
  NotDraftError,
  PeriodClosedError,
  PermissionDeniedError,
  updateDraftVoucher,
} from '../src/vouchers';
import { wipeLocalData } from '../src/wipe';
import { openRegisteredDb, TEST_CASH_BOX_ID, TEST_DEVICE_ID, TEST_PROJECT_ID, TEST_USER_ID, voucherInput } from './helpers';

const OTHER_DEVICE_ID = '0193a0c4-0000-7000-8000-0000000000d9';
const OTHER_PROJECT_ID = '0193a0c4-0000-7000-8000-0000000000a2';

let db: PowerSyncDatabase | undefined;

async function pendingOps(database: PowerSyncDatabase): Promise<number> {
  return (await database.get<{ n: number }>('SELECT count(*) AS n FROM ps_crud')).n;
}

async function voucherState(database: PowerSyncDatabase, id: string): Promise<{ status: string; rev: number }> {
  return database.get<{ status: string; rev: number }>('SELECT status, rev FROM payment_vouchers WHERE id = ?', [id]);
}

async function moveCashBox(database: PowerSyncDatabase, ownerDeviceId: string): Promise<void> {
  await database.execute('UPDATE cash_boxes SET owner_device_id = ? WHERE id = ?', [ownerDeviceId, TEST_CASH_BOX_ID]);
}

/** A voucher ingest held (Task 13 review I1), as the server syncs it down; the local insert leaves the upload queue. */
async function insertHeld(database: PowerSyncDatabase, overrides: Record<string, unknown> = {}): Promise<string> {
  const row: Record<string, unknown> = {
    id: newId(),
    company_id: DEV_COMPANY_ID,
    device_id: TEST_DEVICE_ID,
    doc_number: null,
    seq: null,
    status: 'quarantined',
    doc_date: '2026-11-28',
    amount: '48600.00',
    cash_box_id: TEST_CASH_BOX_ID,
    cash_account: '1101-SITE',
    expense_account: '5201-LABOR',
    project_id: null,
    memo: 'يوميات',
    quarantine_reason: 'not_owner',
    held_status: 'draft',
    rev: 1,
    created_at: '2026-11-28T08:00:00.000Z',
    received_at: '2026-11-28T08:05:00.000Z',
    ...overrides,
  };
  const columns = Object.keys(row);
  await database.execute(`INSERT INTO payment_vouchers (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, Object.values(row));
  const synced = await database.getNextCrudTransaction();
  await synced?.complete();
  return row.id as string;
}

afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe('vouchers on the device', () => {
  it('numbers vouchers per device without gaps', async () => {
    db = await openRegisteredDb('M03');
    const first = await createDraftVoucher(db, voucherInput);
    const second = await createDraftVoucher(db, voucherInput);
    expect(await finalizeVoucher(db, first)).toBe('PV-M03-2026-000001');
    expect(await finalizeVoucher(db, second)).toBe('PV-M03-2026-000002');
  });

  it('posts a balanced entry locally', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    expect(await trialBalance(db)).toEqual({ debit: '48600.00', credit: '48600.00' });
  });

  it('queues the voucher posting before the journal ops (server compares journal rows only after the posting)', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await finalizeVoucher(db, id);
    const rows = await db.getAll<{ data: string }>('SELECT data FROM ps_crud ORDER BY id');
    const ops = rows.map((row) => JSON.parse(row.data) as { type: string; id: string; op: string; data?: { status?: string } });
    const posted = ops.findIndex((op) => op.type === 'payment_vouchers' && op.data?.status === 'posted');
    const firstJournal = ops.findIndex((op) => op.type === 'journal_entries' || op.type === 'journal_lines');
    expect(posted).toBeGreaterThanOrEqual(0);
    expect(firstJournal).toBeGreaterThan(posted);
  });

  it('leaves no gap when finalizing throws midway', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    const crash = () => {
      throw new Error('simulated crash');
    };
    await expect(finalizeVoucher(db, id, { afterCounterIncrement: crash })).rejects.toThrow('simulated crash');
    expect((await db.get<{ status: string }>('SELECT status FROM payment_vouchers WHERE id = ?', [id])).status).toBe('draft');
    expect(await finalizeVoucher(db, id)).toBe('PV-M01-2026-000001');
  });

  it('refuses to finalize into a period this device knows is closed', async () => {
    db = await openRegisteredDb();
    await db.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 10, 'closed']);
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });

  it('reads a closed period the same way for the voucher screen and for finalize (M1b T15-m5)', async () => {
    const opened = await openRegisteredDb();
    db = opened;
    await opened.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 10, 'closed']);
    await opened.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 11, 'open']);
    const closed = await Promise.all([10, 11, 12].map((month) => isPeriodClosed(opened, DEV_COMPANY_ID, 2026, month)));
    expect(closed).toEqual([true, false, false]);
  });

  it('starts a new series when the device gets a new code', async () => {
    db = await openRegisteredDb('M01');
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M01-2026-000001');
    const device = await requireLocalDevice(db);
    await saveLocalDevice(db, { ...device, deviceCode: 'M02' });
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M02-2026-000001');
  });
});

describe('op identity and audit trail on the device', () => {
  it('bumps rev on every write and records each action in the audit log', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await updateDraftVoucher(db, id, { amount: '50000' });
    await finalizeVoucher(db, id);
    const row = await db.get<{ rev: number; amount: string; status: string }>('SELECT rev, amount, status FROM payment_vouchers WHERE id = ?', [id]);
    expect(row).toEqual({ rev: 3, amount: '50000.00', status: 'posted' });
    const actions = await db.getAll<{ action: string }>('SELECT action FROM audit_log WHERE row_id = ? ORDER BY device_at, id', [id]);
    expect(actions.map((entry) => entry.action)).toEqual(['pv.create', 'pv.update', 'pv.finalize']);
  });

  it('sends rev with every voucher write so the server can order replays', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await updateDraftVoucher(db, id, { memo: 'تعديل' });
    const ops = (await exportPendingOps(db)).filter((op) => op.table === 'payment_vouchers');
    expect(ops.map((op) => [op.op, op.data?.rev])).toEqual([
      ['PUT', 1],
      ['PATCH', 2],
    ]);
  });

  it('discards a draft as a tombstone, hidden from the list and never finalized', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await discardDraftVoucher(db, id);
    expect(await db.get<{ status: string; rev: number }>('SELECT status, rev FROM payment_vouchers WHERE id = ?', [id])).toEqual({ status: 'discarded', rev: 2 });
    expect((await db.getAll<{ id: string }>(VOUCHERS_SQL)).map((row) => row.id)).not.toContain(id);
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(NotDraftError);
    expect((await exportPendingOps(db)).some((op) => op.op === 'DELETE')).toBe(false);
  });
});

describe('permissions in the data layer (spec 8.1)', () => {
  it('refuses to pay from a cash box another device owns', async () => {
    db = await openRegisteredDb({ cashBoxOwner: '0193a0c4-0000-7000-8000-0000000000d9' });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'not_owner' });
  });

  it('refuses any write from an auditor', async () => {
    db = await openRegisteredDb({ role: 'auditor' });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('limits engineers to their projects (A9)', async () => {
    db = await openRegisteredDb({ role: 'engineer', projectIds: [TEST_PROJECT_ID] });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toMatchObject({ reason: 'out_of_scope' });
    expect(await createDraftVoucher(db, { ...voucherInput, projectId: TEST_PROJECT_ID })).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('validates with the same schema as the server', async () => {
    db = await openRegisteredDb();
    await expect(createDraftVoucher(db, { ...voucherInput, amount: '0' })).rejects.toBeInstanceOf(InvalidVoucherError);
    await expect(createDraftVoucher(db, { ...voucherInput, memo: 'a\u0000b' })).rejects.toBeInstanceOf(InvalidVoucherError);
  });
});

describe('ops the server accepts (fix round 1)', () => {
  it('queues audit ops the server audit schema accepts, though PUT opData drops NULL columns', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await updateDraftVoucher(db, id, { memo: 'تعديل' });
    await finalizeVoucher(db, id);
    await discardDraftVoucher(db, await createDraftVoucher(db, voucherInput));
    const ops = await exportPendingOps(db);
    const audit = ops.filter((op) => op.table === 'audit_log');
    expect(audit.map((op) => op.data?.action)).toEqual(['pv.create', 'pv.update', 'pv.finalize', 'pv.create', 'pv.discard']);
    // The create's NULL `before` never reaches the server as a key.
    expect(audit[0]?.data).not.toHaveProperty('before');
    for (const op of audit) {
      // As apps/api ingest/audit-ops.ts does: server_at is a device-only column.
      const { server_at: _serverAt, ...data } = op.data ?? {};
      expect(auditEntryRowSchema.safeParse(data).error?.issues).toBeUndefined();
    }
    // Journal lines lose their NULL project_id the same way; apps/api test/ingest.test.ts feeds that shape to ingest.
    const lines = ops.filter((op) => op.table === 'journal_lines');
    expect(lines.map((op) => 'project_id' in (op.data ?? {}))).toEqual([false, false]);
  });
});

describe('held drafts (Task 13 review I1)', () => {
  it('reopens a held draft synced from the server: an update writes a draft with a newer rev', async () => {
    db = await openRegisteredDb({ role: 'engineer', projectIds: [TEST_PROJECT_ID] });
    const id = await insertHeld(db, { project_id: OTHER_PROJECT_ID, quarantine_reason: 'out_of_scope' });
    await updateDraftVoucher(db, id, { projectId: TEST_PROJECT_ID });
    expect(await db.get('SELECT status, held_status, quarantine_reason, project_id, rev FROM payment_vouchers WHERE id = ?', [id])).toEqual({
      status: 'draft',
      held_status: null,
      quarantine_reason: null,
      project_id: TEST_PROJECT_ID,
      rev: 2,
    });
    const [op] = (await exportPendingOps(db)).filter((entry) => entry.table === 'payment_vouchers');
    expect(op).toMatchObject({ op: 'PATCH', id, data: { status: 'draft', rev: 2, project_id: TEST_PROJECT_ID } });
  });

  it('discards or finalizes a held draft', async () => {
    db = await openRegisteredDb();
    const discarded = await insertHeld(db);
    const posted = await insertHeld(db);
    await discardDraftVoucher(db, discarded);
    expect(await finalizeVoucher(db, posted)).toBe('PV-M01-2026-000001');
    expect(await voucherState(db, discarded)).toEqual({ status: 'discarded', rev: 2 });
    expect(await voucherState(db, posted)).toEqual({ status: 'posted', rev: 2 });
  });

  it('keeps a held posted or discarded row, and a held draft of another device, immutable', async () => {
    db = await openRegisteredDb();
    const heldPosted = await insertHeld(db, { held_status: 'posted', doc_number: 'PV-M01-2026-000007', seq: 7, quarantine_reason: 'period_closed' });
    const heldDiscarded = await insertHeld(db, { held_status: 'discarded' });
    const otherDevice = await insertHeld(db, { device_id: OTHER_DEVICE_ID });
    const queued = await pendingOps(db);
    for (const id of [heldPosted, heldDiscarded, otherDevice]) {
      await expect(updateDraftVoucher(db, id, { memo: 'x' })).rejects.toBeInstanceOf(NotDraftError);
      await expect(discardDraftVoucher(db, id)).rejects.toBeInstanceOf(NotDraftError);
      await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(NotDraftError);
    }
    expect(await pendingOps(db)).toBe(queued);
  });
});

describe('voucher write guards (fix round 1)', () => {
  it('refuses to update or discard a posted or discarded voucher and queues nothing', async () => {
    db = await openRegisteredDb();
    const posted = await createDraftVoucher(db, voucherInput);
    await finalizeVoucher(db, posted);
    const discarded = await createDraftVoucher(db, voucherInput);
    await discardDraftVoucher(db, discarded);
    const queued = await pendingOps(db);
    for (const id of [posted, discarded]) {
      await expect(updateDraftVoucher(db, id, { amount: '1' })).rejects.toBeInstanceOf(NotDraftError);
      await expect(discardDraftVoucher(db, id)).rejects.toBeInstanceOf(NotDraftError);
    }
    expect(await pendingOps(db)).toBe(queued);
  });

  it('refuses to discard after the cash box moved to another device and leaves the draft as it was', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await moveCashBox(db, OTHER_DEVICE_ID);
    const queued = await pendingOps(db);
    await expect(discardDraftVoucher(db, id)).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'not_owner' });
    expect(await voucherState(db, id)).toEqual({ status: 'draft', rev: 1 });
    expect(await pendingOps(db)).toBe(queued);
  });

  it('refuses to finalize after the cash box moved to another device, without moving the counter', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await moveCashBox(db, OTHER_DEVICE_ID);
    const queued = await pendingOps(db);
    await expect(finalizeVoucher(db, id)).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'not_owner' });
    expect(await db.getAll('SELECT key, value FROM local_counters')).toEqual([]);
    expect(await voucherState(db, id)).toEqual({ status: 'draft', rev: 1 });
    expect(await pendingOps(db)).toBe(queued);
  });

  it('refuses an engineer update to a project outside their scope', async () => {
    db = await openRegisteredDb({ role: 'engineer', projectIds: [TEST_PROJECT_ID] });
    const id = await createDraftVoucher(db, { ...voucherInput, projectId: TEST_PROJECT_ID });
    await expect(updateDraftVoucher(db, id, { projectId: OTHER_PROJECT_ID })).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'out_of_scope' });
    expect(await voucherState(db, id)).toEqual({ status: 'draft', rev: 1 });
  });

  it('refuses a discard from an auditor', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    const session = await getSession(db);
    await saveSession(db, { ...session!, role: 'auditor' });
    await expect(discardDraftVoucher(db, id)).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'forbidden' });
    expect(await voucherState(db, id)).toEqual({ status: 'draft', rev: 1 });
  });

  it('records who, from which device, when, and the before/after of each write', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput, new Date('2026-11-28T10:00:00.000Z'));
    await updateDraftVoucher(db, id, { amount: '50000' }, new Date('2026-11-28T10:05:00.000Z'));
    const rows = await db.getAll<{ action: string; user_id: string; device_id: string; device_at: string; before: string | null; after: string }>(
      'SELECT action, user_id, device_id, device_at, before, after FROM audit_log WHERE row_id = ? ORDER BY device_at',
      [id],
    );
    const stored = { doc_date: '2026-11-28', amount: '48600.00', cash_box_id: TEST_CASH_BOX_ID, expense_account: '5201-LABOR', project_id: null, memo: 'يوميات' };
    const who = { user_id: TEST_USER_ID, device_id: TEST_DEVICE_ID };
    expect(rows.map((row) => ({ ...row, before: row.before === null ? null : JSON.parse(row.before), after: JSON.parse(row.after) }))).toEqual([
      { action: 'pv.create', ...who, device_at: '2026-11-28T10:00:00.000Z', before: null, after: stored },
      { action: 'pv.update', ...who, device_at: '2026-11-28T10:05:00.000Z', before: stored, after: { ...stored, amount: '50000.00' } },
    ]);
  });

  it('gives concurrent finalizes consecutive numbers and finalizes one draft only once', async () => {
    const database = await openRegisteredDb();
    db = database;
    const first = await createDraftVoucher(database, voucherInput);
    const second = await createDraftVoucher(database, voucherInput);
    const numbers = await Promise.all([finalizeVoucher(database, first), finalizeVoucher(database, second)]);
    expect([...numbers].sort()).toEqual(['PV-M01-2026-000001', 'PV-M01-2026-000002']);
    const same = await createDraftVoucher(database, voucherInput);
    const results = await Promise.allSettled([finalizeVoucher(database, same), finalizeVoucher(database, same)]);
    const [done, refused] = [...results].sort((a, b) => a.status.localeCompare(b.status));
    expect(done).toEqual({ status: 'fulfilled', value: 'PV-M01-2026-000003' });
    expect(refused).toMatchObject({ status: 'rejected', reason: expect.any(NotDraftError) });
  });

  it('edits a draft stored before a schema change; the audit before is the row as stored', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    // Valid under an older, longer memo limit; today's schema allows 500.
    const oldMemo = 'x'.repeat(600);
    await db.execute('UPDATE payment_vouchers SET memo = ? WHERE id = ?', [oldMemo, id]);
    await updateDraftVoucher(db, id, { memo: 'قصير' });
    const audit = await db.get<{ before: string }>("SELECT before FROM audit_log WHERE row_id = ? AND action = 'pv.update'", [id]);
    expect(JSON.parse(audit.before)).toMatchObject({ memo: oldMemo });
  });
});

describe('sync file export', () => {
  it('exports pending ops without local-only tables', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const ops = await exportPendingOps(db);
    expect(new Set(ops.map((op) => op.table))).toEqual(new Set(['payment_vouchers', 'journal_entries', 'journal_lines', 'audit_log']));
  });

  it('fails loudly when pending ops exceed the export limit', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    await expect(exportPendingOps(db, 2)).rejects.toBeInstanceOf(SyncFileTooLargeError);
  });

  it('exports everything when the limit equals the pending count', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const all = await exportPendingOps(db);
    expect(await exportPendingOps(db, all.length)).toHaveLength(all.length);
  });

  it('builds an encrypted v2 sync file for this device', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const payload = decryptSyncFile(await buildSyncFile(db), '22'.repeat(32));
    expect(payload.deviceId).toBe('0193a0c4-0000-7000-8000-0000000000d1');
    expect(payload.ops.map((op) => op.table).sort()).toEqual(['audit_log', 'payment_vouchers']);
  });

  it('records the copies this registration exported in write order, whatever time their names hold, and uploads nothing', async () => {
    db = await openRegisteredDb();
    const datedLater = 'engaz-sync-M01-2026-12-31T00-00-00-000Z.ezsync';
    const datedEarlier = 'engaz-sync-M01-2026-01-01T00-00-00-000Z.ezsync';
    await recordSyncExport(db, datedLater);
    await recordSyncExport(db, datedEarlier);
    expect(await listSyncExports(db)).toEqual([datedLater, datedEarlier]);
    expect(await pendingOps(db)).toBe(0);
  });

  it('forgets those copies with the wipe that ends the registration, so a copy from before it is never pruned', async () => {
    db = await openRegisteredDb();
    await recordSyncExport(db, 'engaz-sync-M01-2026-11-30T10-05-06-789Z.ezsync');
    await wipeLocalData(db);
    expect(await listSyncExports(db)).toEqual([]);
  });
});
