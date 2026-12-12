-- Stop exposing the two trigger functions as RPC endpoints.
--
-- Flagged by Supabase's database linter (0028): both are SECURITY DEFINER and
-- had the default ACL, which in Postgres means EXECUTE to PUBLIC. PostgREST
-- therefore published them at /rest/v1/rpc/<name>, callable without signing
-- in.
--
-- Not exploitable in itself — invoking a trigger function outside a trigger
-- raises "trigger functions can only be called as triggers" (SQLSTATE 0A000)
-- before any body runs. But an unauthenticated, elevated endpoint that can
-- never be called correctly should not exist.
--
-- Safe for the existing triggers: Postgres checks EXECUTE on a trigger
-- function when the trigger is CREATED, not each time it fires. Both triggers
-- were created in migration 2 and keep working. Verified after applying by
-- confirming both are still enabled ('O' = enabled, origin).

revoke all on function enforce_allowed_email_domain() from public;
revoke all on function enforce_message_rate_limit()  from public;
