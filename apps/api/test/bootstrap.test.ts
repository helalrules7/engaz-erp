import { eq } from 'drizzle-orm';
import { companies, users } from '@engaz/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootstrapCompany } from '../scripts/bootstrap-company';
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
});
