import { eq } from 'drizzle-orm';
import { refreshSessions, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pruneRefreshSessions } from '../src/maintenance';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
const DAY = 86_400_000;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

const sessionRow = (session: TestSession, tokenHash: string, createdAt: Date, expiresAt: Date) => ({
  id: newId(),
  companyId: session.companyId,
  userId: session.userId,
  deviceId: session.deviceId,
  tokenHash,
  createdAt,
  expiresAt,
});

const held = (session: TestSession) => ({ refreshToken: session.refreshToken, deviceId: session.deviceId });

/** One refresh with the token the device holds: the answer's new token (the old row is rotated, a new one is the newest). */
async function rotate(tokens: { refreshToken: string; deviceId: string }): Promise<string> {
  const response = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: tokens });
  expect(response.statusCode).toBe(200);
  return (response.json() as { refreshToken: string }).refreshToken;
}

const expireAll = (session: TestSession) =>
  env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 45 * DAY) }).where(eq(refreshSessions.deviceId, session.deviceId));

describe('refresh session cleanup (M1a plan review M13)', () => {
  it("deletes an active device's rows that expired more than 30 days ago once it used a newer token, in every company, and nothing else", async () => {
    const a = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const b = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'treasurer');
    const now = Date.now();
    await env.db.insert(refreshSessions).values([
      sessionRow(a, `old-a-${newId()}`, new Date(now - 61 * DAY), new Date(now - 31 * DAY)),
      sessionRow(b, `old-b-${newId()}`, new Date(now - 76 * DAY), new Date(now - 45 * DAY)),
      sessionRow(a, `recent-${newId()}`, new Date(now - 32 * DAY), new Date(now - 2 * DAY)),
    ]);
    // Each device uses its login token once: it has moved past every older row.
    for (const session of [a, b]) expect((await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(session) })).statusCode).toBe(200);
    const before = await env.db.select().from(refreshSessions);
    expect(await pruneRefreshSessions(env.db)).toBe(2);
    const after = await env.db.select().from(refreshSessions);
    expect(after).toHaveLength(before.length - 2);
    expect(after.some((session) => session.tokenHash.startsWith('old-'))).toBe(false);
    expect(after.some((session) => session.tokenHash.startsWith('recent-'))).toBe(true);
  });

  it('keeps the live session: the device still refreshes after a cleanup', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    await pruneRefreshSessions(env.db);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(keeper) });
    expect(refreshed.statusCode).toBe(200);
  });

  it('keeps every row of a device the owner revoked: its oldest token still learns about the wipe after 60 days (M1a final review I3, review N5)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const owner = await loginAs(env.app, company, 'owner', 'web');
    const phone = await loginAs(env.app, company, 'storekeeper');
    // The phone refreshed twice, so it has moved past its login token; a copy restored from a backup still holds that one.
    const oldest = held(phone);
    await rotate({ refreshToken: await rotate(oldest), deviceId: phone.deviceId });
    // Every session expired 45 days ago, and then the owner pressed "revoke + wipe".
    await expireAll(phone);
    const revoked = await env.app.inject({ method: 'POST', url: `/api/admin/devices/${phone.deviceId}/revoke`, headers: { authorization: `Bearer ${owner.token}` }, payload: { wipe: true } });
    expect(revoked.statusCode).toBe(200);
    await pruneRefreshSessions(env.db);
    // Without the exemption the moved-past rule would have deleted the oldest row, and this would answer 401.
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(3);
    const status = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: oldest });
    expect([status.statusCode, status.json()]).toEqual([200, { revoked: true, wipe: true }]);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: oldest });
    expect([refreshed.statusCode, refreshed.json()]).toEqual([403, { error: 'device_revoked', wipe: true }]);
  });

  it("keeps every row of a disabled user's device: after months away its oldest token still gets user_disabled, not a plain expired session (R-M4, review N5)", async () => {
    const phone = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const oldest = held(phone);
    await rotate({ refreshToken: await rotate(oldest), deviceId: phone.deviceId });
    await expireAll(phone);
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, phone.userId));
    await pruneRefreshSessions(env.db);
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(3);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: oldest });
    expect([refreshed.statusCode, refreshed.json()]).toEqual([403, { error: 'user_disabled' }]);
  });

  it('lets go of the old rows of a device that signed out: nothing it holds decides anything, so its history does not pile up (review N5)', async () => {
    const phone = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    let token = phone.refreshToken;
    for (let times = 0; times < 3; times += 1) token = await rotate({ refreshToken: token, deviceId: phone.deviceId });
    const loggedOut = await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: token, deviceId: phone.deviceId } });
    expect(loggedOut.statusCode).toBe(204);
    await expireAll(phone);
    await pruneRefreshSessions(env.db);
    // Four rows (login + three refreshes): the two oldest have a newer used row after them and go; the newest two stay.
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(2);
  });

  it('keeps the token whose rotation answer never arrived: an active device keeps everything from its newest used token on', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    // The server rotates the login token, but its answer is lost: the phone still holds the login token.
    expect((await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(keeper) })).statusCode).toBe(200);
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 45 * DAY) }).where(eq(refreshSessions.deviceId, keeper.deviceId));
    await pruneRefreshSessions(env.db);
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, keeper.deviceId))).toHaveLength(2);
    const status = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: held(keeper) });
    expect([status.statusCode, status.json()]).toEqual([200, { revoked: false }]);
  });
});
