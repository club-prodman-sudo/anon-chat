-- ---------------------------------------------------------------------------
-- Reactions
-- ---------------------------------------------------------------------------
create table message_reactions (
  message_id bigint      not null references messages (id) on delete cascade,
  user_id    uuid        not null references profiles (id) on delete cascade,
  emoji      text        not null,
  created_at timestamptz not null default now(),

  -- One student, one of each emoji, per message. Toggling off is a delete.
  primary key (message_id, user_id, emoji),

  -- A fixed allowlist, deliberately. `emoji text` writable by 800 students
  -- is a second, unmoderated message channel: without this you could write
  -- an insult into a "reaction" and it would render under someone's post
  -- with none of the moderation that applies to a message. The primary key
  -- stops double-reacting; only this stops arbitrary text.
  constraint emoji_allowlist check (
    emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏')
  )
);

create index message_reactions_message_idx on message_reactions (message_id);

alter table message_reactions enable row level security;

-- Read: mirrors the messages select policy exactly. If you cannot read the
-- message you cannot read who reacted to it.
create policy "active users read reactions in open rooms"
  on message_reactions for select
  to authenticated
  using (
    is_active(auth.uid())
    and exists (
      select 1 from messages m
        join rooms r on r.id = m.room_id
       where m.id = message_reactions.message_id
         and not r.is_archived
    )
  );

-- Write: the same ban enforcement point as messages. is_active() is checked
-- per insert, so a ban stops reactions on the banned student's next click
-- with no session invalidation.
create policy "active users react as themselves"
  on message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and is_active(auth.uid())
    and exists (
      select 1 from messages m
        join rooms r on r.id = m.room_id
       where m.id = message_reactions.message_id
         and not r.is_archived
         and m.deleted_at is null      -- no reacting to a removed message
    )
  );

create policy "users remove their own reactions"
  on message_reactions for delete
  to authenticated
  using (user_id = auth.uid() and is_active(auth.uid()));

grant select, insert, delete on message_reactions to authenticated;

-- ---------------------------------------------------------------------------
-- Rate limit — reactions are a write path like any other
-- ---------------------------------------------------------------------------
-- Without this, a reaction is an unthrottled INSERT that also emits a
-- realtime event to every subscriber in the room: cheaper to send than a
-- message and therefore a better flooding tool. Looser than the message
-- limit (reacting to a backlog is normal), tight enough to stop a script.
create or replace function enforce_reaction_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  burst int;
begin
  select count(*) into burst
    from message_reactions
   where user_id = new.user_id
     and created_at > now() - interval '10 seconds';

  if burst >= 15 then
    raise exception 'You are reacting too quickly. Wait a moment.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger enforce_reaction_rate_limit_trg
  before insert on message_reactions
  for each row execute function enforce_reaction_rate_limit();

revoke all on function enforce_reaction_rate_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Removing a message clears its reactions
-- ---------------------------------------------------------------------------
-- delete_message is a SOFT delete, so the cascade above never fires for it.
-- Leaving the chips attached to "removed by moderator" keeps a tally of how
-- students reacted to content that was taken down, which is the opposite of
-- removing it.
create or replace function delete_message(message_id bigint, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if not is_moderator(actor) then
    raise exception 'Only moderators may delete messages.';
  end if;

  update messages
     set deleted_at = now(),
         deleted_by = actor
   where id = message_id
     and deleted_at is null;

  delete from message_reactions mr where mr.message_id = delete_message.message_id;

  insert into moderation_actions
         (actor_id, action, target_message_id, reason)
       values (actor, 'delete_message', message_id, reason);
end;
$$;

alter publication supabase_realtime add table message_reactions;
