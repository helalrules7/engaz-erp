import { and, eq, isNull, sql } from 'drizzle-orm';
import { auditLog, cashBoxes, devices, userProjects, users, warehouses } from '@engaz/db';
import { newId, type Role } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let owner: TestSession;
let accountant: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  owner = await loginAs(env.app, seeded, 'owner', 'desktop');
  accountant = await loginAs(env.app, seeded, 'accountant', 'desktop');
});

afterAll(async () => {
  await env.stop();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const call = (session: Pick<TestSession, 'token'>, method: Method, url: string, payload?: Record<string, unknown>) =>
  env.app.inject({ method, url, headers: { authorization: `Bearer ${session.token}` }, ...(payload === undefined ? {} : { payload }) });

/** The effective approval limit the server sends at login (A10). */
async function limitAtLogin(company: SeededCompany, role: Role): Promise<string | null> {
  const response = await env.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifier: company.emails[role], password: TEST_PASSWORD, device: { kind: 'mobile' } },
  });
  return (response.json() as { user: { approvalLimit: string | null } }).user.approvalLimit;
}

describe('admin guard', () => {
  it('refuses every admin route to a non-owner', async () => {
    const routes: [Method, string, Record<string, unknown> | undefined][] = [
      ['POST', '/api/admin/users', {}],
      ['PATCH', `/api/admin/users/${seeded.users.auditor}`, {}],
      ['POST', '/api/admin/projects', {}],
      ['POST', '/api/admin/cash-boxes', {}],
      ['POST', '/api/admin/warehouses', {}],
      ['PUT', `/api/admin/cash-boxes/${newId()}/owner`, {}],
      ['PUT', `/api/admin/warehouses/${newId()}/owner`, {}],
      ['GET', '/api/admin/devices', undefined],
      ['POST', `/api/admin/devices/${newId()}/revoke`, {}],
      ['GET', '/api/admin/approval-limits', undefined],
      ['PUT', '/api/admin/approval-limits', {}],
    ];
    for (const [method, url, payload] of routes) {
      const response = await call(accountant, method, url, payload);
      expect(response.statusCode, `${method} ${url}`).toBe(403);
      expect(response.json()).toEqual({ error: 'forbidden' });
    }
  });

  it('lets the web app send PUT and PATCH: the CORS preflight allows them (Task 20)', async () => {
    for (const [method, url] of [
      ['PUT', '/api/admin/approval-limits'],
      ['PUT', `/api/admin/cash-boxes/${newId()}/owner`],
      ['PATCH', `/api/admin/users/${seeded.users.auditor}`],
    ] as const) {
      const response = await env.app.inject({
        method: 'OPTIONS',
        url,
        headers: { origin: 'http://localhost:8081', 'access-control-request-method': method, 'access-control-request-headers': 'authorization,content-type' },
      });
      expect(response.statusCode, `${method} ${url}`).toBe(204);
      expect(String(response.headers['access-control-allow-methods']).split(',').map((name) => name.trim()), `${method} ${url}`).toContain(method);
    }
  });

  it('lets the web app read Retry-After: CORS exposes it, so a 429 or 503 can say when to try again (Task 20)', async () => {
    const response = await env.app.inject({
      method: 'GET',
      url: '/api/admin/approval-limits',
      headers: { origin: 'http://localhost:8081', authorization: `Bearer ${owner.token}` },
    });
    expect(response.statusCode).toBe(200);
    expect(String(response.headers['access-control-expose-headers']).toLowerCase().split(',').map((name) => name.trim())).toContain('retry-after');
  });
});

describe('users', () => {
  it('creates an engineer whose token carries the assigned projects', async () => {
    const email = `new-eng-${newId().slice(-6)}@engaz.test`;
    const created = await call(owner, 'POST', '/api/admin/users', { email, displayName: 'م. سامي', role: 'engineer', password: 'a-long-password', projectIds: [seeded.projects.p2] });
    expect(created.statusCode).toBe(201);
    const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: 'a-long-password', device: { kind: 'mobile' } } });
    expect((login.json() as { user: { projectIds: string[] } }).user.projectIds).toEqual([seeded.projects.p2]);
  });

  it('refuses a project scope for a non-engineer (A9) and an unknown project', async () => {
    const treasurer = await call(owner, 'POST', '/api/admin/users', { email: `t-${newId().slice(-6)}@engaz.test`, displayName: 't', role: 'treasurer', password: 'a-long-password', projectIds: [seeded.projects.p1] });
    expect(treasurer.json()).toEqual({ error: 'project_scope_engineer_only' });
    const unknown = await call(owner, 'POST', '/api/admin/users', { email: `e-${newId().slice(-6)}@engaz.test`, displayName: 'e', role: 'engineer', password: 'a-long-password', projectIds: [newId()] });
    expect(unknown.json()).toEqual({ error: 'unknown_project' });
  });

  it('answers 409 for an email that already exists, whatever its case', async () => {
    const response = await call(owner, 'POST', '/api/admin/users', { email: seeded.emails.auditor.toUpperCase(), displayName: 'x', role: 'auditor', password: 'a-long-password' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'identifier_taken' });
  });

  it('stores only a per-user override, and never one for the owner or the auditor (A10)', async () => {
    const create = async (payload: Record<string, unknown>) =>
      ((await call(owner, 'POST', '/api/admin/users', { displayName: 'x', password: 'a-long-password', ...payload })).json() as { id: string }).id;
    const tag = newId().slice(-6);
    const ownerId = await create({ email: `o-${tag}@engaz.test`, role: 'owner', approvalLimit: '5' });
    const auditorId = await create({ email: `au-${tag}@engaz.test`, role: 'auditor', approvalLimit: '50' });
    const plainId = await create({ phone: `+2010${String(Date.now()).slice(-8)}`, role: 'accountant' });
    const overrideId = await create({ email: `ac-${tag}@engaz.test`, role: 'accountant', approvalLimit: '2500' });
    const rows = await env.db.select({ id: users.id, approvalLimit: users.approvalLimit }).from(users).where(eq(users.companyId, seeded.companyId));
    const limitOf = (id: string) => rows.find((row) => row.id === id)?.approvalLimit;
    expect([limitOf(ownerId), limitOf(auditorId), limitOf(plainId), limitOf(overrideId)]).toEqual([null, null, null, '2500.00']);
  });

  it('clears the project scope and the override when an engineer becomes a treasurer', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const response = await call(boss, 'PATCH', `/api/admin/users/${company.users.engineer}`, { role: 'treasurer' });
    expect(response.json()).toEqual({ id: company.users.engineer, role: 'treasurer', approvalLimit: null, disabled: false });
    expect(await env.db.select().from(userProjects).where(eq(userProjects.userId, company.users.engineer))).toEqual([]);
    const [row] = await env.db.select().from(users).where(eq(users.id, company.users.engineer));
    expect(row?.syncScope).toBe('treasury');
  });

  it('disabling a user ends their sessions and blocks login; their next refresh says user_disabled and raises no theft alarm (review I2)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.storekeeper}`, { disabled: true })).statusCode).toBe(200);
    const refresh = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    expect(refresh.statusCode).toBe(403);
    expect(refresh.json()).toEqual({ error: 'user_disabled' });
    const reuse = await env.db.select().from(auditLog).where(and(eq(auditLog.companyId, company.companyId), eq(auditLog.action, 'auth.refresh_reuse')));
    expect(reuse).toEqual([]);
    await expect(loginAs(env.app, company, 'storekeeper')).rejects.toThrow('401');
  });

  it('keeps the last active owner, even when two owners demote each other at the same time (review M4)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.owner}`, { role: 'accountant' })).json()).toEqual({ error: 'last_owner' });
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.owner}`, { disabled: true })).json()).toEqual({ error: 'last_owner' });
    const email = `o2-${newId().slice(-6)}@engaz.test`;
    const second = ((await call(boss, 'POST', '/api/admin/users', { email, displayName: 'o2', role: 'owner', password: 'a-long-password' })).json() as { id: string }).id;
    const secondLogin = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: 'a-long-password', device: { kind: 'desktop' } } });
    const secondToken = (secondLogin.json() as { accessToken: string }).accessToken;
    const statuses = (
      await Promise.all([
        call(boss, 'PATCH', `/api/admin/users/${second}`, { role: 'accountant' }),
        call({ token: secondToken }, 'PATCH', `/api/admin/users/${company.users.owner}`, { role: 'accountant' }),
      ])
    ).map((response) => response.statusCode);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    const owners = await env.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.companyId, company.companyId), eq(users.role, 'owner'), isNull(users.disabledAt)));
    expect(owners).toHaveLength(1);
  });

  it('refuses a role change that would leave the user holding assets the new role cannot own (A12, review M5)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const engineer = await loginAs(env.app, company, 'engineer');
    const custody = ((await call(boss, 'POST', '/api/admin/cash-boxes', { name: 'عهدة', kind: 'custody', accountCode: '1301-M5' })).json() as { id: string }).id;
    expect((await call(boss, 'PUT', `/api/admin/cash-boxes/${custody}/owner`, { deviceId: engineer.deviceId })).statusCode).toBe(200);
    const response = await call(boss, 'PATCH', `/api/admin/users/${company.users.engineer}`, { role: 'treasurer' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'owns_assets' });
  });

  it('drops admin power at once for a revoked owner device and for a demoted owner (review M3)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const stolen = await loginAs(env.app, company, 'owner', 'mobile');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, stolen.deviceId));
    expect((await call(stolen, 'GET', '/api/admin/devices')).statusCode).toBe(403);
    expect((await call(boss, 'GET', '/api/admin/devices')).statusCode).toBe(200);
    await env.db.update(users).set({ role: 'accountant', syncScope: 'full' }).where(eq(users.id, company.users.owner));
    expect((await call(boss, 'GET', '/api/admin/devices')).statusCode).toBe(403);
  });
});

describe('assets and ownership (A12)', () => {
  it('creates a project and refuses a duplicate code', async () => {
    const code = `X-${newId().slice(-6)}`;
    expect((await call(owner, 'POST', '/api/admin/projects', { code, name: 'برج' })).statusCode).toBe(201);
    expect((await call(owner, 'POST', '/api/admin/projects', { code, name: 'برج 2' })).json()).toEqual({ error: 'code_taken' });
  });

  it('gives a bank only to an accountant or treasurer device', async () => {
    const bank = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'بنك مصر', kind: 'bank', accountCode: '1201-BM' })).json() as { id: string }).id;
    const engineer = await loginAs(env.app, seeded, 'engineer');
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${bank}/owner`, { deviceId: engineer.deviceId })).json()).toEqual({ error: 'owner_role_not_allowed' });
    const treasurer = await loginAs(env.app, seeded, 'treasurer', 'desktop');
    const ok = await call(owner, 'PUT', `/api/admin/cash-boxes/${bank}/owner`, { deviceId: treasurer.deviceId });
    expect(ok.json()).toEqual({ id: bank, ownerDeviceId: treasurer.deviceId, ownerUserId: treasurer.userId });
  });

  it('gives custody to an engineer device and a warehouse to a storekeeper device', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const custody = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'عهدة', kind: 'custody', accountCode: '1301-E', projectId: seeded.projects.p1 })).json() as { id: string }).id;
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${custody}/owner`, { deviceId: engineer.deviceId })).statusCode).toBe(200);
    const keeper = await loginAs(env.app, seeded, 'storekeeper');
    const store = ((await call(owner, 'POST', '/api/admin/warehouses', { name: 'مخزن الموقع' })).json() as { id: string }).id;
    expect((await call(owner, 'PUT', `/api/admin/warehouses/${store}/owner`, { deviceId: engineer.deviceId })).json()).toEqual({ error: 'owner_role_not_allowed' });
    expect((await call(owner, 'PUT', `/api/admin/warehouses/${store}/owner`, { deviceId: keeper.deviceId })).statusCode).toBe(200);
  });

  it('refuses a revoked device and a project of another company', async () => {
    const box = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'خزنة', kind: 'cash', accountCode: '1101-X' })).json() as { id: string }).id;
    const retired = await loginAs(env.app, seeded, 'treasurer');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, retired.deviceId));
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${box}/owner`, { deviceId: retired.deviceId })).json()).toEqual({ error: 'device_revoked' });
    const other = await seedTestCompany(env.db, newId());
    const foreign = await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'x', kind: 'cash', accountCode: '1101-Y', projectId: other.projects.p1 });
    expect(foreign.json()).toEqual({ error: 'unknown_project' });
    expect(await env.db.select().from(cashBoxes).where(eq(cashBoxes.projectId, other.projects.p1))).toEqual([]);
  });
});

describe('devices (A6)', () => {
  it('lists devices, flags one silent for 7 days, and revokes one with wipe', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    // Spec 5.12 / decision 17: 7 days without sync is flagged (the alert screen itself is M1b, review M16).
    await env.db.update(devices).set({ lastSeenAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(devices.id, engineer.deviceId));
    const list = (await call(owner, 'GET', '/api/admin/devices')).json() as { devices: { id: string; code: string; revokedAt: string | null; wipeRequested: boolean; stale: boolean }[] };
    expect(list.devices.find((device) => device.id === engineer.deviceId)).toMatchObject({ code: engineer.code, stale: true });
    expect(list.devices.find((device) => device.id === owner.deviceId)?.stale).toBe(false);
    expect((await call(owner, 'POST', `/api/admin/devices/${engineer.deviceId}/revoke`, { wipe: true })).json()).toEqual({ revoked: true, wipe: true });
    const refresh = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: engineer.refreshToken, deviceId: engineer.deviceId } });
    expect(refresh.json()).toEqual({ error: 'device_revoked', wipe: true });
    const after = (await call(owner, 'GET', '/api/admin/devices')).json() as typeof list;
    expect(after.devices.find((device) => device.id === engineer.deviceId)).toMatchObject({ wipeRequested: true, stale: false });
  });

  it('writes audit rows for admin actions', async () => {
    const rows = await env.db.select({ action: auditLog.action }).from(auditLog).where(and(eq(auditLog.companyId, seeded.companyId), eq(auditLog.deviceId, owner.deviceId)));
    const actions = new Set(rows.map((row) => row.action));
    for (const action of ['user.create', 'project.create', 'cash_box.create', 'cash_box.assign_owner', 'warehouse.assign_owner', 'device.revoke']) {
      expect(actions, action).toContain(action);
    }
  });
});

describe('approval limits (A10)', () => {
  const limits = { accountant: '100000', treasurer: '20000', storekeeper: '0', engineer: '5000' };

  it('reports the limits as not configured and gives every non-owner 0.00 until the owner saves them', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    expect((await call(boss, 'GET', '/api/admin/approval-limits')).json()).toEqual({ configured: false, limits: null });
    expect(await limitAtLogin(company, 'owner')).toBeNull();
    for (const role of ['accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor'] as const) {
      expect(await limitAtLogin(company, role), role).toBe('0.00');
    }
  });

  it('sets every role limit in one call; the role limit applies and a per-user override wins', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const saved = await call(boss, 'PUT', '/api/admin/approval-limits', limits);
    expect(saved.json()).toEqual({ configured: true, limits: { accountant: '100000.00', treasurer: '20000.00', storekeeper: '0.00', engineer: '5000.00' } });
    expect((await call(boss, 'GET', '/api/admin/approval-limits')).json()).toMatchObject({ configured: true });
    expect(await limitAtLogin(company, 'treasurer')).toBe('20000.00');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.treasurer}`, { approvalLimit: '750' })).json()).toMatchObject({ approvalLimit: '750.00' });
    expect(await limitAtLogin(company, 'treasurer')).toBe('750.00');
    expect(await limitAtLogin(company, 'engineer')).toBe('5000.00');
  });

  it('rejects a partial set, keeps the owner unlimited and the auditor at zero', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const partial = await call(boss, 'PUT', '/api/admin/approval-limits', { accountant: '100000', treasurer: '20000', storekeeper: '0' });
    expect(partial.statusCode).toBe(400);
    expect((partial.json() as { error: string }).error).toBe('invalid_request');
    expect((await call(boss, 'GET', '/api/admin/approval-limits')).json()).toEqual({ configured: false, limits: null });
    expect((await call(boss, 'PUT', '/api/admin/approval-limits', limits)).statusCode).toBe(200);
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.auditor}`, { approvalLimit: '100' })).json()).toMatchObject({ approvalLimit: null });
    expect(await limitAtLogin(company, 'auditor')).toBe('0.00');
    expect(await limitAtLogin(company, 'owner')).toBeNull();
  });
});

/** Holds the per-company owners lock while `during` runs, so a request fired meanwhile must wait for it. */
async function whileHoldingOwnersLock(companyId: string, start: () => Promise<unknown>[], during: (tx: Parameters<Parameters<typeof env.db.transaction>[0]>[0]) => Promise<void>) {
  let pending: Promise<unknown>[] = [];
  await env.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${companyId} || ':owners'))`);
    pending = start();
    await new Promise((resolve) => setTimeout(resolve, 400));
    await during(tx);
  });
  return Promise.all(pending);
}

async function secondOwner(company: SeededCompany, boss: TestSession): Promise<TestSession> {
  const email = `o2-${newId().slice(-6)}@engaz.test`;
  await call(boss, 'POST', '/api/admin/users', { email, displayName: 'o2', role: 'owner', password: 'a-long-password' });
  const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: 'a-long-password', device: { kind: 'desktop' } } });
  const body = login.json() as { accessToken: string; deviceId?: string; device?: { id: string }; user: { id: string } };
  return { token: body.accessToken, deviceId: body.deviceId ?? body.device?.id, userId: body.user.id } as unknown as TestSession;
}

describe('fix round 1', () => {
  it('assigning custody waits for a concurrent role change (A12 race)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const engineer = await loginAs(env.app, company, 'engineer');
    const custody = ((await call(boss, 'POST', '/api/admin/cash-boxes', { name: 'عهدة', kind: 'custody', accountCode: '1301-R' })).json() as { id: string }).id;
    const [response] = (await whileHoldingOwnersLock(
      company.companyId,
      () => [call(boss, 'PUT', `/api/admin/cash-boxes/${custody}/owner`, { deviceId: engineer.deviceId })],
      async (tx) => {
        await tx.update(users).set({ role: 'treasurer', syncScope: 'treasury' }).where(eq(users.id, company.users.engineer));
      },
    )) as { statusCode: number; json: () => unknown }[];
    expect(response?.json()).toEqual({ error: 'owner_role_not_allowed' });
    const [box] = await env.db.select().from(cashBoxes).where(eq(cashBoxes.id, custody));
    expect(box?.ownerUserId).toBeNull();
  });

  it('assigning a warehouse waits for a concurrent role change (A12 race)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    const store = ((await call(boss, 'POST', '/api/admin/warehouses', { name: 'مخزن' })).json() as { id: string }).id;
    const [response] = (await whileHoldingOwnersLock(
      company.companyId,
      () => [call(boss, 'PUT', `/api/admin/warehouses/${store}/owner`, { deviceId: keeper.deviceId })],
      async (tx) => {
        await tx.update(users).set({ role: 'accountant', syncScope: 'full' }).where(eq(users.id, company.users.storekeeper));
      },
    )) as { json: () => unknown }[];
    expect(response?.json()).toEqual({ error: 'owner_role_not_allowed' });
    const [row] = await env.db.select().from(warehouses).where(eq(warehouses.id, store));
    expect(row?.ownerUserId).toBeNull();
  });

  it('re-checks the caller under the lock: a demoted owner or a revoked device gets 403', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    for (const change of ['demote', 'revoke'] as const) {
      const second = await secondOwner(company, boss);
      const [response] = (await whileHoldingOwnersLock(
        company.companyId,
        () => [call(second, 'PATCH', `/api/admin/users/${company.users.auditor}`, { disabled: true })],
        async (tx) => {
          if (change === 'demote') await tx.update(users).set({ role: 'accountant', syncScope: 'full' }).where(eq(users.id, second.userId));
          else await tx.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, second.deviceId));
        },
      )) as { statusCode: number; json: () => unknown }[];
      expect(response?.statusCode, change).toBe(403);
      expect(response?.json()).toEqual({ error: 'forbidden' });
      const [auditor] = await env.db.select().from(users).where(eq(users.id, company.users.auditor));
      expect(auditor?.disabledAt).toBeNull();
    }
  });

  it('answers 400, not 500, for a NUL character in a text field', async () => {
    const nul = 'a\u0000b';
    const email = `n-${newId().slice(-6)}@engaz.test`;
    const attempts: [string, Record<string, unknown>][] = [
      ['/api/admin/users', { email, displayName: nul, role: 'auditor', password: 'a-long-password' }],
      ['/api/admin/projects', { code: nul, name: 'x' }],
      ['/api/admin/projects', { code: 'N-1', name: nul }],
      ['/api/admin/cash-boxes', { name: nul, kind: 'cash', accountCode: '1101-N' }],
      ['/api/admin/cash-boxes', { name: 'x', kind: 'cash', accountCode: nul }],
      ['/api/admin/warehouses', { name: nul }],
    ];
    for (const [url, payload] of attempts) {
      expect((await call(owner, 'POST', url, payload)).statusCode, `${url} ${JSON.stringify(payload)}`).toBe(400);
    }
  });

  it('rejects a malformed approval limit with 400', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.accountant}`, { approvalLimit: '1e5' })).statusCode).toBe(400);
  });

  it('audits the dropped project scope with the old and the new project ids', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const old = (await env.db.select({ projectId: userProjects.projectId }).from(userProjects).where(eq(userProjects.userId, company.users.engineer))).map((row) => row.projectId).sort();
    expect(old.length).toBeGreaterThan(0);
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.engineer}`, { role: 'treasurer' })).statusCode).toBe(200);
    const [row] = await env.db.select().from(auditLog).where(and(eq(auditLog.rowId, company.users.engineer), eq(auditLog.action, 'user.update')));
    expect((row?.before as { projectIds: string[] }).projectIds).toEqual(old);
    expect((row?.after as { projectIds: string[] }).projectIds).toEqual([]);
  });

  it('refuses to revoke the device the request comes from', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const response = await call(boss, 'POST', `/api/admin/devices/${boss.deviceId}/revoke`, { wipe: true });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'current_device' });
    const [row] = await env.db.select().from(devices).where(eq(devices.id, boss.deviceId));
    expect(row?.revokedAt).toBeNull();
    expect((await call(boss, 'GET', '/api/admin/devices')).statusCode).toBe(200);
  });

  it('refuses a project scope on PATCH for a non-engineer, and a bad password length on create', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const response = await call(boss, 'PATCH', `/api/admin/users/${company.users.treasurer}`, { projectIds: [company.projects.p1] });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'project_scope_engineer_only' });
    for (const password of ['a'.repeat(8), 'ا'.repeat(129)]) {
      const created = await call(boss, 'POST', '/api/admin/users', { email: `p-${newId().slice(-6)}@engaz.test`, displayName: 'p', role: 'auditor', password });
      expect(created.statusCode, `${password.length} chars`).toBe(400);
    }
  });

  it('revokes without a wipe when asked, and refresh says wipe false', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    expect((await call(boss, 'POST', `/api/admin/devices/${keeper.deviceId}/revoke`, { wipe: false })).json()).toEqual({ revoked: true, wipe: false });
    const list = (await call(boss, 'GET', '/api/admin/devices')).json() as { devices: { id: string; wipeRequested: boolean }[] };
    expect(list.devices.find((device) => device.id === keeper.deviceId)?.wipeRequested).toBe(false);
    const refresh = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    expect(refresh.json()).toEqual({ error: 'device_revoked', wipe: false });
  });

  it('never changes anything in another company', async () => {
    const other = await seedTestCompany(env.db, newId());
    const foreignDevice = await loginAs(env.app, other, 'treasurer', 'desktop');
    const ownBox = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'خزنة', kind: 'cash', accountCode: '1101-F' })).json() as { id: string }).id;
    const patch = await call(owner, 'PATCH', `/api/admin/users/${other.users.engineer}`, { disabled: true });
    expect(patch.statusCode).toBe(404);
    const revoke = await call(owner, 'POST', `/api/admin/devices/${foreignDevice.deviceId}/revoke`, { wipe: true });
    expect(revoke.statusCode).toBe(404);
    const put = await call(owner, 'PUT', `/api/admin/cash-boxes/${ownBox}/owner`, { deviceId: foreignDevice.deviceId });
    expect(put.statusCode).toBe(404);
    const [foreignUser] = await env.db.select().from(users).where(eq(users.id, other.users.engineer));
    const [device] = await env.db.select().from(devices).where(eq(devices.id, foreignDevice.deviceId));
    const [box] = await env.db.select().from(cashBoxes).where(eq(cashBoxes.id, ownBox));
    expect([foreignUser?.disabledAt, device?.revokedAt, box?.ownerDeviceId]).toEqual([null, null, null]);
  });

  it('refuses admin power to a disabled owner', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const second = await secondOwner(company, boss);
    expect((await call(second, 'GET', '/api/admin/devices')).statusCode).toBe(200);
    expect((await call(boss, 'PATCH', `/api/admin/users/${second.userId}`, { disabled: true })).statusCode).toBe(200);
    const response = await call(second, 'GET', '/api/admin/devices');
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
  });
});
