import { createDb, migrateDb } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const { db, pool } = createDb(databaseUrl);
await migrateDb(db);
await pool.end();
console.log('migrations applied');
