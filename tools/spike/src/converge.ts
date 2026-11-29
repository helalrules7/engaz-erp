import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import pg from 'pg';
import {
  AlatifConnector,
  buildSyncFile,
  createApiClient,
  createDraftVoucher,
  exportPendingOps,
  finalizeVoucher,
  saveLocalDevice,
  trialBalance,
} from '@alatif/data';
import { AppSchema } from '@alatif/db/client-schema';
import { DEV_COMPANY_ID } from '@alatif/domain';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
const PER_DEVICE = 20;

const api = createApiClient(API_URL, { devSecret: process.env.SPIKE_DEV_SECRET ?? null });
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const results: { check: string; pass: boolean; detail: string }[] = [];

interface Client {
  name: string;
  db: PowerSyncDatabase;
  token: string;
  deviceId: string;
  code: string;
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
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: `${name}.db`, dbLocation: mkdtempSync(join(tmpdir(), `alatif-${name}-`)) },
  });
  await db.init();
  await saveLocalDevice(db, {
    deviceId: registration.deviceId,
    deviceCode: registration.code,
    companyId: registration.companyId,
    userId: name,
    syncFileKeyHex: registration.syncFileKeyHex,
  });
  return { name, db, token, deviceId: registration.deviceId, code: registration.code };
}

async function workOffline(client: Client, count: number, docDate: string): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const id = await createDraftVoucher(client.db, {
      docDate,
      amount: `${100 * i}.25`,
      cashAccount: `1101-${client.code}`,
      expenseAccount: '5201-LABOR',
      projectId: null,
      memo: `${client.name} #${i}`,
    });
    await finalizeVoucher(client.db, id);
  }
}

async function connect(client: Client): Promise<void> {
  const connector = new AlatifConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => api.devToken(client.name, DEV_COMPANY_ID),
    getDeviceId: async () => client.deviceId,
  });
  await client.db.connect(connector, { connectionMethod: SyncStreamConnectionMethod.HTTP });
}

const runId = Date.now().toString(36);
const a = await makeClient(`spike-a-${runId}`, 'mobile');
const b = await makeClient(`spike-b-${runId}`, 'desktop');
const c = await makeClient(`spike-c-${runId}`, 'mobile');
const clients = [a, b, c];
const deviceIds = clients.map((client) => client.deviceId);

// 1) All three devices work offline. Device A also posts into October, which the server closed.
await workOffline(a, PER_DEVICE, '2026-11-20');
await workOffline(b, PER_DEVICE, '2026-11-21');
await workOffline(c, PER_DEVICE, '2026-11-22');
await workOffline(a, 1, '2026-10-31');
const aOpsBeforeSync = await exportPendingOps(a.db);

// 2) Device C has no internet: HQ imports its sync file.
const hqToken = await api.devToken(`spike-hq-${runId}`, DEV_COMPANY_ID);
const imported = await api.importSyncFile(hqToken, await buildSyncFile(c.db));
record('sync file import', imported.applied > 0 && imported.quarantined === 0, JSON.stringify(imported));

// 3) Everyone connects and syncs.
await Promise.all(clients.map((client) => connect(client)));
for (const client of clients) {
  await waitFor(`${client.name} upload queue empty`, async () => (await client.db.getUploadQueueStats()).count === 0);
}
const expectedVouchers = PER_DEVICE * 3 + 1;
const placeholders = deviceIds.map(() => '?').join(', ');
for (const client of clients) {
  await waitFor(`${client.name} sees every voucher of this run`, async () => {
    const row = await client.db.get<{ n: number }>(`SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, deviceIds);
    return row.n === expectedVouchers;
  });
}

// 4) Server-side checks.
for (const client of clients) {
  const seqs = (await serverRows<{ seq: number }>('SELECT seq FROM payment_vouchers WHERE device_id = $1 ORDER BY seq', [client.deviceId])).map((row) => row.seq);
  const gapless = seqs.every((seq, index) => seq === index + 1);
  record(`${client.name} numbering has no gaps`, gapless, `${seqs.length} numbers`);
}
const countEntries = async () =>
  (
    await serverRows<{ n: string }>(
      'SELECT count(*)::text AS n FROM journal_entries e JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)',
      [deviceIds],
    )
  )[0]!.n;
const entries = await countEntries();
record('exactly one entry per posted voucher', entries === String(PER_DEVICE * 3), `${entries} entries`);
const [held] = await serverRows<{ status: string; quarantine_reason: string }>(
  "SELECT status, quarantine_reason FROM payment_vouchers WHERE device_id = $1 AND doc_date = '2026-10-31'",
  [a.deviceId],
);
record('closed-period voucher quarantined on the server', held?.status === 'quarantined' && held.quarantine_reason === 'period_closed', JSON.stringify(held));
const [companyTotals] = await serverRows<{ debit: string; credit: string }>(
  'SELECT COALESCE(SUM(debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(credit), 0)::numeric(18,2)::text AS credit FROM journal_lines WHERE company_id = $1',
  [DEV_COMPANY_ID],
);
record('server trial balance is balanced', companyTotals!.debit === companyTotals!.credit, `${companyTotals!.debit} / ${companyTotals!.credit}`);

// 5) Device-side checks.
const aHeld = await a.db.get<{ status: string }>("SELECT status FROM payment_vouchers WHERE doc_date = '2026-10-31' AND device_id = ?", [a.deviceId]);
record('device A sees its voucher as quarantined (not silently reverted)', aHeld.status === 'quarantined', aHeld.status);
for (const client of clients) {
  await waitFor(`${client.name} local trial balance matches the server`, async () => {
    const local = await trialBalance(client.db);
    return local.debit === companyTotals!.debit && local.credit === companyTotals!.credit;
  });
  record(`${client.name} local trial balance matches the server`, true, companyTotals!.debit);
}

// 6) Replaying old uploads creates nothing new.
const replay = await api.upload(a.token, a.deviceId, aOpsBeforeSync);
const entriesAfterReplay = await countEntries();
record('replaying old uploads creates no duplicates', entriesAfterReplay === entries, JSON.stringify(replay));

console.table(results);
for (const client of clients) await client.db.close();
await pool.end();
process.exit(results.every((result) => result.pass) ? 0 : 1);
