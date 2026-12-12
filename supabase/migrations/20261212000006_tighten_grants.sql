-- Tighten privileges that Supabase's default grants left in place.
--
-- Found by inspecting information_schema.role_table_grants after the first
-- real migration run. Supabase ships
--   alter default privileges in schema public grant all on tables to
--     postgres, anon, authenticated, service_role
-- so every new table arrives with ALL privileges already granted. Migration 4
-- added `grant select ...`, which was a no-op against that, and revoked only
-- anon's. `authenticated` kept TRUNCATE, TRIGGER and REFERENCES.
--
-- TRUNCATE is the one that matters: it is NOT row-filtered, so RLS does not
-- constrain it at all. One TRUNCATE would remove every message regardless of
-- policy. It is not reachable through the PostgREST API, which exposes no
-- TRUNCATE verb, so this is least-privilege hardening rather than a live
-- hole — but a privilege that can never be used correctly should not be held.

revoke all on profiles           from authenticated;
revoke all on rooms              from authenticated;
revoke all on messages           from authenticated;
revoke all on moderation_actions from authenticated;

-- Re-grant exactly what the app needs, and nothing more. No UPDATE and no
-- DELETE anywhere: those go through the security definer RPCs, which check
-- the caller and write the audit log in the same transaction.
grant select         on profiles           to authenticated;
grant select         on rooms              to authenticated;
grant select, insert on messages           to authenticated;
grant select         on moderation_actions to authenticated;

-- The helper predicates had a null ACL, which in Postgres means the default:
-- EXECUTE to PUBLIC. That let anon probe `is_moderator(<uuid>)` to discover
-- who moderates. RLS policies evaluate these as the querying role, so
-- `authenticated` must keep EXECUTE or every policy using them fails.
revoke all on function is_active(uuid)    from public;
revoke all on function is_moderator(uuid) from public;
revoke all on function is_admin(uuid)     from public;

grant execute on function is_active(uuid)    to authenticated, service_role;
grant execute on function is_moderator(uuid) to authenticated, service_role;
grant execute on function is_admin(uuid)     to authenticated, service_role;

-- enforce_allowed_email_domain() and enforce_message_rate_limit() are dealt
-- with in migration 7. Leaving them at the default ACL here was a mistake:
-- Supabase's linter correctly flags them as anon-callable SECURITY DEFINER
-- RPC endpoints.
