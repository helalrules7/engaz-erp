import { and, eq } from 'drizzle-orm';
import { syncQuarantine, withTenant } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { canFallBackToMinimalRow, recordQuarantine } from '../src/ingest/quarantine';
import type { IngestContext } from '../src/ingest/types';
import { loginAs, seedTestCompany, startTestEnv, testConfig, type SeededCompany, type TestEnv, type TestSession } from './helpers';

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

const upload = (ops: unknown[]) =>
  env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${device.token}` }, payload: { deviceId: device.deviceId, ops } });

const rowsFor = (rowId: string) => env.db.select().from(syncQuarantine).where(and(eq(syncQuarantine.deviceId, device.deviceId), eq(syncQuarantine.rowId, rowId)));

describe('quarantine rows (M0 report task 1.8)', () => {
  it('stores a 10,000-character table name cut to 128 characters without a 500', async () => {
    const rowId = newId();
    const response = await upload([{ op: 'PUT', table: 'x'.repeat(10_000), id: rowId, data: {} }]);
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

  it('falls back to a minimal row when the payload cannot be stored', async () => {
    const ctx: IngestContext = {
      companyId: seeded.companyId,
      deviceId: device.deviceId,
      deviceCode: device.code,
      principal: { userId: device.userId, companyId: seeded.companyId, deviceId: device.deviceId, role: 'treasurer', projectIds: [], approvalLimit: '0.00' },
      holdReason: null,
    };
    await withTenant(env.db, seeded.companyId, (tx) =>
      recordQuarantine(tx, ctx, { tableName: 'payment_vouchers', rowId: 'r-bigint', op: 'PUT', payload: { amount: 10n }, reason: 'invalid_payload' }),
    );
    const rows = await env.db.select().from(syncQuarantine).where(and(eq(syncQuarantine.deviceId, device.deviceId), eq(syncQuarantine.tableName, 'unknown')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toMatchObject({ unstorable: true, tableName: 'payment_vouchers', rowId: 'r-bigint' });
    expect(rows[0]?.reason).toBe('invalid_payload');
  });

  it('falls back only for bad data, never for a transient fault (review M1)', () => {
    expect(canFallBackToMinimalRow(new TypeError('Do not know how to serialize a BigInt'))).toBe(true);
    expect(canFallBackToMinimalRow({ cause: { code: '22P02' } })).toBe(true);
    expect(canFallBackToMinimalRow({ code: '54000' })).toBe(true);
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
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
      await app.close();
    }
  });
});
