-- Switch from Google OAuth to email + password.
--
-- Two changes. The first is mandatory: without it every signup fails.

-- ---------------------------------------------------------------------------
-- 1. The domain trigger must stop requiring a Google-only claim
-- ---------------------------------------------------------------------------
-- The original version also required raw_user_meta_data->>'email_verified'.
-- That claim comes from Google's identity payload; an email/password signup
-- never sets it, so the old function would have raised on EVERY student.
--
-- Proof that the student actually holds the mailbox cannot live here anyway:
-- this trigger runs BEFORE INSERT, when email_confirmed_at is always null.
-- It has moved to claim_username() below.

create or replace function enforce_allowed_email_domain()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null then
    raise exception 'An email address is required to sign up.';
  end if;

  if not exists (
    select 1
      from allowed_email_domains d
     where lower(new.email) like '%@' || lower(d.domain)
  ) then
    raise exception 'Sign-ups are limited to college email accounts.';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. No profile until the address is confirmed
-- ---------------------------------------------------------------------------
-- This is where proof-of-ownership now lives, and it is deliberately written
-- to work in both modes without a code change:
--
--   * "Confirm email" OFF -> Supabase marks the user confirmed at signup, so
--     this check passes silently and students go straight through.
--   * "Confirm email" ON  -> email_confirmed_at stays null until the student
--     clicks the emailed link, so claim_username raises and they get no
--     profile. With no profile, is_active() is false and RLS denies every
--     read and write.
--
-- So turning on real verification before launch is a dashboard toggle plus
-- SMTP, not a migration.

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
    raise exception 'Please confirm your email address first. Check your inbox for the link.';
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
