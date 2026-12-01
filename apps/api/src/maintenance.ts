import { sql } from 'drizzle-orm';
import { withAppRole, type Db } from '@engaz/db';
import { errorForLog } from './errors';

/** M1a plan review M13: an expired refresh-session row stays at least this long; after it, it goes once nothing needs it. */
export const REFRESH_SESSION_KEEP = '30 days';
export const MAINTENANCE_INTERVAL_MS = 3_600_000;
const FIRST_RUN_MS = 60_000;

/** Deletes, in every company, the refresh_sessions rows that expired more than REFRESH_SESSION_KEEP ago and decide nothing any more (0011). */
export async function pruneRefreshSessions(db: Db): Promise<number> {
  const result = await withAppRole(db, (tx) =>
    tx.execute<{ removed: number }>(sql`select engaz_prune_refresh_sessions(${REFRESH_SESSION_KEEP}::interval) as removed`),
  );
  return Number(result.rows[0]?.removed ?? 0);
}

interface MaintenanceLog {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

/**
 * The hourly cleanup inside the API (one API process per server). The timers never keep the process alive, and a
 * failure only logs. Decision C12 (M1a final review M10): the job never retires a silent device. Silence cannot tell a
 * sign-out that never reached the server from a session that expired while the device was away, and that device's
 * queue must still upload as the same device after a password login. A silent device only shows late after 7 days.
 */
export function startMaintenance(db: Db, log: MaintenanceLog, intervalMs: number = MAINTENANCE_INTERVAL_MS): () => void {
  const run = (): void => {
    pruneRefreshSessions(db).then(
      (removed) => log.info({ removed }, 'refresh_sessions_pruned'),
      (error: unknown) => log.error({ failure: errorForLog(error) }, 'refresh_sessions_prune_failed'),
    );
  };
  const first = setTimeout(run, FIRST_RUN_MS);
  const every = setInterval(run, intervalMs);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
