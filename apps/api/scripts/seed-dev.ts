import { createDb, periods } from '@alatif/db';
import { DEV_COMPANY_ID, newId } from '@alatif/domain';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const { db, pool } = createDb(databaseUrl);
await db
  .insert(periods)
  .values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 12, status: 'open' },
  ])
  .onConflictDoNothing();
await pool.end();
console.log('dev periods seeded');
