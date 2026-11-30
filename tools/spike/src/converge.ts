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
  getSession,
  trialBalance,
  type LoginResponse,
  type TokenManager,
} from '@engaz/data';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, DEV_USER_EMAILS, compareMoney, formatDocNumber, newId, sumMoney, toMoney } from '@engaz/domain';
import { encryptSyncFile, type SyncFilePayload } from '@engaz/sync';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
const PASSWORD = process.env.DEV_SEED_PASSWORD ?? '';
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!PASSWORD) throw new Error('DEV_SEED_PASSWORD is required (the value seed:dev used)');
if (PASSWORD === 'generate-me') throw new Error('DEV_SEED_PASSWORD is still the .env.example placeholder: set your own value in infra/dev/.env and run seed:dev');
const PER_DEVICE = 20;
/** The checks this script must run; a run with fewer or more rows fails even when every row passed. */
const EXPECTED_CHECKS = 36;
/** The longest single backoff sleep, whatever Retry-After says, so one odd header cannot hang the run. */
const MAX_BACKOFF_MS = 60_000;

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
      await sleep(Math.min(((error.retryAfterSeconds ?? 1) + 1) * 1000, MAX_BACKOFF_MS));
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

/** Posts count vouchers on the device and returns their ids. */
async function workOffline(client: Client, count: number, docDate: string, cashBoxId: string, projectId: string | null): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    const id = await createDraftVoucher(client.db, { docDate, amount: `${100 * i}.25`, cashBoxId, expenseAccount: '5201-LABOR', projectId, memo: `${client.name} #${i}` });
    await finalizeVoucher(client.db, id);
    ids.push(id);
  }
  return ids;
}

async function localIds(client: Client, table: 'payment_vouchers' | 'cash_boxes'): Promise<string[]> {
  return (await client.db.getAll<{ id: string }>(`SELECT id FROM ${table}`)).map((row) => row.id);
}

/** Exact set comparison of a device's whole local table against the ids it should hold. */
function compareIds(local: readonly string[], expected: ReadonlySet<string>): { same: boolean; detail: string } {
  const held = new Set(local);
  const missing = [...expected].filter((id) => !held.has(id)).length;
  const extra = [...held].filter((id) => !expected.has(id)).length;
  return { same: missing === 0 && extra === 0, detail: `${held.size} local, ${expected.size} expected, ${missing} missing, ${extra} extra` };
}

const runId = Date.now().toString(36);
const EXPECTED_SEQS = [PER_DEVICE + 1, PER_DEVICE, PER_DEVICE];
const expectedRunTotal = sumMoney(Array.from({ length: PER_DEVICE * 3 }, (_, index) => toMoney(`${100 * ((index % PER_DEVICE) + 1)}.25`)));
const sameMoney = (x: string, y: string): boolean => compareMoney(toMoney(x), toMoney(y)) === 0;

const setOctober = async (status: 'open' | 'closed'): Promise<void> => {
  await pool.query('UPDATE periods SET status = $2 WHERE company_id = $1 AND year = 2026 AND month = 10', [DEV_COMPANY_ID, status]);
};

/** Opens 2026-10 for fn and closes it again whatever happens, so a crash never leaves the dev company with October open. */
async function whileOctoberOpen<T>(fn: () => Promise<T>): Promise<T> {
  await setOctober('open');
  try {
    return await fn();
  } finally {
    await setOctober('closed');
  }
}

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
    const token = await ownerToken();
    const { id } = await api.createCashBox(token, { name: `${kind} ${client.code} ${runId}`, kind, accountCode, projectId });
    await api.setCashBoxOwner(token, id, client.deviceId);
    return id;
  };
  // October opens before the boxes are created (WAL order), so every checkpoint that carries a box also carries
  // October = open, and device A waits until it sees it open before going offline (spec 5.8, review I3 / R-I1).
  // The first login is online (spec 5.12): each paying device syncs its box once, then goes offline. The server closes
  // October right after, so device A learns "open" and posts into it offline.
  const [boxA, boxB, boxC] = await whileOctoberOpen(async () => {
    const boxes = [await giveBox('custody', a, p1), await giveBox('cash', b, null), await giveBox('custody', c, p2)] as const;
    for (const [client, boxId] of [
      [a, boxes[0]],
      [b, boxes[1]],
      [c, boxes[2]],
    ] as const) {
      await connect(client);
      await waitFor(`${client.name} receives its cash box`, async () => (await localCount(client, 'SELECT count(*) AS n FROM cash_boxes WHERE id = ?', [boxId])) === 1);
      if (client === a) {
        await waitFor(`${client.name} sees 2026-10 open`, async () => (await localCount(client, "SELECT count(*) AS n FROM periods WHERE year = 2026 AND month = 10 AND status = 'open'", [])) === 1);
      }
      await client.db.disconnect();
    }
    return boxes;
  });

  // 1) Offline work. A also posts into October, which the server closed after A last synced.
  const aCreated = await workOffline(a, PER_DEVICE, '2026-11-20', boxA, p1);
  await workOffline(b, PER_DEVICE, '2026-11-21', boxB, null);
  const cCreated = await workOffline(c, PER_DEVICE, '2026-11-22', boxC, p2);
  aCreated.push(...(await workOffline(a, 1, '2026-10-31', boxA, p1)));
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
  await check('a sync file forged with another device key is refused (the same file with its own key is accepted)', async () => {
    const payload: SyncFilePayload = { v: 2, companyId: DEV_COMPANY_ID, deviceId: c.deviceId, exportedAt: new Date().toISOString(), ops: [] };
    const outcome = await refusal(api.importSyncFile(await hq.tokens.getAccessToken(), encryptSyncFile(payload, a.login.syncFileKeyHex)));
    // Positive control: only the key differs, so the 400 above comes from the forgery, not from the payload.
    const control = await api.importSyncFile(await hq.tokens.getAccessToken(), encryptSyncFile(payload, c.login.syncFileKeyHex));
    return {
      pass: outcome === '400 invalid_sync_file' && control.applied === 0 && control.quarantined === 0,
      detail: `forged: ${outcome}; own key: ${JSON.stringify(control)}`,
    };
  });
  await check('an engineer, a storekeeper or an auditor cannot import sync files (A13: owner, accountant and treasurer only)', async () => {
    const storekeeper = await login(DEV_USER_EMAILS.storekeeper, 'web');
    const outcomes = {
      engineer: await refusal(api.importSyncFile(await a.tokens.getAccessToken(), cFile)),
      storekeeper: await refusal(api.importSyncFile(storekeeper.accessToken, cFile)),
      auditor: await refusal(api.importSyncFile(await aud.tokens.getAccessToken(), cFile)),
    };
    return { pass: Object.values(outcomes).every((outcome) => outcome === '403 forbidden'), detail: JSON.stringify(outcomes) };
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

  // 5) The treasurer, accountant and auditor hold every voucher of this run (spec 5.9, A8). A and C are checked in 8.
  const placeholders = runDevices.map(() => '?').join(', ');
  const scopes: [Client, string][] = [
    [b, 'every voucher (treasury)'],
    [hq, 'every voucher (full)'],
    [aud, 'every voucher (read-only)'],
  ];
  const runVouchers = PER_DEVICE * 3 + 1;
  for (const [client, why] of scopes) {
    await check(`${client.name} holds ${why}`, async () => {
      let n = -1;
      await waitFor(`${client.name} holds ${runVouchers} vouchers of this run`, async () => {
        n = await localCount(client, `SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, runDevices);
        return n === runVouchers;
      });
      return { pass: n === runVouchers, detail: `${n} vouchers (expected ${runVouchers})` };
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

  // 8) Site scope, once sync has settled: hq and aud now hold every voucher of the run and the whole ledger. Each engineer's
  // whole local table (no device filter) must be exactly the vouchers it made plus its projects' vouchers, and its boxes
  // exactly the ones its user owns (sync streams site, own_device_vouchers and own_cash_boxes; A8, A9).
  for (const [client, created, runBox] of [
    [a, aCreated, boxA],
    [c, cCreated, boxC],
  ] as const) {
    await check(`${client.name} holds exactly its own and its projects' vouchers and its own boxes`, async () => {
      const userId = client.login.user.id;
      const projectVouchers = await serverRows<{ id: string }>(
        'SELECT v.id FROM payment_vouchers v JOIN user_projects up ON up.project_id = v.project_id WHERE v.company_id = $1 AND up.user_id = $2',
        [DEV_COMPANY_ID, userId],
      );
      const ownBoxes = await serverRows<{ id: string }>('SELECT id FROM cash_boxes WHERE company_id = $1 AND owner_user_id = $2', [DEV_COMPANY_ID, userId]);
      const expectedVouchers = new Set([...created, ...projectVouchers.map((row) => row.id)]);
      const expectedBoxes = new Set(ownBoxes.map((row) => row.id));
      // Wait only for expected rows to arrive; an extra row fails at once instead of being waited out.
      await waitFor(`${client.name} has every expected voucher and box`, async () => {
        const vouchers = new Set(await localIds(client, 'payment_vouchers'));
        const boxes = new Set(await localIds(client, 'cash_boxes'));
        return [...expectedVouchers].every((id) => vouchers.has(id)) && [...expectedBoxes].every((id) => boxes.has(id));
      });
      const vouchers = compareIds(await localIds(client, 'payment_vouchers'), expectedVouchers);
      const boxes = compareIds(await localIds(client, 'cash_boxes'), expectedBoxes);
      return {
        pass: vouchers.same && boxes.same && expectedBoxes.has(runBox),
        detail: `vouchers: ${vouchers.detail}; boxes: ${boxes.detail}, run box ${expectedBoxes.has(runBox) ? 'included' : 'missing'}`,
      };
    });
  }
  // The ledger reached hq and aud above, so it is flowing; a, b and c must hold none of it. finalizeVoucher also writes
  // the entry locally, and those rows go once the device applies a checkpoint after its upload: wait for that, bounded.
  for (const client of [a, b, c]) {
    await check(`${client.name} holds no ledger rows`, async () => {
      let entries = -1;
      let lines = -1;
      await waitFor(`${client.name} holds no journal rows`, async () => {
        entries = await localCount(client, 'SELECT count(*) AS n FROM journal_entries');
        lines = await localCount(client, 'SELECT count(*) AS n FROM journal_lines');
        return entries === 0 && lines === 0;
      });
      return { pass: entries === 0 && lines === 0, detail: `${entries} journal entries, ${lines} journal lines` };
    });
  }

  // 9) Replaying old uploads creates nothing new (rev ordering, M0 report task 1.3).
  await check('replaying old uploads creates no duplicates and no false quarantine', async () => {
    const before = await countEntries(runDevices);
    const replay = await api.upload(await a.tokens.getAccessToken(), a.deviceId, aOpsBeforeSync);
    const after = await countEntries(runDevices);
    return { pass: replay.applied === aOpsBeforeSync.length && replay.quarantined === 0 && after === before, detail: `${JSON.stringify(replay)} for ${aOpsBeforeSync.length} ops; entries ${before} -> ${after}` };
  });

  // 10) Remote wipe (A6).
  await check('a revoked device is told to wipe and can no longer upload; its file is refused under a code of its own (review I1)', async () => {
    const d = await login(DEV_USER_EMAILS.storekeeper, 'web');
    const file = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: d.device.id, exportedAt: new Date().toISOString(), ops: [] }, d.syncFileKeyHex);
    await api.revokeDevice(await ownerToken(), d.device.id, true);
    const refreshed = await refusal(withBackoff(() => api.refresh(d.refreshToken, d.device.id)));
    const uploaded = await refusal(api.upload(d.accessToken, d.device.id, []));
    // The importer must never read the file device's refusal as a revoke + wipe of its own device.
    const imported = await refusal(api.importSyncFile(await hq.tokens.getAccessToken(), file));
    return {
      pass: refreshed === '403 device_revoked wipe=true' && uploaded === '403 device_revoked wipe=true' && imported === '403 source_device_revoked',
      detail: `refresh: ${refreshed}; upload: ${uploaded}; import by hq: ${imported}`,
    };
  });

  // 11) Sync files from devices that are no longer active (A6, A7, Ahmed's round-2 decision). Each uses a fresh treasurer
  // device that syncs its own box once, then posts one voucher offline and exports its file.
  const offlineFileDevice = async (label: string): Promise<{ client: Client; voucherId: string; ops: number; file: string }> => {
    const client = await makeClient(`${label}-${runId}`, DEV_USER_EMAILS.treasurer, 'desktop');
    const boxId = await giveBox('cash', client, null);
    await connect(client);
    await waitFor(`${client.name} receives its cash box`, async () => (await localCount(client, 'SELECT count(*) AS n FROM cash_boxes WHERE id = ?', [boxId])) === 1);
    await client.db.disconnect();
    const [voucherId] = await workOffline(client, 1, '2026-11-24', boxId, null);
    return { client, voucherId: voucherId!, ops: (await exportPendingOps(client.db)).length, file: await buildSyncFile(client.db) };
  };
  const entriesFor = async (voucherId: string): Promise<number> =>
    Number((await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM journal_entries WHERE document_id = $1', [voucherId]))[0]!.n);
  await check('a sync file from a device revoked without wipe is stored, every op held as device_revoked', async () => {
    const held = await offlineFileDevice('revoked-treasurer');
    const revoked = await api.revokeDevice(await ownerToken(), held.client.deviceId, false);
    const imported = await api.importSyncFile(await hq.tokens.getAccessToken(), held.file);
    const [voucher] = await serverRows<{ status: string; quarantine_reason: string | null }>('SELECT status, quarantine_reason FROM payment_vouchers WHERE id = $1', [held.voucherId]);
    const reasons = await serverRows<{ reason: string; n: string }>('SELECT reason, count(*)::text AS n FROM sync_quarantine WHERE device_id = $1 GROUP BY reason', [held.client.deviceId]);
    const entries = await entriesFor(held.voucherId);
    const everyOpHeld = reasons.length === 1 && reasons[0]!.reason === 'device_revoked' && Number(reasons[0]!.n) === held.ops;
    return {
      pass:
        revoked.wipe === false && imported.applied === 0 && imported.quarantined === held.ops && everyOpHeld && voucher?.status === 'quarantined' && voucher.quarantine_reason === 'device_revoked' && entries === 0,
      detail: `revoke ${JSON.stringify(revoked)}; import ${JSON.stringify(imported)} for ${held.ops} ops; quarantine ${JSON.stringify(reasons)}; voucher ${JSON.stringify(voucher ?? null)}; ${entries} entries`,
    };
  });
  await check('a sync file from a signed-out device is applied and posted (its user is active)', async () => {
    const out = await offlineFileDevice('signedout-treasurer');
    const session = await getSession(out.client.db);
    if (!session) throw new Error(`${out.client.name} has no local session`);
    await withBackoff(() => api.logout(session.refreshToken, out.client.deviceId));
    const [device] = await serverRows<{ revoked_reason: string | null }>('SELECT revoked_reason FROM devices WHERE id = $1', [out.client.deviceId]);
    const imported = await api.importSyncFile(await hq.tokens.getAccessToken(), out.file);
    const [voucher] = await serverRows<{ status: string; doc_number: string | null }>('SELECT status, doc_number FROM payment_vouchers WHERE id = $1', [out.voucherId]);
    const entries = await entriesFor(out.voucherId);
    const expectedNumber = formatDocNumber('PV', out.client.code, 2026, 1);
    return {
      pass: device?.revoked_reason === 'signed_out' && imported.applied === out.ops && imported.quarantined === 0 && voucher?.status === 'posted' && voucher.doc_number === expectedNumber && entries === 1,
      detail: `device ${device?.revoked_reason ?? 'missing'}; import ${JSON.stringify(imported)} for ${out.ops} ops; voucher ${JSON.stringify(voucher ?? null)} expected ${expectedNumber}; ${entries} entries`,
    };
  });
} catch (error) {
  record('script completed', false, String(error));
} finally {
  console.table(results);
  const passed = results.filter((result) => result.pass).length;
  console.log(`${passed}/${results.length} PASS${results.length === EXPECTED_CHECKS ? '' : ` (expected ${EXPECTED_CHECKS} checks)`}`);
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
  process.exit(results.length === EXPECTED_CHECKS && passed === EXPECTED_CHECKS ? 0 : 1);
}
