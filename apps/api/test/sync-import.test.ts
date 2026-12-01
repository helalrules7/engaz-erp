import { eq } from 'drizzle-orm';
import { devices, journalEntries, paymentVouchers, refreshSessions, syncQuarantine, users } from '@engaz/db';
import { formatDocNumber, newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp, type SyncFilePayload } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCashBox, loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let author: TestSession;
let accountant: TestSession;
let treasurerHq: TestSession;
let cashBoxId: string;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  author = await loginAs(env.app, seeded, 'treasurer', 'mobile');
  accountant = await loginAs(env.app, seeded, 'accountant', 'desktop');
  treasurerHq = await loginAs(env.app, seeded, 'treasurer', 'desktop');
  cashBoxId = await addCashBox(env.db, author);
});

afterAll(async () => {
  await env.stop();
});

function postedVoucherOps(id: string, seq: number, as: TestSession = author, boxId: string = cashBoxId): CrudOp[] {
  return [
    {
      op: 'PUT',
      table: 'payment_vouchers',
      id,
      data: {
        company_id: as.companyId,
        device_id: as.deviceId,
        doc_number: formatDocNumber('PV', as.code, 2026, seq),
        seq,
        status: 'posted',
        doc_date: '2026-11-20',
        amount: '1250.50',
        cash_box_id: boxId,
        cash_account: '1101-SITE',
        expense_account: '5101-MATERIALS',
        project_id: null,
        memo: 'from a site without internet',
        rev: 1,
        created_at: '2026-11-20T09:00:00.000Z',
      },
    },
  ];
}

function fileFor(ops: CrudOp[], overrides: Partial<SyncFilePayload> = {}, keyHex = author.syncFileKeyHex): string {
  return encryptSyncFile({ v: 2, companyId: seeded.companyId, deviceId: author.deviceId, exportedAt: new Date().toISOString(), ops, ...overrides }, keyHex);
}

/** A file made by `as` itself, with its own key. */
function fileFrom(as: TestSession, ops: CrudOp[]): string {
  return encryptSyncFile({ v: 2, companyId: as.companyId, deviceId: as.deviceId, exportedAt: new Date().toISOString(), ops }, as.syncFileKeyHex);
}

const importAs = (session: TestSession, file: string) =>
  env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${session.token}` }, payload: { file } });

const uploadAs = (session: TestSession, ops: CrudOp[], deviceId = session.deviceId) =>
  env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${session.token}` }, payload: { deviceId, ops } });

const reasonsFor = async (rowId: string): Promise<string[]> =>
  (await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, rowId))).map((row) => row.reason);

describe('sync file import', () => {
  it('applies ops from a file, credits them to the author device, and stays idempotent online', async () => {
    const id = newId();
    const ops = postedVoucherOps(id, 1);
    expect((await importAs(accountant, fileFor(ops))).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await uploadAs(author, ops)).json()).toEqual({ applied: 1, quarantined: 0 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.deviceId).toBe(author.deviceId);
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(1);
  });

  it('rejects files encrypted with another key', async () => {
    expect((await importAs(accountant, fileFor(postedVoucherOps(newId(), 2), {}, '22'.repeat(32)))).statusCode).toBe(400);
  });

  it('refuses a file whose header names another device', async () => {
    const response = await importAs(accountant, fileFor([], { deviceId: treasurerHq.deviceId }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('lets owner, accountant and treasurer import a file, and nobody else (A13)', async () => {
    expect((await importAs(treasurerHq, fileFor([]))).json()).toEqual({ applied: 0, quarantined: 0 });
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const refused = await importAs(engineer, fileFor([]));
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toEqual({ error: 'forbidden' });
  });

  it('still refuses a file from a device revoked with wipe (A6), under a code that is not about the importer\'s own device (review I1)', async () => {
    const retired = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const file = fileFor([], { deviceId: retired.deviceId }, retired.syncFileKeyHex);
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, retired.deviceId));
    const response = await importAs(accountant, file);
    expect(response.statusCode).toBe(403);
    // No wipe field: the importer's app must never read it as a revoke + wipe of its own device.
    expect(response.json()).toEqual({ error: 'source_device_revoked' });
  });

  it('stores and holds every op of a file from a device revoked without wipe; a signed-out device\'s file is applied normally (A6, A7, Ahmed round 2)', async () => {
    const revoked = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const first = newId();
    const firstFile = fileFrom(revoked, postedVoucherOps(first, 1, revoked, await addCashBox(env.db, revoked)));
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, revoked.deviceId));
    const response = await importAs(accountant, firstFile);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await reasonsFor(first)).toEqual(['device_revoked']);

    const signedOut = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const second = newId();
    const secondFile = fileFrom(signedOut, postedVoucherOps(second, 1, signedOut, await addCashBox(env.db, signedOut)));
    await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: signedOut.refreshToken, deviceId: signedOut.deviceId } });
    expect((await importAs(accountant, secondFile)).json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await reasonsFor(second)).toEqual([]);
  });

  it('holds an ordinary edit sequence as distinct rows and a replay adds none (Task 11 review)', async () => {
    const revoked = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const id = newId();
    const [put] = postedVoucherOps(id, 1, revoked, await addCashBox(env.db, revoked));
    const ops: CrudOp[] = [
      { ...put!, data: { ...put!.data, status: 'draft', rev: 1 } } as CrudOp,
      { op: 'PATCH', table: 'payment_vouchers', id, data: { memo: 'edited', rev: 2 } },
      { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: formatDocNumber('PV', revoked.code, 2026, 1), seq: 1, rev: 3 } },
    ];
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, revoked.deviceId));
    const file = fileFrom(revoked, ops);
    expect((await importAs(accountant, file)).json()).toEqual({ applied: 0, quarantined: 3 });
    const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id));
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.payloadHash)).size).toBe(3);
    // Task 13: the held voucher is one stored row that took every newer op; a replay's revs are not newer, so it is a no-op.
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect([voucher?.status, voucher?.heldStatus, voucher?.memo, voucher?.rev]).toEqual(['quarantined', 'posted', 'edited', 3]);
    // The posting PATCH carries its own-series number and nothing else holds it, so the held row keeps it.
    expect([voucher?.docNumber, voucher?.seq]).toEqual([formatDocNumber('PV', revoked.code, 2026, 1), 1]);
    expect((await importAs(accountant, file)).json()).toEqual({ applied: 3, quarantined: 0 });
    expect(await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id))).toHaveLength(3);
  });

  it('stores and holds every op of a file from a disabled user (C3)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const leaver = await loginAs(env.app, company, 'engineer');
    const boss = await loginAs(env.app, company, 'accountant', 'desktop');
    const id = newId();
    const file = fileFrom(leaver, postedVoucherOps(id, 1, leaver, newId()));
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.engineer));
    const response = await importAs(boss, file);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await reasonsFor(id)).toEqual(['user_disabled']);
  });
});

describe('device identity on upload', () => {
  it('refuses a body deviceId that differs from the token device', async () => {
    const response = await uploadAs(author, [], treasurerHq.deviceId);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_mismatch' });
  });

  it('refuses uploads from a revoked device and says whether to wipe', async () => {
    const stolen = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, stolen.deviceId));
    const response = await uploadAs(stolen, []);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_revoked', wipe: false });
  });

  it('refuses uploads from a device the server no longer knows (review M17)', async () => {
    const ghost = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    await env.db.delete(refreshSessions).where(eq(refreshSessions.deviceId, ghost.deviceId));
    await env.db.delete(devices).where(eq(devices.id, ghost.deviceId));
    const response = await uploadAs(ghost, []);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_not_found' });
  });

  it('refuses uploads from a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    const leaver = await loginAs(env.app, company, 'engineer');
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.engineer));
    const response = await uploadAs(leaver, []);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'user_disabled' });
  });

  it('refuses an import by a disabled importer', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'accountant', 'desktop');
    const file = encryptSyncFile({ v: 2, companyId: company.companyId, deviceId: boss.deviceId, exportedAt: new Date().toISOString(), ops: [] }, boss.syncFileKeyHex);
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.accountant));
    const response = await importAs(boss, file);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'user_disabled' });
  });
});

describe('device identity on import', () => {
  it('lets the owner import a file', async () => {
    const owner = await loginAs(env.app, seeded, 'owner', 'desktop');
    expect((await importAs(owner, fileFor([]))).json()).toEqual({ applied: 0, quarantined: 0 });
  });

  it('holds every op of a file whose device this server no longer knows (a restored server), and applies none (M1c)', async () => {
    const ghost = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const voucherId = newId();
    const file = fileFrom(ghost, postedVoucherOps(voucherId, 1, ghost));
    await env.db.delete(refreshSessions).where(eq(refreshSessions.deviceId, ghost.deviceId));
    await env.db.delete(devices).where(eq(devices.id, ghost.deviceId));
    const response = await importAs(accountant, file);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, voucherId));
    expect(voucher).toMatchObject({ status: 'quarantined', quarantineReason: 'device_unknown', docNumber: null, deviceId: ghost.deviceId });
    const held = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, voucherId));
    expect(held.map((row) => row.reason)).toEqual(['device_unknown']);
    expect((held[0]?.payload as { doc_number?: string }).doc_number).toBe(formatDocNumber('PV', ghost.code, 2026, 1));
  });

  it('holds the ops of a signed-out device whose user is disabled', async () => {
    const company = await seedTestCompany(env.db, newId());
    const leaver = await loginAs(env.app, company, 'engineer');
    const boss = await loginAs(env.app, company, 'accountant', 'desktop');
    const id = newId();
    const file = fileFrom(leaver, postedVoucherOps(id, 1, leaver, newId()));
    await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: leaver.refreshToken, deviceId: leaver.deviceId } });
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.engineer));
    expect((await importAs(boss, file)).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await reasonsFor(id)).toEqual(['user_disabled']);
  });

  it('does not touch lastSeenAt of the file device', async () => {
    const sender = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const file = fileFrom(sender, []);
    const seen = new Date('2026-01-01T00:00:00.000Z');
    await env.db.update(devices).set({ lastSeenAt: seen }).where(eq(devices.id, sender.deviceId));
    expect((await importAs(accountant, file)).statusCode).toBe(200);
    const [row] = await env.db.select().from(devices).where(eq(devices.id, sender.deviceId));
    expect(row?.lastSeenAt?.toISOString()).toBe(seen.toISOString());
  });
});

describe('sync file import: malformed input', () => {
  it('returns 400 when ops is missing', async () => {
    const response = await importAs(accountant, fileFor([], { ops: undefined } as unknown as Partial<SyncFilePayload>));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 when deviceId is not a uuid', async () => {
    const response = await importAs(accountant, fileFor([], { deviceId: 'not-a-uuid' }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 for garbage input', async () => {
    expect((await importAs(accountant, 'garbage')).statusCode).toBe(400);
  });

  it('returns 403 for another company', async () => {
    const response = await importAs(accountant, fileFor([], { companyId: '00000000-0000-4000-8000-000000000002' }));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'company_mismatch' });
  });
});
