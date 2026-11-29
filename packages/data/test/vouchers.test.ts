import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { decryptSyncFile } from '@engaz/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSyncFile, exportPendingOps, SyncFileTooLargeError } from '../src/export';
import { requireLocalDevice, saveLocalDevice } from '../src/device';
import { trialBalance } from '../src/queries';
import { createDraftVoucher, finalizeVoucher, PeriodClosedError } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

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

  it('leaves no gap when finalizing crashes midway', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    const crash = () => {
      throw new Error('simulated crash');
    };
    await expect(finalizeVoucher(db, id, { afterCounterIncrement: crash })).rejects.toThrow('simulated crash');
    const row = await db.get<{ status: string }>('SELECT status FROM payment_vouchers WHERE id = ?', [id]);
    expect(row.status).toBe('draft');
    expect(await finalizeVoucher(db, id)).toBe('PV-M01-2026-000001');
  });

  it('refuses to finalize into a period this device knows is closed', async () => {
    db = await openRegisteredDb();
    await db.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [
      newId(), DEV_COMPANY_ID, 2026, 10, 'closed',
    ]);
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });

  it('exports pending ops without local-only tables', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const ops = await exportPendingOps(db);
    expect(new Set(ops.map((op) => op.table))).toEqual(new Set(['payment_vouchers', 'journal_entries', 'journal_lines']));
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

  it('builds an encrypted sync file for this device', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const payload = decryptSyncFile(await buildSyncFile(db), '22'.repeat(32));
    expect(payload.deviceId).toBe('0193a0c4-0000-7000-8000-0000000000d1');
    expect(payload.ops).toHaveLength(1);
  });

  it('starts a new series when the device gets a new code', async () => {
    db = await openRegisteredDb('M01');
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M01-2026-000001');
    const device = await requireLocalDevice(db);
    await saveLocalDevice(db, { ...device, deviceCode: 'M02' });
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M02-2026-000001');
  });
});
