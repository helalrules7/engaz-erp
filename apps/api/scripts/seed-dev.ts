import { and, eq, inArray } from 'drizzle-orm';
import { companies, createDb, periods, projects, userCredentials, userProjects, users } from '@engaz/db';
import { DEV_COMPANY_ID, DEV_USER_EMAILS, newId, syncScopeFor, type Role } from '@engaz/domain';
import { hashPassword } from '../src/auth/passwords';

/** infra/dev publishes Postgres on the loopback interface only (127.0.0.1:${PG_PORT}) and .env.example points at localhost. */
const LOCAL_DB_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1']);

/** This seed gives every role one shared, known password: it only ever runs against the local dev database. */
function assertLocalDevDatabase(url: string): void {
  if ((process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production') throw new Error('seed:dev refuses to run with NODE_ENV=production');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('DATABASE_URL is not a valid URL');
  }
  // node-postgres lets a ?host= parameter override the URL host, so every host it names must be local.
  const hosts = [parsed.hostname.replace(/^\[(.*)\]$/, '$1'), ...parsed.searchParams.getAll('host')].map((host) => host.toLowerCase());
  if (!hosts.every((host) => LOCAL_DB_HOSTS.has(host))) {
    throw new Error(`seed:dev only runs against a local database (localhost, 127.0.0.1 or ::1), not ${hosts.map((host) => host || '(no host)').join(', ')}`);
  }
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
assertLocalDevDatabase(databaseUrl);
const password = process.env.DEV_SEED_PASSWORD ?? '';
if (password.length < 10) throw new Error('DEV_SEED_PASSWORD (10+ characters) is required in infra/dev/.env');
if (password === 'generate-me') throw new Error('DEV_SEED_PASSWORD is still the .env.example placeholder: set your own value in infra/dev/.env');

const PEOPLE: { key: keyof typeof DEV_USER_EMAILS; role: Role; displayName: string; project?: 'P1' | 'P2' }[] = [
  { key: 'owner', role: 'owner', displayName: 'صاحب الشركة' },
  { key: 'accountant', role: 'accountant', displayName: 'المحاسب' },
  { key: 'treasurer', role: 'treasurer', displayName: 'أمين الخزنة' },
  { key: 'storekeeper', role: 'storekeeper', displayName: 'أمين المخزن' },
  { key: 'engineer1', role: 'engineer', displayName: 'مهندس موقع 1', project: 'P1' },
  { key: 'engineer2', role: 'engineer', displayName: 'مهندس موقع 2', project: 'P2' },
  { key: 'auditor', role: 'auditor', displayName: 'المراجع' },
];

const { db, pool } = createDb(databaseUrl);
try {
  await db.insert(companies).values({ id: DEV_COMPANY_ID, name: 'شركة التطوير' }).onConflictDoNothing();
  // A10: no business defaults. The dev company starts unconfigured, so the owner's mandatory first-run screen shows.
  await db
    .update(companies)
    .set({ approvalLimitAccountant: null, approvalLimitTreasurer: null, approvalLimitStorekeeper: null, approvalLimitEngineer: null, approvalLimitsSetAt: null })
    .where(eq(companies.id, DEV_COMPANY_ID));
  await db
    .insert(periods)
    .values([
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 12, status: 'open' },
    ])
    .onConflictDoNothing();
  await db
    .insert(projects)
    .values([
      { id: newId(), companyId: DEV_COMPANY_ID, code: 'P1', name: 'مشروع النخيل' },
      { id: newId(), companyId: DEV_COMPANY_ID, code: 'P2', name: 'مشروع الواحة' },
    ])
    .onConflictDoNothing();
  const projectRows = await db
    .select({ id: projects.id, code: projects.code })
    .from(projects)
    .where(and(eq(projects.companyId, DEV_COMPANY_ID), inArray(projects.code, ['P1', 'P2'])));
  const projectId = (code: 'P1' | 'P2'): string => {
    const row = projectRows.find((candidate) => candidate.code === code);
    if (!row) throw new Error(`project ${code} missing`);
    return row.id;
  };
  const hash = await hashPassword(password);
  for (const person of PEOPLE) {
    const email = DEV_USER_EMAILS[person.key];
    await db
      .insert(users)
      .values({
        id: newId(),
        companyId: DEV_COMPANY_ID,
        email,
        displayName: person.displayName,
        role: person.role,
        syncScope: syncScopeFor(person.role),
        approvalLimit: null,
      })
      .onConflictDoNothing();
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) throw new Error(`user ${email} missing`);
    await db
      .insert(userCredentials)
      .values({ userId: user.id, companyId: DEV_COMPANY_ID, passwordHash: hash })
      .onConflictDoUpdate({ target: userCredentials.userId, set: { passwordHash: hash, failedAttempts: 0, lockedUntil: null } });
    if (person.project) {
      await db.insert(userProjects).values({ id: newId(), companyId: DEV_COMPANY_ID, userId: user.id, projectId: projectId(person.project) }).onConflictDoNothing();
    }
  }
  console.log(`dev company seeded: ${PEOPLE.length} users, projects P1/P2, periods 2026-10 (closed), 2026-11 and 2026-12 (open), approval limits unset`);
} finally {
  await pool.end();
}
