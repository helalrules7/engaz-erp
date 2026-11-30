import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { paymentVouchers, syncQuarantine, withTenant } from '@engaz/db';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { encryptSyncFile } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { canFallBackToMinimalRow, recordQuarantine } from '../src/ingest/quarantine';
import type { IngestContext } from '../src/ingest/types';
import { addCashBox, loginAs, seedTestCompany, startTestEnv, testConfig, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let device: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  device = await loginAs(env.app, seeded, 'treasurer');
});

afterAll(async () => {
  await env.stop();
});

const ingestContext = (): IngestContext => ({
  companyId: seeded.companyId,
  deviceId: device.deviceId,
  deviceCode: device.code,
  principal: { userId: device.userId, companyId: seeded.companyId, deviceId: device.deviceId, role: 'treasurer', projectIds: [], approvalLimit: '0.00' },
  holdReason: null,
});

const upload = (ops: unknown[]) =>
  env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${device.token}` }, payload: { deviceId: device.deviceId, ops } });

const rowsFor = (rowId: string) => env.db.select().from(syncQuarantine).where(and(eq(syncQuarantine.deviceId, device.deviceId), eq(syncQuarantine.rowId, rowId)));

describe('quarantine rows (M0 report task 1.8)', () => {
  it('stores a 4,000-character incompressible table name cut to 128 characters without a 500', async () => {
    const rowId = newId();
    // Incompressible, so TOAST cannot shrink it and only the cut keeps the btree entry small.
    const response = await upload([{ op: 'PUT', table: randomBytes(2000).toString('hex'), id: rowId, data: {} }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [row] = await rowsFor(rowId);
    expect(row?.tableName).toHaveLength(128);
    expect(row?.reason).toBe('unknown_table');
  });

  it('keeps the same op twice when the payload differs, and once when it repeats', async () => {
    const rowId = newId();
    const open = { op: 'PATCH', table: 'periods', id: rowId, data: { status: 'open' } };
    const closed = { op: 'PATCH', table: 'periods', id: rowId, data: { status: 'closed' } };
    await upload([open]);
    await upload([closed]);
    await upload([open]);
    const rows = await rowsFor(rowId);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.payloadHash)).size).toBe(2);
  });

  it('stores the same payload with reordered keys once, with the same hash', async () => {
    const rowId = newId();
    await upload([{ op: 'PATCH', table: 'periods', id: rowId, data: { status: 'open', note: 'x' } }]);
    await upload([{ op: 'PATCH', table: 'periods', id: rowId, data: { note: 'x', status: 'open' } }]);
    expect(await rowsFor(rowId)).toHaveLength(1);
  });

  it('keeps two ops that differ only after character 128 of row_id as two rows', async () => {
    const prefix = 'a'.repeat(200);
    for (const suffix of ['1', '2']) {
      expect((await upload([{ op: 'PUT', table: 'nope', id: prefix + suffix, data: { same: true } }])).json()).toEqual({ applied: 0, quarantined: 1 });
    }
    const rows = await rowsFor(prefix.slice(0, 128));
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.payloadHash)).size).toBe(2);
  });

  it('keeps full identifiers in the fallback row and stores two fallback rows that differ after character 128', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = ingestContext();
    const prefix = 'b'.repeat(200);
    for (const suffix of ['1', '2']) {
      await withTenant(env.db, seeded.companyId, (tx) =>
        recordQuarantine(tx, ctx, { tableName: 'payment_vouchers', rowId: prefix + suffix, op: 'PUT', payload: { amount: 10n }, reason: 'invalid_payload' }),
      );
    }
    const rows = await env.db.select().from(syncQuarantine).where(sql`${syncQuarantine.payload}->>'rowId' like ${prefix + '%'}`);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => (row.payload as { rowId: string }).rowId).sort()).toEqual([prefix + '1', prefix + '2']);
    expect(rows[0]?.payload).toMatchObject({ error: 'TypeError' });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('survives a database data error on the full row: savepoint keeps the request alive and a minimal row is stored', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await env.pool.query("ALTER TABLE sync_quarantine ADD CONSTRAINT poison_ck CHECK (NOT (payload ? 'poison'))");
    try {
      const voucherId = newId();
      const poisonId = newId();
      const cashBoxId = await addCashBox(env.db, device);
      const response = await upload([
        {
          op: 'PUT',
          table: 'payment_vouchers',
          id: voucherId,
          data: {
            company_id: DEV_COMPANY_ID,
            device_id: device.deviceId,
            doc_number: null,
            seq: null,
            status: 'draft',
            doc_date: '2026-11-28',
            amount: '10.00',
            cash_box_id: cashBoxId,
            cash_account: '1101-SITE',
            expense_account: '5201-LABOR',
            project_id: null,
            memo: 'm',
            rev: 1,
            created_at: '2026-11-28T08:00:00.000Z',
          },
        },
        { op: 'PUT', table: 'nope', id: poisonId, data: { poison: 1 } },
      ]);
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
      expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, voucherId))).toHaveLength(1);
      const rows = await env.db.select().from(syncQuarantine).where(sql`${syncQuarantine.payload}->>'rowId' = ${poisonId}`);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload).toMatchObject({ unstorable: true, sqlstate: '23514', tableName: 'nope', error: 'Error' });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      await env.pool.query('ALTER TABLE sync_quarantine DROP CONSTRAINT IF EXISTS poison_ck');
    }
  });

  it('falls back to a minimal row when the payload cannot be stored', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = ingestContext();
    await withTenant(env.db, seeded.companyId, (tx) =>
      recordQuarantine(tx, ctx, { tableName: 'payment_vouchers', rowId: 'r-bigint', op: 'PUT', payload: { amount: 10n }, reason: 'invalid_payload' }),
    );
    const rows = await env.db.select().from(syncQuarantine).where(sql`${syncQuarantine.payload}->>'rowId' = 'r-bigint'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toMatchObject({ unstorable: true, tableName: 'payment_vouchers', rowId: 'r-bigint' });
    expect(rows[0]?.reason).toBe('invalid_payload');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('falls back only for bad data, never for a transient fault (review M1)', () => {
    expect(canFallBackToMinimalRow(new TypeError('Do not know how to serialize a BigInt'))).toBe(true);
    expect(canFallBackToMinimalRow({ cause: { code: '22P02' } })).toBe(true);
    expect(canFallBackToMinimalRow({ code: '54000' })).toBe(true);
    expect(canFallBackToMinimalRow({ code: '23514' })).toBe(true);
    for (const code of ['40P01', '55P03', '57014', '08006']) expect(canFallBackToMinimalRow({ code }), code).toBe(false);
  });
});

describe('ingest lock (lock_timeout)', () => {
  it('answers 503 busy when the device lock stays taken past lock_timeout', async () => {
    const app = buildApp({ db: env.db, cfg: { ...testConfig, ingestLockTimeoutMs: 300 } });
    await app.ready();
    const holder = await env.pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1::text))', [device.deviceId]);
      const started = Date.now();
      const response = await app.inject({
        method: 'POST',
        url: '/api/sync/upload',
        headers: { authorization: `Bearer ${device.token}` },
        payload: { deviceId: device.deviceId, ops: [] },
      });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: 'busy' });
      expect(response.headers['retry-after']).toBe('1');
      expect(Date.now() - started).toBeLessThan(5_000);

      const file = encryptSyncFile({ v: 2, companyId: device.companyId, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops: [] }, device.syncFileKeyHex);
      const imported = await app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${device.token}` }, payload: { file } });
      expect(imported.statusCode).toBe(503);
      expect(imported.json()).toEqual({ error: 'busy' });
      expect(imported.headers['retry-after']).toBe('1');
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
      await app.close();
    }
  });
});
