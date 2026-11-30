/** Fixed company used by every dev and staging environment until real tenants exist (M1). */
export const DEV_COMPANY_ID = '00000000-0000-4000-8000-000000000001';

/** Dev seed users (apps/api/scripts/seed-dev.ts): one per role plus a second engineer. Passwords come from DEV_SEED_PASSWORD. */
export const DEV_USER_EMAILS = {
  owner: 'owner@engaz.test',
  accountant: 'accountant@engaz.test',
  treasurer: 'treasurer@engaz.test',
  storekeeper: 'storekeeper@engaz.test',
  engineer1: 'engineer1@engaz.test',
  engineer2: 'engineer2@engaz.test',
  auditor: 'auditor@engaz.test',
} as const;
