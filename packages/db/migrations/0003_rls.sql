-- The API runs every tenant query as this role (SET LOCAL ROLE engaz_app inside withTenant). It owns nothing and has no BYPASSRLS.
-- Production (M1c): the API's login user needs GRANT engaz_app TO <api_user> for SET LOCAL ROLE, and the PowerSync
-- replication user needs BYPASSRLS (or superuser), or its initial snapshot sees zero rows.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_app') THEN
    CREATE ROLE engaz_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO engaz_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO engaz_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM engaz_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO engaz_app;
--> statement-breakpoint
-- NULLIF: once a session has set app.company_id locally, the variable reads '' afterwards, and ''::uuid would raise 22P02.
CREATE FUNCTION engaz_current_company() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.company_id', true), '')::uuid $$;
--> statement-breakpoint
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON companies TO engaz_app
  USING (id = engaz_current_company()) WITH CHECK (id = engaz_current_company());
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'devices', 'periods', 'payment_vouchers', 'journal_entries', 'journal_lines', 'sync_quarantine',
    'users', 'user_credentials', 'refresh_sessions', 'projects', 'user_projects', 'cash_boxes', 'warehouses'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO engaz_app USING (company_id = engaz_current_company()) WITH CHECK (company_id = engaz_current_company())',
      t
    );
  END LOOP;
END
$$;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_read ON audit_log FOR SELECT TO engaz_app USING (company_id = engaz_current_company());
--> statement-breakpoint
CREATE POLICY audit_append ON audit_log FOR INSERT TO engaz_app WITH CHECK (company_id = engaz_current_company());
--> statement-breakpoint
CREATE FUNCTION engaz_audit_log_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION engaz_audit_log_append_only();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION engaz_audit_log_append_only();
--> statement-breakpoint
-- The only two cross-tenant reads: finding a user's company at login and a refresh session's company. Both return ids only.
CREATE FUNCTION engaz_login_lookup(p_identifier text) RETURNS TABLE (user_id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.company_id FROM users u
  WHERE lower(u.email) = lower(p_identifier) OR u.phone = p_identifier
  LIMIT 1
$$;
--> statement-breakpoint
CREATE FUNCTION engaz_refresh_lookup(p_token_hash text) RETURNS TABLE (session_id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.id, s.company_id FROM refresh_sessions s WHERE s.token_hash = p_token_hash LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION engaz_login_lookup(text), engaz_refresh_lookup(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION engaz_login_lookup(text), engaz_refresh_lookup(text), engaz_current_company() TO engaz_app;
--> statement-breakpoint
ALTER PUBLICATION powersync ADD TABLE companies, users, user_projects, projects, cash_boxes, warehouses, audit_log;
