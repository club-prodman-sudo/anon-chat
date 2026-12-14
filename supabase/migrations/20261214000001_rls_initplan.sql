-- ---------------------------------------------------------------------------
-- Evaluate auth checks once per query, not once per row
-- ---------------------------------------------------------------------------
-- `is_active(auth.uid())` written bare in a policy is called for every row the
-- query touches. Wrapped in a scalar subquery, the planner runs it once as an
-- initplan and reuses the answer. The rules themselves do not change here.
-- https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
--
-- ALTER POLICY rather than drop-and-create, so the only policy that is ever
-- removed is the one folded into its sibling below.

-- rooms: two permissive SELECT policies were both evaluated for every row.
-- One policy with an OR grants exactly the same access.
alter policy "active users read open rooms" on rooms
  using (
    (not is_archived and (select is_active((select auth.uid()))))
    or (select is_moderator((select auth.uid())))
  );
drop policy "moderators read all rooms" on rooms;
alter policy "active users read open rooms" on rooms
  rename to "active users read open rooms, moderators read all";

alter policy "active users read messages in open rooms" on messages
  using (
    (select is_active((select auth.uid())))
    and exists (
      select 1 from rooms r
       where r.id = messages.room_id
         and not r.is_archived
    )
  );

alter policy "active users post as themselves" on messages
  with check (
    author_id = (select auth.uid())
    and (select is_active((select auth.uid())))
    and exists (
      select 1 from rooms r
       where r.id = messages.room_id
         and not r.is_archived
    )
  );

alter policy "moderators read the moderation log" on moderation_actions
  using ((select is_moderator((select auth.uid()))));

alter policy "active users read reactions in open rooms" on message_reactions
  using (
    (select is_active((select auth.uid())))
    and exists (
      select 1 from messages m
        join rooms r on r.id = m.room_id
       where m.id = message_reactions.message_id
         and not r.is_archived
    )
  );

alter policy "active users react as themselves" on message_reactions
  with check (
    user_id = (select auth.uid())
    and (select is_active((select auth.uid())))
    and exists (
      select 1 from messages m
        join rooms r on r.id = m.room_id
       where m.id = message_reactions.message_id
         and not r.is_archived
         and m.deleted_at is null      -- no reacting to a removed message
    )
  );

alter policy "users remove their own reactions" on message_reactions
  using (
    user_id = (select auth.uid())
    and (select is_active((select auth.uid())))
  );

-- ---------------------------------------------------------------------------
-- The reaction rate limit counts a user's recent rows on every insert
-- ---------------------------------------------------------------------------
-- The primary key leads with message_id, so it cannot serve that lookup.
create index message_reactions_user_recent_idx
  on message_reactions (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- 20261212000006 stripped the default grants from the tables that existed at
-- the time; message_reactions came later and kept TRUNCATE, which RLS does not
-- cover, along with REFERENCES and TRIGGER.
revoke all on message_reactions from anon, authenticated;
grant select, insert, delete on message_reactions to authenticated;
