import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import pg from 'pg';
import {
  ApiError,
  EngazConnector,
  buildSyncFile,
  completeLogin,
  createApiClient,
  createDraftVoucher,
  createTokenManager,
  exportPendingOps,
  finalizeVoucher,
  trialBalance,
  type LoginResponse,
  type TokenManager,
} from '@engaz/data';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, DEV_USER_EMAILS, compareMoney, formatDocNumber, newId, sumMoney, toMoney } from '@engaz/domain';
import { encryptSyncFile } from '@engaz/sync';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
const PASSWORD = process.env.DEV_SEED_PASSWORD ?? '';
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!PASSWORD) throw new Error('DEV_SEED_PASSWORD is required (the value seed:dev used)');
const PER_DEVICE = 20;

const api = createApiClient(API_URL);
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const clients: Client[] = [];
const tempDirs: string[] = [];
const results: { check: string; pass: boolean; detail: string }[] = [];

interface Client {
  name: string;
  db: PowerSyncDatabase;
  login: LoginResponse;
  tokens: TokenManager;
  deviceId: string;
  code: string;
}

function record(check: string, pass: boolean, detail: string): void {
  results.push({ check, pass, detail });
}

async function check(label: string, fn: () => Promise<{ pass: boolean; detail: string }>): Promise<void> {
  try {
    const outcome = await fn();
    record(label, outcome.pass, outcome.detail);
  } catch (error) {
    record(label, false, error instanceof Error ? error.message : String(error));
  }
}

async function serverRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(label: string, condition: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await condition()) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

/**
 * Login and refresh are limited per IP (10 a minute, 429 rate_limited) and argon2 runs at most 3 at a time (503 busy).
 * Both answers carry Retry-After: wait that long and try again, instead of raising the limits for this run.
 * A lockout (429 too_many_attempts) is not transient and fails at once.
 */
async function withBackoff<T>(call: () => Promise<T>, attempts = 6): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      const transient = error instanceof ApiError && ((error.status === 429 && error.code === 'rate_limited') || (error.status === 503 && error.code === 'busy'));
      if (!transient || attempt >= attempts) throw error;
      await sleep(((error.retryAfterSeconds ?? 1) + 1) * 1000);
    }
  }
}

const login = (email: string, kind: 'desktop' | 'web' | 'mobile', deviceId?: string): Promise<LoginResponse> =>
  withBackoff(() => api.login(email, PASSWORD, deviceId === undefined ? { kind } : { kind, deviceId }));

/** "403 device_mismatch" style text for a refused call, or "accepted". */
async function refusal(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return 'accepted';
  } catch (error) {
    if (!(error instanceof ApiError)) return String(error);
    return `${error.status} ${error.code}${error.body.wipe === undefined ? '' : ` wipe=${String(error.body.wipe)}`}`;
  }
}

async function makeClient(name: string, email: string, kind: 'desktop' | 'web' | 'mobile'): Promise<Client> {
  const response = await login(email, kind);
  const dir = mkdtempSync(join(tmpdir(), `engaz-${name}-`));
  tempDirs.push(dir);
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${name}.db`, dbLocation: dir } });
  await db.init();
  await completeLogin(db, API_URL, response);
  const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => record(`${name} stays signed in`, false, JSON.stringify(failure)) });
  tokens.setInitial(response);
  const client: Client = { name, db, login: response, tokens, deviceId: response.device.id, code: response.device.code };
  clients.push(client);
  return client;
}

async function connect(client: Client): Promise<void> {
  const connector = new EngazConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => client.tokens.getAccessToken(),
    getDeviceId: async () => client.deviceId,
    onApiError: (error) => {
      client.tokens.handleApiError(error);
    },
  });
  await client.db.connect(connector, { connectionMethod: SyncStreamConnectionMethod.HTTP });
}

async function localCount(client: Client, sql: string, params: unknown[] = []): Promise<number> {
  return (await client.db.get<{ n: number }>(sql, params)).n;
}

async function workOffline(client: Client, count: number, docDate: string, cashBoxId: string, projectId: string | null): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const id = await createDraftVoucher(client.db, { docDate, amount: `${100 * i}.25`, cashBoxId, expenseAccount: '5201-LABOR', projectId, memo: `${client.name} #${i}` });
    await finalizeVoucher(client.db, id);
  }
}

const runId = Date.now().toString(36);
const EXPECTED_SEQS = [PER_DEVICE + 1, PER_DEVICE, PER_DEVICE];
const expectedRunTotal = sumMoney(Array.from({ length: PER_DEVICE * 3 }, (_, index) => toMoney(`${100 * ((index % PER_DEVICE) + 1)}.25`)));
const sameMoney = (x: string, y: string): boolean => compareMoney(toMoney(x), toMoney(y)) === 0;

const setOctober = async (status: 'open' | 'closed'): Promise<void> => {
  await pool.query('UPDATE periods SET status = $2 WHERE company_id = $1 AND year = 2026 AND month = 10', [DEV_COMPANY_ID, status]);
};

try {
  await check('precondition: periods 2026-10 and 2026-11 exist, 2026-11 open', async () => {
    const rows = await serverRows<{ month: number; status: string }>('SELECT month, status FROM periods WHERE company_id = $1 AND year = 2026 AND month IN (10, 11)', [DEV_COMPANY_ID]);
    const oct = rows.find((row) => row.month === 10)?.status;
    const nov = rows.find((row) => row.month === 11)?.status;
    return { pass: oct !== undefined && nov === 'open', detail: `2026-10=${oct ?? 'missing'}, 2026-11=${nov ?? 'missing'}; if wrong run: pnpm --filter @engaz/api seed:dev` };
  });

  const owner = await login(DEV_USER_EMAILS.owner, 'desktop');
  /** Review M14: a fresh owner token on the same device, for calls late in the run (the first one lasts 15 minutes). */
  const ownerToken = async (): Promise<string> => (await login(DEV_USER_EMAILS.owner, 'desktop', owner.device.id)).accessToken;
  const projectRows = await serverRows<{ id: string; code: string }>("SELECT id, code FROM projects WHERE company_id = $1 AND code IN ('P1', 'P2')", [DEV_COMPANY_ID]);
  const p1 = projectRows.find((row) => row.code === 'P1')?.id;
  const p2 = projectRows.find((row) => row.code === 'P2')?.id;
  if (!p1 || !p2) throw new Error('projects P1/P2 missing: run pnpm --filter @engaz/api seed:dev');

  // A and C are site engineers (C never gets internet), B the treasurer, HQ the accountant, AUD the auditor.
  const a = await makeClient(`engineer1-${runId}`, DEV_USER_EMAILS.engineer1, 'mobile');
  const b = await makeClient(`treasurer-${runId}`, DEV_USER_EMAILS.treasurer, 'desktop');
  const c = await makeClient(`engineer2-${runId}`, DEV_USER_EMAILS.engineer2, 'mobile');
  const hq = await makeClient(`accountant-${runId}`, DEV_USER_EMAILS.accountant, 'desktop');
  const aud = await makeClient(`auditor-${runId}`, DEV_USER_EMAILS.auditor, 'web');
  const runDevices = [a.deviceId, b.deviceId, c.deviceId];

  // The owner gives each paying device its own box (spec 5.4, A12).
  const giveBox = async (kind: 'cash' | 'custody', client: Client, projectId: string | null): Promise<string> => {
    const accountCode = `${kind === 'cash' ? '1101' : '1301'}-${client.code}`;
    const { id } = await api.createCashBox(owner.accessToken, { name: `${kind} ${client.code} ${runId}`, kind, accountCode, projectId });
    await api.setCashBoxOwner(owner.accessToken, id, client.deviceId);
    return id;
  };
  // October opens before the boxes are created (WAL order), so every checkpoint that carries a box also carries
  // October = open, and device A waits until it sees it open before going offline (spec 5.8, review I3 / R-I1).
  await setOctober('open');
  const boxA = await giveBox('custody', a, p1);
  const boxB = await giveBox('cash', b, null);
  const boxC = await giveBox('custody', c, p2);

  // The first login is online (spec 5.12): each paying device syncs its box once, then goes offline. The server closes
  // October right after, so device A learns "open" and posts into it offline.
  for (const [client, boxId] of [
    [a, boxA],
    [b, boxB],
    [c, boxC],
  ] as const) {
    await connect(client);
    await waitFor(`${client.name} receives its cash box`, async () => (await localCount(client, 'SELECT count(*) AS n FROM cash_boxes WHERE id = ?', [boxId])) === 1);
    if (client === a) {
      await waitFor(`${client.name} sees 2026-10 open`, async () => (await localCount(client, "SELECT count(*) AS n FROM periods WHERE year = 2026 AND month = 10 AND status = 'open'", [])) === 1);
    }
    await client.db.disconnect();
  }
  await setOctober('closed');

  // 1) Offline work. A also posts into October, which the server closed after A last synced.
  await workOffline(a, PER_DEVICE, '2026-11-20', boxA, p1);
  await workOffline(b, PER_DEVICE, '2026-11-21', boxB, null);
  await workOffline(c, PER_DEVICE, '2026-11-22', boxC, p2);
  await workOffline(a, 1, '2026-10-31', boxA, p1);
  const aOpsBeforeSync = await exportPendingOps(a.db);

  // 2) C never gets internet: HQ imports its sync file.
  const cOps = await exportPendingOps(c.db);
  const cFile = await buildSyncFile(c.db);
  await check('sync file import by the accountant', async () => {
    const imported = await api.importSyncFile(await hq.tokens.getAccessToken(), cFile);
    return { pass: imported.applied === cOps.length && imported.quarantined === 0, detail: `applied ${imported.applied}/${cOps.length} ops, quarantined ${imported.quarantined}` };
  });

  // 3) Device identity and permissions (M0 report tasks 2.5 and 3.1).
  await check('an upload naming another device is refused', async () => {
    const outcome = await refusal(api.upload(await a.tokens.getAccessToken(), b.deviceId, []));
    return { pass: outcome === '403 device_mismatch', detail: outcome };
  });
  await check('a sync file forged with another device key is refused', async () => {
    const forged = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: c.deviceId, exportedAt: new Date().toISOString(), ops: [] }, a.login.syncFileKeyHex);
    const outcome = await refusal(api.importSyncFile(await hq.tokens.getAccessToken(), forged));
    return { pass: outcome === '400 invalid_sync_file', detail: outcome };
  });
  await check('an engineer cannot import sync files (A13: owner, accountant and treasurer only)', async () => {
    const outcome = await refusal(api.importSyncFile(await a.tokens.getAccessToken(), cFile));
    return { pass: outcome === '403 forbidden', detail: outcome };
  });
  await check('an auditor voucher is held as forbidden', async () => {
    const id = newId();
    const result = await api.upload(await aud.tokens.getAccessToken(), aud.deviceId, [
      {
        op: 'PUT',
        table: 'payment_vouchers',
        id,
        data: {
          company_id: DEV_COMPANY_ID,
          device_id: aud.deviceId,
          doc_number: formatDocNumber('PV', aud.code, 2026, 1),
          seq: 1,
          status: 'posted',
          doc_date: '2026-11-23',
          amount: '10.00',
          cash_box_id: boxB,
          cash_account: `1101-${b.code}`,
          expense_account: '5201-LABOR',
          project_id: null,
          memo: 'auditor',
          rev: 1,
          created_at: new Date().toISOString(),
        },
      },
    ]);
    const [row] = await serverRows<{ status: string; quarantine_reason: string }>('SELECT status, quarantine_reason FROM payment_vouchers WHERE id = $1', [id]);
    return { pass: result.quarantined === 1 && row?.status === 'quarantined' && row.quarantine_reason === 'forbidden', detail: `${JSON.stringify(result)} ${JSON.stringify(row ?? null)}` };
  });

  // 4) Everyone connects and syncs.
  await Promise.all(clients.map((client) => connect(client)));
  for (const client of clients) {
    await check(`${client.name} upload queue drains`, async () => {
      await waitFor(`${client.name} upload queue empty`, async () => (await client.db.getUploadQueueStats()).count === 0);
      return { pass: true, detail: 'queue empty' };
    });
  }

  // 5) Each role holds exactly its scope (spec 5.9, A8).
  const placeholders = runDevices.map(() => '?').join(', ');
  const scopes: [Client, number, string][] = [
    [a, PER_DEVICE + 1, 'only its own P1 vouchers'],
    [c, PER_DEVICE, 'only its own P2 vouchers'],
    [b, PER_DEVICE * 3 + 1, 'every voucher (treasury)'],
    [hq, PER_DEVICE * 3 + 1, 'every voucher (full)'],
    [aud, PER_DEVICE * 3 + 1, 'every voucher (read-only)'],
  ];
  for (const [client, expected, why] of scopes) {
    await check(`${client.name} holds ${why}`, async () => {
      let n = -1;
      await waitFor(`${client.name} holds ${expected} vouchers of this run`, async () => {
        n = await localCount(client, `SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, runDevices);
        return n === expected;
      });
      return { pass: n === expected, detail: `${n} vouchers (expected ${expected})` };
    });
  }
  for (const client of [a, b, c]) {
    await check(`${client.name} holds no ledger rows`, async () => {
      let n = -1;
      await waitFor(`${client.name} journal_lines empty`, async () => {
        n = await localCount(client, 'SELECT count(*) AS n FROM journal_lines');
        return n === 0;
      });
      return { pass: n === 0, detail: `${n} journal lines` };
    });
  }

  // 6) Server-side checks.
  const countEntries = async (ids: string[]): Promise<number> =>
    Number(
      (await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM journal_entries e JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)', [ids]))[0]!.n,
    );
  for (const [index, client] of [a, b, c].entries()) {
    const expected = EXPECTED_SEQS[index]!;
    await check(`${client.name} numbering has no gaps`, async () => {
      const seqs = (await serverRows<{ seq: number }>('SELECT seq FROM payment_vouchers WHERE device_id = $1 ORDER BY seq', [client.deviceId])).map((row) => row.seq);
      return { pass: seqs.length === expected && seqs.every((seq, i) => seq === i + 1), detail: `${seqs.length} numbers (expected ${expected}), seqs ${seqs.join(',')}` };
    });
  }
  for (const client of [a, b, c]) {
    await check(`${client.name} has exactly ${PER_DEVICE} entries`, async () => {
      const n = await countEntries([client.deviceId]);
      return { pass: n === PER_DEVICE, detail: `${n} entries (expected ${PER_DEVICE})` };
    });
  }
  await check('device C (file, then online): no duplicates', async () => {
    const [vouchers] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM payment_vouchers WHERE device_id = $1', [c.deviceId]);
    const entriesC = await countEntries([c.deviceId]);
    const [held] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM sync_quarantine WHERE device_id = $1', [c.deviceId]);
    return {
      pass: Number(vouchers!.n) === PER_DEVICE && entriesC === PER_DEVICE && Number(held!.n) === 0,
      detail: `${vouchers!.n} vouchers, ${entriesC} entries, ${held!.n} quarantine rows (expected ${PER_DEVICE}/${PER_DEVICE}/0)`,
    };
  });
  let serverHeldNumber: string | null = null;
  await check('closed-period voucher held on the server, number kept', async () => {
    const [held] = await serverRows<{ status: string; quarantine_reason: string; doc_number: string | null }>(
      "SELECT status, quarantine_reason, doc_number FROM payment_vouchers WHERE device_id = $1 AND doc_date = '2026-10-31'",
      [a.deviceId],
    );
    serverHeldNumber = held?.doc_number ?? null;
    const expectedNumber = formatDocNumber('PV', a.code, 2026, PER_DEVICE + 1);
    return { pass: held?.status === 'quarantined' && held.quarantine_reason === 'period_closed' && held.doc_number === expectedNumber, detail: `${JSON.stringify(held ?? null)} expected ${expectedNumber}` };
  });
  await check('server trial balance for this run', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      `SELECT COALESCE(SUM(l.debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(l.credit), 0)::numeric(18,2)::text AS credit
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)`,
      [runDevices],
    );
    return { pass: sameMoney(totals!.debit, expectedRunTotal) && sameMoney(totals!.credit, expectedRunTotal), detail: `${totals!.debit} / ${totals!.credit} (expected ${expectedRunTotal} both)` };
  });
  let companyTotals: { debit: string; credit: string } | null = null;
  await check('server company-wide trial balance is balanced and non-zero', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      'SELECT COALESCE(SUM(debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(credit), 0)::numeric(18,2)::text AS credit FROM journal_lines WHERE company_id = $1',
      [DEV_COMPANY_ID],
    );
    companyTotals = totals!;
    return { pass: sameMoney(totals!.debit, totals!.credit) && !sameMoney(totals!.debit, '0'), detail: `${totals!.debit} / ${totals!.credit}` };
  });

  // 7) Device-side checks.
  await check('device A sees its voucher as quarantined, number not reverted', async () => {
    let local: { status: string; doc_number: string | null } | null = null;
    await waitFor('device A local voucher status is quarantined', async () => {
      local = await a.db.getOptional<{ status: string; doc_number: string | null }>("SELECT status, doc_number FROM payment_vouchers WHERE doc_date = '2026-10-31' AND device_id = ?", [a.deviceId]);
      return local?.status === 'quarantined';
    });
    const held = local as { status: string; doc_number: string | null } | null;
    return { pass: held?.status === 'quarantined' && serverHeldNumber !== null && held.doc_number === serverHeldNumber, detail: `local ${JSON.stringify(held)} vs server ${serverHeldNumber}` };
  });
  for (const client of [hq, aud]) {
    await check(`${client.name} local trial balance matches the server`, async () => {
      if (!companyTotals) throw new Error('server company totals unavailable');
      const expected: { debit: string; credit: string } = companyTotals;
      let local = { debit: '?', credit: '?' };
      await waitFor(`${client.name} local trial balance matches the server`, async () => {
        local = await trialBalance(client.db);
        return sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit);
      });
      return { pass: sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit), detail: `local ${local.debit} / ${local.credit}, server ${expected.debit} / ${expected.credit}` };
    });
  }

  // 8) Replaying old uploads creates nothing new (rev ordering, M0 report task 1.3).
  await check('replaying old uploads creates no duplicates and no false quarantine', async () => {
    const before = await countEntries(runDevices);
    const replay = await api.upload(await a.tokens.getAccessToken(), a.deviceId, aOpsBeforeSync);
    const after = await countEntries(runDevices);
    return { pass: replay.applied === aOpsBeforeSync.length && replay.quarantined === 0 && after === before, detail: `${JSON.stringify(replay)} for ${aOpsBeforeSync.length} ops; entries ${before} -> ${after}` };
  });

  // 9) Remote wipe (A6).
  await check('a revoked device is told to wipe and can no longer upload', async () => {
    const d = await login(DEV_USER_EMAILS.storekeeper, 'web');
    await api.revokeDevice(await ownerToken(), d.device.id, true);
    const refreshed = await refusal(withBackoff(() => api.refresh(d.refreshToken, d.device.id)));
    const uploaded = await refusal(api.upload(d.accessToken, d.device.id, []));
    return { pass: refreshed === '403 device_revoked wipe=true' && uploaded === '403 device_revoked wipe=true', detail: `refresh: ${refreshed}; upload: ${uploaded}` };
  });
} catch (error) {
  record('script completed', false, String(error));
} finally {
  console.table(results);
  console.log(`${results.filter((result) => result.pass).length}/${results.length} PASS`);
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
