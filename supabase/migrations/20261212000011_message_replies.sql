-- ---------------------------------------------------------------------------
-- Replies — quote one message from another
-- ---------------------------------------------------------------------------
alter table messages
  add column reply_to_id bigint references messages (id) on delete set null;

-- `on delete set null`, not cascade. A moderator removing a quoted message
-- must not silently take every reply to it with them: the replies are other
-- students' words, and in a moderation log that is evidence. The reply
-- survives and renders without its quote.
--
-- Note this is the HARD-delete path only. Moderation uses delete_message(),
-- which soft-deletes, so in practice the quote stays and renders as removed.

create index messages_reply_to_idx on messages (reply_to_id)
  where reply_to_id is not null;

-- ---------------------------------------------------------------------------
-- A reply must point at a message in the same room.
-- ---------------------------------------------------------------------------
-- Not a leak — every open room is readable by every active student — but
-- without it a client could quote #vent inside #placements and the quoted
-- text would render to an audience that never opened that room. A foreign
-- key cannot express "same room", so it goes in a trigger.
create or replace function enforce_reply_same_room()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reply_to_id is null then
    return new;
  end if;

  if not exists (
    select 1 from messages m
     where m.id = new.reply_to_id
       and m.room_id = new.room_id
  ) then
    raise exception 'You can only reply to a message in the same room.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger enforce_reply_same_room_trg
  before insert on messages
  for each row execute function enforce_reply_same_room();

revoke all on function enforce_reply_same_room() from public, anon, authenticated;
