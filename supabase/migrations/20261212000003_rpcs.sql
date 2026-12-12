-- Privileged operations.
--
-- These are security definer functions rather than table policies for two
-- reasons. An UPDATE policy cannot restrict which columns change, so a direct
-- client UPDATE on profiles would let a student set role='admin' or clear
-- their own ban. And routing through a function lets the permission check and
-- the audit-log write commit in one transaction, so there is no way to ban
-- someone without leaving a log entry.

-- ---------------------------------------------------------------------------
-- claim_username — called once, at onboarding
-- ---------------------------------------------------------------------------
-- Re-checks the email domain even though the signup trigger already did.
-- That is deliberate: if the trigger were ever dropped, a non-college account
-- still could not obtain a profile, and with no profile is_active() is false,
-- so they can neither read nor post. Two independent gates, either sufficient.

create or replace function claim_username(desired_username text)
returns profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  uid          uuid := auth.uid();
  user_email   text;
  clean        text;
  new_profile  profiles;
begin
  if uid is null then
    raise exception 'You must be signed in.';
  end if;

  if exists (select 1 from profiles where id = uid) then
    raise exception 'You have already chosen a username.';
  end if;

  select email into user_email from auth.users where id = uid;

  if not exists (
    select 1
      from allowed_email_domains d
     where lower(user_email) like '%@' || lower(d.domain)
  ) then
    raise exception 'Only college email accounts may join.';
  end if;

  clean := trim(desired_username);

  if clean !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'Usernames must be 3-20 characters, using only letters, numbers and underscores.';
  end if;

  if exists (
    select 1 from reserved_usernames r
     where lower(r.username) = lower(clean)
  ) then
    raise exception 'That username is reserved. Please choose another.';
  end if;

  if exists (
    select 1 from profiles p
     where lower(p.username) = lower(clean)
  ) then
    raise exception 'That username is already taken.';
  end if;

  insert into profiles (id, username, accepted_policy_at)
       values (uid, clean, now())
    returning * into new_profile;

  return new_profile;
end;
$$;

-- ---------------------------------------------------------------------------
-- ban_user / unban_user
-- ---------------------------------------------------------------------------
-- The ban is on the auth user id, which maps 1:1 to a Google-verified college
-- email. Signing out and back in lands on the same banned row, and a new
-- username does not help because the ban is not on the username. Since a
-- student cannot obtain a second college address, the ban holds.

create or replace function ban_user(target_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor       uuid := auth.uid();
  target_role text;
begin
  if not is_moderator(actor) then
    raise exception 'Only moderators may ban.';
  end if;

  if target_id = actor then
    raise exception 'You cannot ban yourself.';
  end if;

  select role into target_role from profiles where id = target_id;

  if target_role is null then
    raise exception 'No such user.';
  end if;

  -- A moderator cannot ban another moderator or an admin; that takes an
  -- admin. Without this, one compromised moderator account could disable
  -- the whole moderation team.
  if target_role in ('moderator', 'admin') and not is_admin(actor) then
    raise exception 'Only an admin may ban a moderator.';
  end if;

  update profiles
     set banned_at  = now(),
         ban_reason = reason,
         banned_by  = actor
   where id = target_id;

  insert into moderation_actions (actor_id, action, target_user_id, reason)
       values (actor, 'ban', target_id, reason);
end;
$$;

create or replace function unban_user(target_id uuid, reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if not is_moderator(actor) then
    raise exception 'Only moderators may unban.';
  end if;

  update profiles
     set banned_at  = null,
         ban_reason = null,
         banned_by  = null
   where id = target_id;

  insert into moderation_actions (actor_id, action, target_user_id, reason)
       values (actor, 'unban', target_id, reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- delete_message — soft delete
-- ---------------------------------------------------------------------------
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

  insert into moderation_actions
         (actor_id, action, target_message_id, reason)
       values (actor, 'delete_message', message_id, reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- set_role — admin only
-- ---------------------------------------------------------------------------
create or replace function set_role(target_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if not is_admin(actor) then
    raise exception 'Only an admin may change roles.';
  end if;

  if new_role not in ('student', 'moderator', 'admin') then
    raise exception 'Unknown role: %', new_role;
  end if;

  if target_id = actor then
    raise exception 'You cannot change your own role.';
  end if;

  update profiles set role = new_role where id = target_id;

  insert into moderation_actions (actor_id, action, target_user_id, reason)
       values (
         actor,
         case when new_role = 'student' then 'demote' else 'promote' end,
         target_id,
         'role set to ' || new_role
       );
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
-- Each function checks its own caller, so granting execute to authenticated
-- is safe; the checks above are the real boundary.
revoke all on function claim_username(text) from public, anon;
revoke all on function ban_user(uuid, text) from public, anon;
revoke all on function unban_user(uuid, text) from public, anon;
revoke all on function delete_message(bigint, text) from public, anon;
revoke all on function set_role(uuid, text) from public, anon;

grant execute on function claim_username(text)        to authenticated;
grant execute on function ban_user(uuid, text)        to authenticated;
grant execute on function unban_user(uuid, text)      to authenticated;
grant execute on function delete_message(bigint, text) to authenticated;
grant execute on function set_role(uuid, text)        to authenticated;
