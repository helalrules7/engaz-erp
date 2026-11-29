import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import pg from 'pg';
import {
  EngazConnector,
  buildSyncFile,
  createApiClient,
  createDraftVoucher,
  exportPendingOps,
  finalizeVoucher,
  saveLocalDevice,
  trialBalance,
} from '@engaz/data';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, addMoney, compareMoney, formatDocNumber, toMoney } from '@engaz/domain';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
const PER_DEVICE = 20;

const api = createApiClient(API_URL, { devSecret: process.env.SPIKE_DEV_SECRET ?? null });
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const clients: Client[] = [];
const results: { check: string; pass: boolean; detail: string }[] = [];

interface Client {
  name: string;
  db: PowerSyncDatabase;
  token: string;
  deviceId: string;
  code: string;
}

const tempDirs: string[] = [];

async function check(label: string, fn: () => Promise<{ pass: boolean; detail: string }>): Promise<void> {
  try {
    const outcome = await fn();
    record(label, outcome.pass, outcome.detail);
  } catch (error) {
    record(label, false, error instanceof Error ? error.message : String(error));
  }
}

function record(check: string, pass: boolean, detail: string): void {
  results.push({ check, pass, detail });
}

async function serverRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

async function waitFor(label: string, check: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function makeClient(name: string, kind: 'desktop' | 'web' | 'mobile'): Promise<Client> {
  const token = await api.devToken(name, DEV_COMPANY_ID);
  const registration = await api.registerDevice(token, kind);
  const dir = mkdtempSync(join(tmpdir(), `engaz-${name}-`));
  tempDirs.push(dir);
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: `${name}.db`, dbLocation: dir },
  });
  await db.init();
  await saveLocalDevice(db, {
    deviceId: registration.deviceId,
    deviceCode: registration.code,
    companyId: registration.companyId,
    userId: name,
    syncFileKeyHex: registration.syncFileKeyHex,
  });
  const client = { name, db, token, deviceId: registration.deviceId, code: registration.code };
  clients.push(client);
  return client;
}

async function workOffline(client: Client, count: number, docDate: string): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const box = await client.db.getOptional<{ id: string }>('SELECT id FROM cash_boxes WHERE owner_device_id = ?', [client.deviceId]);
    const id = await createDraftVoucher(client.db, {
      docDate,
      amount: `${100 * i}.25`,
      cashBoxId: box?.id ?? '',
      expenseAccount: '5201-LABOR',
      projectId: null,
      memo: `${client.name} #${i}`,
    });
    await finalizeVoucher(client.db, id);
  }
}

async function connect(client: Client): Promise<void> {
  const connector = new EngazConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => api.devToken(client.name, DEV_COMPANY_ID),
    getDeviceId: async () => client.deviceId,
  });
  await client.db.connect(connector, { connectionMethod: SyncStreamConnectionMethod.HTTP });
}

const runId = Date.now().toString(36);
const EXPECTED_SEQS = [PER_DEVICE + 1, PER_DEVICE, PER_DEVICE];
const expectedRunTotal = addMoney(...Array.from({ length: PER_DEVICE * 3 }, (_, index) => toMoney(`${100 * ((index % PER_DEVICE) + 1)}.25`)));
const sameMoney = (x: string, y: string): boolean => compareMoney(toMoney(x), toMoney(y)) === 0;

try {
  await check('precondition: 2026-10 closed and 2026-11 open on the server', async () => {
    const rows = await serverRows<{ year: number; month: number; status: string }>(
      'SELECT year, month, status FROM periods WHERE company_id = $1 AND year = 2026 AND month IN (10, 11)',
      [DEV_COMPANY_ID],
    );
    const oct = rows.find((row) => row.month === 10)?.status;
    const nov = rows.find((row) => row.month === 11)?.status;
    return {
      pass: oct === 'closed' && nov === 'open',
      detail: `2026-10=${oct ?? 'missing'}, 2026-11=${nov ?? 'missing'}; if wrong run: pnpm --filter @engaz/api seed:dev`,
    };
  });

  const a = await makeClient(`spike-a-${runId}`, 'mobile');
  const b = await makeClient(`spike-b-${runId}`, 'desktop');
  const c = await makeClient(`spike-c-${runId}`, 'mobile');
  const deviceIds = clients.map((client) => client.deviceId);

  // 1) All three devices work offline. Device A also posts into October, which the server closed.
  await workOffline(a, PER_DEVICE, '2026-11-20');
  await workOffline(b, PER_DEVICE, '2026-11-21');
  await workOffline(c, PER_DEVICE, '2026-11-22');
  await workOffline(a, 1, '2026-10-31');
  const aOpsBeforeSync = await exportPendingOps(a.db);

  // 2) Device C has no internet: HQ imports its sync file.
  const cOps = await exportPendingOps(c.db);
  await check('sync file import', async () => {
    const hqToken = await api.devToken(`spike-hq-${runId}`, DEV_COMPANY_ID);
    const imported = await api.importSyncFile(hqToken, await buildSyncFile(c.db));
    return {
      pass: imported.applied === cOps.length && imported.quarantined === 0,
      detail: `applied ${imported.applied}/${cOps.length} ops, quarantined ${imported.quarantined}`,
    };
  });

  // 3) Everyone connects and syncs.
  await Promise.all(clients.map((client) => connect(client)));
  for (const client of clients) {
    await check(`${client.name} upload queue drains`, async () => {
      await waitFor(`${client.name} upload queue empty`, async () => (await client.db.getUploadQueueStats()).count === 0);
      return { pass: true, detail: 'queue empty' };
    });
  }
  const expectedVouchers = PER_DEVICE * 3 + 1;
  const placeholders = deviceIds.map(() => '?').join(', ');
  for (const client of clients) {
    await check(`${client.name} sees every voucher of this run`, async () => {
      let n = -1;
      await waitFor(`${client.name} sees ${expectedVouchers} vouchers (last count ${n})`, async () => {
        const row = await client.db.get<{ n: number }>(`SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, deviceIds);
        n = row.n;
        return n === expectedVouchers;
      });
      return { pass: n === expectedVouchers, detail: `${n} vouchers` };
    });
  }

  // 4) Server-side checks.
  const countEntries = async (ids: string[]): Promise<number> =>
    Number(
      (
        await serverRows<{ n: string }>(
          'SELECT count(*)::text AS n FROM journal_entries e JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)',
          [ids],
        )
      )[0]!.n,
    );
  for (const [index, client] of clients.entries()) {
    const expected = EXPECTED_SEQS[index]!;
    await check(`${client.name} numbering has no gaps`, async () => {
      const seqs = (await serverRows<{ seq: number }>('SELECT seq FROM payment_vouchers WHERE device_id = $1 ORDER BY seq', [client.deviceId])).map((row) => row.seq);
      return {
        pass: seqs.length === expected && seqs.every((seq, i) => seq === i + 1),
        detail: `${seqs.length} numbers (expected ${expected}), seqs ${seqs.join(',')}`,
      };
    });
  }
  for (const client of clients) {
    await check(`${client.name} has exactly ${PER_DEVICE} entries`, async () => {
      const n = await countEntries([client.deviceId]);
      return { pass: n === PER_DEVICE, detail: `${n} entries (expected ${PER_DEVICE})` };
    });
  }
  await check('device C (file, then online): no duplicates', async () => {
    const [vouchers] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM payment_vouchers WHERE device_id = $1', [c.deviceId]);
    const entriesC = await countEntries([c.deviceId]);
    const [quarantined] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM sync_quarantine WHERE device_id = $1', [c.deviceId]);
    return {
      pass: Number(vouchers!.n) === PER_DEVICE && entriesC === PER_DEVICE && Number(quarantined!.n) === 0,
      detail: `${vouchers!.n} vouchers, ${entriesC} entries, ${quarantined!.n} quarantine rows (expected ${PER_DEVICE}/${PER_DEVICE}/0)`,
    };
  });
  let serverHeldNumber: string | null = null;
  await check('closed-period voucher quarantined on the server, number kept', async () => {
    const [held] = await serverRows<{ status: string; quarantine_reason: string; doc_number: string | null }>(
      "SELECT status, quarantine_reason, doc_number FROM payment_vouchers WHERE device_id = $1 AND doc_date = '2026-10-31'",
      [a.deviceId],
    );
    serverHeldNumber = held?.doc_number ?? null;
    const expectedNumber = formatDocNumber('PV', a.code, 2026, PER_DEVICE + 1);
    return {
      pass: held?.status === 'quarantined' && held.quarantine_reason === 'period_closed' && held.doc_number === expectedNumber,
      detail: JSON.stringify(held ?? null) + ` expected number ${expectedNumber}`,
    };
  });
  await check('server trial balance for this run', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      `SELECT COALESCE(SUM(l.debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(l.credit), 0)::numeric(18,2)::text AS credit
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN payment_vouchers v ON v.id = e.document_id
       WHERE v.device_id = ANY($1)`,
      [deviceIds],
    );
    return {
      pass: sameMoney(totals!.debit, expectedRunTotal) && sameMoney(totals!.credit, expectedRunTotal),
      detail: `${totals!.debit} / ${totals!.credit} (expected ${expectedRunTotal} both)`,
    };
  });
  let companyTotals: { debit: string; credit: string } | null = null;
  await check('server company-wide trial balance is balanced and non-zero', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      'SELECT COALESCE(SUM(debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(credit), 0)::numeric(18,2)::text AS credit FROM journal_lines WHERE company_id = $1',
      [DEV_COMPANY_ID],
    );
    companyTotals = totals!;
    return {
      pass: sameMoney(totals!.debit, totals!.credit) && compareMoney(toMoney(totals!.debit), toMoney('0')) !== 0,
      detail: `${totals!.debit} / ${totals!.credit}`,
    };
  });

  // 5) Device-side checks.
  await check('device A sees its voucher as quarantined, number not reverted', async () => {
    let local: { status: string; doc_number: string | null } | null = null;
    await waitFor('device A local voucher status is quarantined', async () => {
      local = await a.db.getOptional<{ status: string; doc_number: string | null }>(
        "SELECT status, doc_number FROM payment_vouchers WHERE doc_date = '2026-10-31' AND device_id = ?",
        [a.deviceId],
      );
      return local?.status === 'quarantined';
    });
    const held = local as { status: string; doc_number: string | null } | null;
    return {
      pass: held?.status === 'quarantined' && serverHeldNumber !== null && held.doc_number === serverHeldNumber,
      detail: `local ${JSON.stringify(held)} vs server number ${serverHeldNumber}`,
    };
  });
  for (const client of clients) {
    await check(`${client.name} local trial balance matches the server`, async () => {
      if (!companyTotals) throw new Error('server company totals unavailable');
      const expected: { debit: string; credit: string } = companyTotals;
      let local = { debit: '?', credit: '?' };
      await waitFor(`${client.name} local trial balance matches ${expected.debit} / ${expected.credit} (last ${local.debit} / ${local.credit})`, async () => {
        local = await trialBalance(client.db);
        return sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit);
      });
      const pass = sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit);
      return { pass, detail: `local ${local.debit} / ${local.credit}, server ${expected.debit} / ${expected.credit}` };
    });
  }

  // 6) Replaying old uploads creates nothing new.
  await check('replaying old uploads creates no duplicates', async () => {
    const before = await countEntries(deviceIds);
    const replay = await api.upload(a.token, a.deviceId, aOpsBeforeSync);
    const after = await countEntries(deviceIds);
    return {
      pass: replay.applied === aOpsBeforeSync.length && replay.quarantined === 0 && after === before,
      detail: `${JSON.stringify(replay)} for ${aOpsBeforeSync.length} ops; entries ${before} -> ${after}`,
    };
  });
} catch (error) {
  record('script completed', false, String(error));
} finally {
  console.table(results);
  for (const client of clients) {
    try {
      await client.db.disconnect();
    } catch {
      /* keep cleaning up */
    }
    try {
      await client.db.close();
    } catch {
      /* keep cleaning up */
    }
  }
  try {
    await pool.end();
  } catch {
    /* keep cleaning up */
  }
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  process.exit(results.length > 0 && results.every((result) => result.pass) ? 0 : 1);
}
