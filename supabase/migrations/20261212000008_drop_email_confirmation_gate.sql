-- Remove the email-confirmation gate from claim_username().
--
-- Migration 5 added `email_confirmed_at is not null` so that enabling
-- Supabase's "Confirm email" setting would start blocking profile creation
-- with no code change. That setting is now off deliberately, and the gate is
-- being removed by request.
--
-- What still protects the project if confirmations are ever switched back on:
-- GoTrue refuses to issue a session for an unconfirmed account at all
-- (verified: POST /auth/v1/token returns error_code "email_not_confirmed").
-- So the auth layer enforces it before any database code runs. This gate was
-- defence in depth, not the only line.
--
-- To restore it later, re-add these three lines to the function below:
--     confirmed_at timestamptz;   -- in the declare block
--     select email, email_confirmed_at into user_email, confirmed_at ...
--     if confirmed_at is null then raise exception '...'; end if;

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

  -- Re-checked here as well as in the signup trigger. If the trigger were
  -- ever dropped, a non-college account still could not obtain a profile,
  -- and without a profile it can neither read nor post.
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
