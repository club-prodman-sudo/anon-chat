-- Restore the email-confirmation gate in claim_username().
--
-- Reverses migration 8. "Confirm email" is staying on in the dashboard, so a
-- student must click the link in their college inbox before they can hold a
-- profile — which is what turns "typed a college address" into "controls that
-- mailbox".
--
-- Belt and braces: GoTrue already refuses to issue a session for an
-- unconfirmed account, so in normal operation this branch is unreachable. It
-- matters if the auth setting is ever flipped off by accident, or if a session
-- is obtained some other way: no profile means is_active() is false, and every
-- RLS policy on rooms and messages denies the request.
--
-- Safe either way. With confirmations OFF, Supabase auto-confirms at signup,
-- so email_confirmed_at is set and this check passes silently.

create or replace function claim_username(desired_username text)
returns profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  uid          uuid := auth.uid();
  user_email   text;
  confirmed_at timestamptz;
  clean        text;
  new_profile  profiles;
begin
  if uid is null then
    raise exception 'You must be signed in.';
  end if;

  if exists (select 1 from profiles where id = uid) then
    raise exception 'You have already chosen a username.';
  end if;

  select email, email_confirmed_at
    into user_email, confirmed_at
    from auth.users
   where id = uid;

  if confirmed_at is null then
    raise exception 'Confirm your email address before choosing a username.';
  end if;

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
