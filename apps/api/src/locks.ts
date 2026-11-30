import { sql } from 'drizzle-orm';
import type { Tx } from '@engaz/db';

/**
 * One owner or asset-owner change per company at a time (review M4): two owners cannot demote each other into zero
 * owners, and a role change cannot slip past an asset-owner check. Shared by the user and asset routes (final review M7).
 */
export async function lockCompanyOwners(tx: Tx, companyId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${companyId} || ':owners'))`);
}
