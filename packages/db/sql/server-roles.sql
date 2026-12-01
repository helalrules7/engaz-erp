-- ENGAZ server roles (M1c, M1a final review T4). Run as the database owner with psql after the migrations:
--   docker compose ... exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql
-- Both passwords come from the container's environment, never from the command line. Safe to run again: it only states
-- the attributes, grants and passwords once more.
\set ON_ERROR_STOP on
-- Review m3: the statements below carry the two passwords. This superuser session never writes a statement to the
-- server log, not even one that fails (log_min_error_statement defaults to error).
SET log_min_error_statement = panic;
SET log_statement = 'none';
SET log_min_duration_statement = -1;
SET log_min_duration_sample = -1;
SET log_transaction_sample_rate = 0;
\getenv api_password ENGAZ_API_DB_PASSWORD
\getenv powersync_password ENGAZ_POWERSYNC_DB_PASSWORD
-- Check each variable on its own, before any statement that uses one: a statement that fails is quoted by psql with
-- the other password already substituted, so the guard must never be a syntax error.
\if :{?api_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'server-roles.sql: ENGAZ_API_DB_PASSWORD is not set'; END $$;
\endif
\if :{?powersync_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'server-roles.sql: ENGAZ_POWERSYNC_DB_PASSWORD is not set'; END $$;
\endif
SELECT (length(:'api_password') >= 24 AND length(:'powersync_password') >= 24) AS passwords_ok \gset
\if :passwords_ok
\else
  DO $$ BEGIN RAISE EXCEPTION 'server-roles.sql: ENGAZ_API_DB_PASSWORD and ENGAZ_POWERSYNC_DB_PASSWORD need 24 or more characters'; END $$;
\endif

-- The API logs in as engaz_api and runs every tenant query as engaz_app (SET LOCAL ROLE). It owns nothing, so it is
-- always under RLS and cannot change a table.
SELECT 'CREATE ROLE engaz_api LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_api') \gexec
ALTER ROLE engaz_api WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'api_password';
GRANT engaz_app TO engaz_api;

-- PowerSync's replication user, as its Postgres guide asks: REPLICATION for the slot, BYPASSRLS or its first snapshot
-- of the RLS tables sees zero rows, and read-only access to the published tables.
-- REPLICATION also allows BASE_BACKUP over the same connection, so this password can copy every table: treat it like
-- the database owner's password. The server image closes only decoding through test_decoding (Task 15).
-- Password hashes stay safe from offline cracking because the API mixes in a secret only it holds (Task 19).
SELECT 'CREATE ROLE engaz_powersync LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_powersync') \gexec
ALTER ROLE engaz_powersync WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE REPLICATION BYPASSRLS PASSWORD :'powersync_password';
GRANT USAGE ON SCHEMA public TO engaz_powersync;
-- Review I4: SELECT on exactly the tables of the powersync publication, read from it so the two never drift. BYPASSRLS
-- skips RLS, so a table that is never published (user_credentials: password hashes; refresh_sessions: token hashes)
-- must have no grant at all. Every grant goes first (an older version of this script, a table that left the
-- publication), in the same transaction as the new ones, so PowerSync never meets a gap. No default privileges: this
-- script runs again after every migrate, so a newly published table gets its grant then.
BEGIN;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM engaz_powersync;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM engaz_powersync;
SELECT format('GRANT SELECT ON %I.%I TO engaz_powersync', schemaname, tablename) FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY 1 \gexec
COMMIT;
