import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { createDb, type Db, type Tx } from '@engaz/db';

export interface DeviceOnKey {
  companyId: string;
  code: string;
  kind: string;
  /**
   * 'revoked' only for a device revoked WITHOUT wipe: its sync files are still taken and held (A6). 'signed_out' only
   * for 30 days after an online sign-out: the export before it may not have reached the accountant yet (review N4).
   */
  state: 'active' | 'revoked' | 'signed_out';
}

/** How long a sign-out keeps the key it last got on the list (review N4). */
const SIGNED_OUT_DAYS = 30;

/**
 * Task 6 fix round 1: both checks must see every company's rows. The database owner and a superuser are not filtered by
 * row security, so row_security = off changes nothing for them. Any other role (an engaz_app member such as the API's
 * login) would see no company's rows and read "clean"; with row_security off Postgres refuses its query instead.
 */
function withoutRowSecurity<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL row_security = off`);
    return fn(tx);
  });
}

/**
 * D1 (review I2): the devices, in every company, that can still bring something sealed with the master key keyId
 * (masterKeyId), so SYNC_FILE_KEY_PREVIOUS_HEX must keep it. The device rows record the keys a device proved it stored
 * (the token it presents at a refresh, Task 6 fix round 1), never an answer that may be lost on its way:
 * - a device whose sync-file key comes from it (it seals its exports with it until a newer key is proven);
 * - a web or desktop device whose escrow copy is wrapped with it (only a password login wraps that copy again);
 * - a device whose keys nobody recorded (registered before M1c): counted for every key.
 * Active devices count, and so do devices revoked WITHOUT wipe (their files are still taken and held, A6). A device
 * revoked with wipe (its files are refused) never counts. A device that signed out online (A7) counts for 30 days when its
 * last sync-file key is this one (or unknown): its sign-out first exported the pending work, sealed with that key, and the
 * file may not be imported yet. An offline sign-out never reaches the server, so that device stays active and counted.
 * Runs as the database owner, and refuses to run where row security would hide rows.
 */
export async function devicesNeedingKey(db: Db, keyId: string): Promise<DeviceOnKey[]> {
  const result = await withoutRowSecurity(db, (tx) =>
    tx.execute<{ company_id: string; code: string; kind: string; state: DeviceOnKey['state'] }>(sql`
      SELECT company_id, code, kind,
        CASE WHEN revoked_at IS NULL THEN 'active' WHEN revoked_reason = 'signed_out' THEN 'signed_out' ELSE 'revoked' END AS state
      FROM devices
      WHERE (
          (revoked_at IS NULL OR (revoked_reason = 'admin' AND wipe_requested_at IS NULL))
          AND (file_key_id IS NULL OR file_key_id = ${keyId}
            OR (kind IN ('web', 'desktop') AND (escrow_key_id IS NULL OR escrow_key_id = ${keyId})))
        ) OR (
          revoked_reason = 'signed_out' AND revoked_at > now() - make_interval(days => ${SIGNED_OUT_DAYS})
          AND (file_key_id IS NULL OR file_key_id = ${keyId})
        )
      ORDER BY company_id, code`),
  );
  return result.rows.map((row) => ({ companyId: row.company_id, code: row.code, kind: row.kind, state: row.state }));
}

/**
 * D-R1 (review N1): an active web or desktop device never meets a password login while its session works (every refresh
 * extends it, A3), so its escrow copy stays on the old key and devicesNeedingKey lists it for good. This ends the refresh
 * sessions of the active web and desktop devices whose escrow copy is on keyId (or unknown) with the reason a user disable
 * uses, 'admin_disable'. The next refresh then answers a quiet invalid_refresh (sessions.ts, review R1: no wipe, no theft
 * alarm), the app shows its paused banner once, and one password login resumes the same device with its local work and
 * wraps the escrow copy again with the current key; the device row moves at the refresh that presents that login's token.
 * Until then a re-run skips the device (Task 6 fix round 1): its newest session is a live one a password login started on
 * another master than keyId (the current one, once keyId was rotated out), so it never sees the banner twice. It never
 * revokes or wipes the device, and never touches a phone (it moves by refresh). A refresh that was in flight may mint a
 * session after it: run it again, it only finds the devices still on the key. Returns the devices it ended. Runs as the
 * database owner, and refuses to run where row security would hide rows.
 */
export async function endSessionsOnKey(db: Db, keyId: string): Promise<DeviceOnKey[]> {
  const result = await withoutRowSecurity(db, (tx) =>
    tx.execute<{ company_id: string; code: string; kind: string }>(sql`
      WITH due AS (
        SELECT d.id, d.company_id, d.code, d.kind FROM devices d
        WHERE d.revoked_at IS NULL AND d.kind IN ('web', 'desktop') AND (d.escrow_key_id IS NULL OR d.escrow_key_id = ${keyId})
          AND NOT EXISTS (
            SELECT 1 FROM refresh_sessions s
            WHERE s.device_id = d.id AND s.escrow_key_id <> ${keyId} AND s.revoked_at IS NULL AND s.expires_at > now()
              AND s.created_at = (SELECT max(n.created_at) FROM refresh_sessions n WHERE n.device_id = d.id)
          )
      ), ended AS (
        UPDATE refresh_sessions SET revoked_at = now(), revoked_reason = 'admin_disable'
        WHERE revoked_at IS NULL AND device_id IN (SELECT id FROM due)
        RETURNING device_id
      )
      SELECT company_id, code, kind FROM due ORDER BY company_id, code`),
  );
  return result.rows.map((row) => ({ companyId: row.company_id, code: row.code, kind: row.kind, state: 'active' as const }));
}

// CLI, as the database owner (RUNBOOK.md; master-key.sh wraps both):
//   docker compose ... --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on <key-id>
//   docker compose ... --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions <key-id>
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, keyId] = process.argv.slice(2);
  if ((command !== 'devices-on' && command !== 'end-sessions') || keyId === undefined || !/^[0-9a-f]{16}$/.test(keyId)) {
    console.error('usage: node dist/master-keys.mjs devices-on|end-sessions <key-id>   (16 hex, from infra/server/master-key.sh ids)');
    process.exit(2);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    if (command === 'end-sessions') {
      const ended = await endSessionsOnKey(db, keyId);
      for (const row of ended) console.log([row.companyId, row.code, row.kind].join('\t'));
      console.log(`ended the sessions of ${ended.length} web or desktop device(s) on master key ${keyId}: each shows the paused banner once and resumes with one password login`);
    } else {
      const rows = await devicesNeedingKey(db, keyId);
      for (const row of rows) console.log([row.companyId, row.code, row.kind, row.state].join('\t'));
      // master-key.sh drop requires exactly this line (review N3): a CLI that never ran must not read as "clean".
      console.log(rows.length === 0 ? `no device needs master key ${keyId}` : `${rows.length} device(s) still need master key ${keyId}`);
      process.exitCode = rows.length === 0 ? 0 : 1;
    }
  } finally {
    await pool.end();
  }
}
