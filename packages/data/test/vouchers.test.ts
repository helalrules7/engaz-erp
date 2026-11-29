import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { decryptSyncFile } from '@engaz/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { requireLocalDevice, saveLocalDevice } from '../src/device';
import { buildSyncFile, exportPendingOps, SyncFileTooLargeError } from '../src/export';
import { trialBalance, VOUCHERS_SQL } from '../src/queries';
import {
  createDraftVoucher,
  discardDraftVoucher,
  finalizeVoucher,
  InvalidVoucherError,
  NotDraftError,
  PeriodClosedError,
  PermissionDeniedError,
  updateDraftVoucher,
} from '../src/vouchers';
import { openRegisteredDb, TEST_PROJECT_ID, voucherInput } from './helpers';

let db: PowerSyncDatabase | undefined;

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
});
