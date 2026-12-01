import { eq } from 'drizzle-orm';
import { companies, users, withTenant } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootstrapCompany, safeFailureMessage } from '../scripts/bootstrap-company';
import { startTestEnv, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('the first company on a server (M1c)', () => {
  it('creates the company and its owner, who signs in with the password shown once', async () => {
    const result = await bootstrapCompany(env.db, { companyName: 'شركة الديمو', ownerEmail: 'Owner@Demo.test', ownerName: 'صاحب الشركة' });
    const [company] = await env.db.select().from(companies).where(eq(companies.id, result.companyId));
    expect(company?.name).toBe('شركة الديمو');
    const [owner] = await env.db.select().from(users).where(eq(users.id, result.ownerId));
    expect(owner).toMatchObject({ companyId: result.companyId, email: 'owner@demo.test', role: 'owner', syncScope: 'full', approvalLimit: null });
    const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: 'owner@demo.test', password: result.password, device: { kind: 'web' } } });
    expect(result.email).toBe('owner@demo.test');
    expect(login.statusCode).toBe(200);
    expect((login.json() as { user: { role: string } }).user.role).toBe('owner');
  });

  it('refuses an e-mail that already exists, in any case', async () => {
    await bootstrapCompany(env.db, { companyName: 'Company One', ownerEmail: 'same@demo.test', ownerName: 'One' });
    await expect(bootstrapCompany(env.db, { companyName: 'Company Two', ownerEmail: 'SAME@demo.test', ownerName: 'Two' })).rejects.toThrow('already exists');
  });

  it('refuses a name or an e-mail that does not pass the rules', async () => {
    await expect(bootstrapCompany(env.db, { companyName: 'x', ownerEmail: 'a@demo.test', ownerName: 'n' })).rejects.toThrow();
    await expect(bootstrapCompany(env.db, { companyName: 'Valid Co', ownerEmail: 'not-an-email', ownerName: 'n' })).rejects.toThrow();
  });

  it('on a database failure the printed message names the SQLSTATE and holds no query values', async () => {
    // A unique violation that gets past the pre-check (a concurrent bootstrap): the insert's own error message carries its parameters.
    const first = await bootstrapCompany(env.db, { companyName: 'Race One', ownerEmail: 'race@demo.test', ownerName: 'One' });
    const failure = await withTenant(env.db, first.companyId, (tx) =>
      tx.insert(users).values({ id: newId(), companyId: first.companyId, email: 'race@demo.test', displayName: 'secret-hash-marker', role: 'owner', syncScope: 'full', approvalLimit: null }),
    ).catch((error: unknown) => error);
    expect((failure as Error).message).toContain('secret-hash-marker');
    const printed = safeFailureMessage(failure);
    expect(printed).toBe('bootstrap failed: 23505');
    expect(printed).not.toContain('secret-hash-marker');
  });
});
