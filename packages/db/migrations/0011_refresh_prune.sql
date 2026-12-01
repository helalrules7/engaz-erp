-- M1a plan review M13: refresh_sessions gets a row per rotation, about 35,000 a year per device. This deletes, in every
-- company, the rows that expired more than p_keep ago and can no longer decide anything (M1c-1 plan review C1):
-- - only a row its device has moved past: a newer row of the same device was used (rotated). So the newest row of
--   every device stays, and so does a token whose rotation answer never reached the device (it still holds that one);
-- - and two exemptions for a token someone may still hold (a phone restored from a backup): never a row of a device the
--   owner revoked, because device-status and refresh answer device_revoked and the wipe flag for any token the device
--   ever held, before the expiry check, so a stolen phone that comes back after months still wipes (M1a final review
--   I3); and never a row of a disabled user, because refresh answers user_disabled before the expiry check (R-M4). A
--   device that signed out (revoked_reason 'signed_out') is not exempt: it holds no token that decides anything
--   (second review N5).
-- SECURITY DEFINER, because the API's role sees one company at a time. Returns how many rows went.
CREATE FUNCTION engaz_prune_refresh_sessions(p_keep interval) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  removed integer;
BEGIN
  IF p_keep < interval '1 day' THEN
    RAISE EXCEPTION 'keep at least one day of expired refresh sessions' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM refresh_sessions r
   WHERE r.expires_at < now() - p_keep
     AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.id = r.device_id AND d.revoked_at IS NOT NULL AND d.revoked_reason = 'admin')
     AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id AND u.disabled_at IS NOT NULL)
     AND EXISTS (
       SELECT 1 FROM refresh_sessions n
        WHERE n.device_id = r.device_id AND n.created_at > r.created_at AND n.rotated_at IS NOT NULL
     );
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION engaz_prune_refresh_sessions(interval) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION engaz_prune_refresh_sessions(interval) TO engaz_app;
