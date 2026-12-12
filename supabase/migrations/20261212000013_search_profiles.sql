-- ---------------------------------------------------------------------------
-- search_profiles — the @mention autocomplete source
-- ---------------------------------------------------------------------------
-- An RPC rather than a client-side select, for three reasons:
--
--   1. There are up to 800 profiles. Pulling the roster into every client so
--      it can filter locally hands every student a complete member list of
--      the app, which is a roster of who is in an anonymous chat.
--   2. Banned accounts must not be suggested. A student should not be able
--      to discover who has been banned by typing letters into a composer.
--   3. It is capped at 10 rows here, in the database, where the client
--      cannot raise the limit.
--
-- It returns id and username only. No email, no role, no ban state.
create or replace function search_profiles(prefix text)
returns table (id uuid, username text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username
    from profiles p
   where is_active(auth.uid())     -- a banned student cannot enumerate
     and p.banned_at is null       -- and banned students are not listed
     and p.username ilike prefix || '%'
   order by p.username
   limit 10;
$$;

revoke all on function search_profiles(text) from public, anon;
grant execute on function search_profiles(text) to authenticated;
