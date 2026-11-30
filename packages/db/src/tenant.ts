import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** The least-privileged role every tenant query runs as. Created by migration 0003. */
export const APP_ROLE = 'engaz_app';

/** Runs fn in one transaction as engaz_app with RLS scoped to companyId. companyId must be a verified UUID. */
export async function withTenant<T>(db: Db, companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role ${sql.identifier(APP_ROLE)}`);
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
    return fn(tx);
  });
}

/** engaz_app with no company: every table reads empty; only the SECURITY DEFINER lookups return rows. */
export async function withAppRole<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role ${sql.identifier(APP_ROLE)}`);
    return fn(tx);
  });
}
