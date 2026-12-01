-- M1c (M1a final review T4): engaz_app stays a group role for SET LOCAL ROLE. It cannot log in, never bypasses RLS and
-- owns nothing. On a server the API logs in as engaz_api (packages/db/sql/server-roles.sql), a member that owns nothing.
ALTER ROLE engaz_app WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
