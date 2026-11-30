import { and, eq } from 'drizzle-orm';
import { auditLog, companies } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

const put = (session: TestSession, payload: Record<string, unknown>) =>
  env.app.inject({ method: 'PUT', url: '/api/admin/company', headers: { authorization: `Bearer ${session.token}` }, payload });

const LOGO = `data:image/png;base64,${'iVBORw0KGgo'.padEnd(400, 'A')}`;

describe('company identity (decisions D12, D13)', () => {
  it('lets the owner set the name, the English name and the logo, and audits it without the logo bytes', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const response = await put(boss, { name: ' شركة الاختبار ', nameEn: 'Test Co', logoDataUrl: LOGO });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ name: 'شركة الاختبار', nameEn: 'Test Co', logoDataUrl: LOGO });
    const [row] = await env.db.select().from(companies).where(eq(companies.id, company.companyId));
    expect(row).toMatchObject({ name: 'شركة الاختبار', nameEn: 'Test Co', logoDataUrl: LOGO });
    const [audit] = await env.db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.companyId, company.companyId), eq(auditLog.action, 'company.set_identity')));
    expect(audit?.after).toEqual({ name: 'شركة الاختبار', nameEn: 'Test Co', logo: 'set' });
  });

  it('clears the logo and the English name with null', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    expect((await put(boss, { name: 'شركة الاختبار', nameEn: 'Test Co', logoDataUrl: LOGO })).statusCode).toBe(200);
    expect((await put(boss, { name: 'شركة الاختبار', nameEn: null, logoDataUrl: null })).json()).toEqual({ name: 'شركة الاختبار', nameEn: null, logoDataUrl: null });
    const [row] = await env.db.select().from(companies).where(eq(companies.id, company.companyId));
    expect(row).toMatchObject({ nameEn: null, logoDataUrl: null });
  });

  it('refuses a non-owner, an SVG logo and a body without a name; the table refuses a bad logo too', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const accountant = await loginAs(env.app, company, 'accountant', 'desktop');
    const denied = await put(accountant, { name: 'شركة' });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({ error: 'forbidden' });
    expect((await put(boss, { name: 'شركة', logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' })).statusCode).toBe(400);
    expect((await put(boss, { nameEn: 'Only English' })).statusCode).toBe(400);
    await expect(
      env.db.update(companies).set({ logoDataUrl: 'data:text/html;base64,PGI+' }).where(eq(companies.id, company.companyId)),
    ).rejects.toThrow();
  });
});
