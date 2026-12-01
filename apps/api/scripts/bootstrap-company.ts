import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { companies, createDb, userCredentials, users, withAppRole, withTenant, type Db } from '@engaz/db';
import { newId, syncScopeFor } from '@engaz/domain';
import { writeAudit } from '../src/audit';
import { hashPassword } from '../src/auth/passwords';

export const bootstrapInput = z.object({
  companyName: z.string().trim().min(2).max(80),
  ownerEmail: z.email().max(254),
  ownerName: z.string().trim().min(1).max(120),
});

export interface BootstrapResult {
  companyId: string;
  ownerId: string;
  /** The lower-cased e-mail the owner was stored with. */
  email: string;
  /** Shown once and never stored in clear: the owner signs in with it; the other users come from the admin API. */
  password: string;
}

/** 15 random bytes: 20 characters, inside the password policy (A1: 10 to 128). */
export function newPassword(): string {
  return randomBytes(15).toString('base64url');
}

/**
 * M1c: the first company and its owner on a server, where the dev seed never runs. Everything after it (users,
 * projects, cash boxes) goes through the admin API (tools/admin). Runs as the API's own database role, under RLS.
 */
export async function bootstrapCompany(db: Db, raw: unknown): Promise<BootstrapResult> {
  const input = bootstrapInput.parse(raw);
  const email = input.ownerEmail.toLowerCase();
  const taken = await withAppRole(db, async (tx) => (await tx.execute(sql`select 1 from engaz_login_lookup(${email})`)).rows.length > 0);
  if (taken) throw new Error(`A user with ${email} already exists`);
  const companyId = newId();
  const ownerId = newId();
  const password = newPassword();
  const passwordHash = await hashPassword(password);
  await withTenant(db, companyId, async (tx) => {
    await tx.insert(companies).values({ id: companyId, name: input.companyName });
    await tx.insert(users).values({ id: ownerId, companyId, email, displayName: input.ownerName, role: 'owner', syncScope: syncScopeFor('owner'), approvalLimit: null });
    await tx.insert(userCredentials).values({ userId: ownerId, companyId, passwordHash });
    await writeAudit(tx, { companyId, userId: ownerId, deviceId: null, action: 'company.bootstrap', tableName: 'companies', rowId: companyId });
  });
  return { companyId, ownerId, email, password };
}

/** A message that names the failure and never echoes query parameters (Drizzle's own message carries the password hash). */
export function safeFailureMessage(error: unknown): string {
  const cause = (error as { cause?: unknown } | null)?.cause;
  const state = [error, cause].map((e) => (e as { code?: unknown } | null)?.code).find((code) => typeof code === 'string');
  if (typeof state === 'string') return `bootstrap failed: ${state}`;
  // Our own refusals (validation, duplicate e-mail) hold no query values.
  if (error instanceof Error && /already exists$/.test(error.message)) return `bootstrap failed: ${error.message}`;
  return `bootstrap failed: ${error instanceof Error ? error.name : 'unknown error'}`;
}

// CLI (inside the API container): ENGAZ_COMPANY_NAME, ENGAZ_OWNER_EMAIL and ENGAZ_OWNER_NAME in the environment.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await bootstrapCompany(db, {
      companyName: process.env.ENGAZ_COMPANY_NAME,
      ownerEmail: process.env.ENGAZ_OWNER_EMAIL,
      ownerName: process.env.ENGAZ_OWNER_NAME,
    });
    console.error('The password shows once: hand it to the owner and keep no copy.');
    console.log(JSON.stringify({ companyId: result.companyId, ownerId: result.ownerId, email: result.email, password: result.password }));
  } catch (error) {
    console.error(safeFailureMessage(error));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
