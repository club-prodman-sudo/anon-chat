-- ---------------------------------------------------------------------------
-- room_id on reactions, so realtime can filter by room
-- ---------------------------------------------------------------------------
-- Denormalised deliberately. Postgres Changes filters server-side on a
-- single column of the changed row; message_reactions only knew its
-- message, so every subscriber in every room would have received every
-- reaction in the app and discarded almost all of them. At 800 students
-- across five rooms that is the difference between a reaction costing one
-- room's fan-out and costing the whole app's.
--
-- Filled by trigger from the parent message, never by the client. It is not
-- in any RLS policy — the policies still reach through to messages/rooms —
-- so a wrong value cannot widen access, only misroute a notification.
alter table message_reactions add column room_id uuid references rooms (id) on delete cascade;

create or replace function set_reaction_room_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select m.room_id into new.room_id
    from messages m
   where m.id = new.message_id;
  return new;
end;
$$;

create trigger set_reaction_room_id_trg
  before insert on message_reactions
  for each row execute function set_reaction_room_id();

revoke all on function set_reaction_room_id() from public, anon, authenticated;

update message_reactions mr
   set room_id = m.room_id
  from messages m
 where m.id = mr.message_id
   and mr.room_id is null;

alter table message_reactions alter column room_id set not null;

create index message_reactions_room_idx on message_reactions (room_id);

-- A DELETE notification carries only the replica identity. With the default
-- (primary key) that is message_id, user_id and emoji — no room_id — so a
-- realtime filter on room_id would silently drop every un-react event and
-- chips would never disappear for anyone but the clicker. FULL puts the
-- whole old row in the WAL, which this narrow table can afford.
alter table message_reactions replica identity full;
