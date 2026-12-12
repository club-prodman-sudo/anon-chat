-- Drop the email-confirmation gate from claim_username() again.
--
-- Migration 8 removed it, migration 9 put it back, and this removes it for
-- good: confirming email addresses needs custom SMTP (the built-in sender
-- does 2 emails an hour, and Supabase locks the email templates until SMTP
-- exists), and that work is being deferred.
--
-- Signup is immediate again. The domain check still stands, so only
-- @iimnagpur.ac.in addresses can register, but nothing proves the person
-- holds the mailbox they typed. See "Known limitation" in README.md.
--
-- To restore it, copy the function body from
-- 20261212000009_restore_email_confirmation_gate.sql into a new migration.
-- The three lines that matter are the `confirmed_at timestamptz` declaration,
-- selecting `email_confirmed_at` into it, and the null check.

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
