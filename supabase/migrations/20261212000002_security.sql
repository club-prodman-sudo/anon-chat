-- Security: domain gate, helper predicates, RLS policies, rate limiting.
--
-- Every security definer function below pins search_path. This is not
-- optional: without it, a function running with elevated rights can be
-- redirected to an attacker-created table that shadows a real one.

-- ---------------------------------------------------------------------------
-- 1. The domain gate
-- ---------------------------------------------------------------------------
-- This is the real enforcement. Passing `hd=<domain>` to Google OAuth only
-- preselects an account in the chooser; it is a UI hint and trivially
-- bypassed. Never treat it as the gate.
--
-- Rejecting here means a non-college Google account cannot become an
-- auth.users row at all. The OAuth callback detects the resulting error and
-- shows a friendly message.
--
-- Also requires Google to have confirmed the address. Workspace accounts are
-- verified, so this costs legitimate students nothing.

create or replace function enforce_allowed_email_domain()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_verified boolean;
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

  -- Google reports verification in the identity payload. Treat a missing
  -- claim as unverified rather than assuming the best.
  is_verified := coalesce(
    (new.raw_user_meta_data ->> 'email_verified')::boolean,
    false
  );

  if not is_verified then
    raise exception 'Your email address could not be verified.';
  end if;

  return new;
end;
$$;

create trigger enforce_allowed_email_domain_trg
  before insert on auth.users
  for each row execute function enforce_allowed_email_domain();

-- ---------------------------------------------------------------------------
-- 2. Helper predicates used by the policies
-- ---------------------------------------------------------------------------

-- Has a profile and is not banned. A student with no profile row (signed in
-- but never completed onboarding) is deliberately NOT active, so they can
-- neither read nor post until they have claimed a username and accepted the
-- policy.
create or replace function is_active(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
     where id = uid
       and banned_at is null
  );
$$;

create or replace function is_moderator(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
     where id = uid
       and banned_at is null
       and role in ('moderator', 'admin')
  );
$$;

create or replace function is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from profiles
     where id = uid
       and banned_at is null
       and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security
-- ---------------------------------------------------------------------------
-- No table-level UPDATE or DELETE is granted to clients anywhere. Everything
-- privileged goes through the RPCs in the next migration. A Postgres UPDATE
-- policy cannot restrict *which columns* a student may change, so letting
-- clients UPDATE profiles directly would mean a student could set their own
-- role to 'admin' or clear their own ban.

alter table profiles           enable row level security;
alter table rooms              enable row level security;
alter table messages           enable row level security;
alter table moderation_actions enable row level security;

-- profiles: readable by any signed-in student. Exposes id, username, role,
-- banned_at. There is no email column to leak.
create policy "profiles are readable by signed-in users"
  on profiles for select
  to authenticated
  using (true);

-- Profile creation goes through claim_username() only, so no insert policy.

-- rooms: visible to active students; archived rooms are hidden.
create policy "active users read open rooms"
  on rooms for select
  to authenticated
  using (not is_archived and is_active(auth.uid()));

create policy "moderators read all rooms"
  on rooms for select
  to authenticated
  using (is_moderator(auth.uid()));

-- messages: readable only by active students, and only in open rooms.
-- A banned student reads nothing.
create policy "active users read messages in open rooms"
  on messages for select
  to authenticated
  using (
    is_active(auth.uid())
    and exists (
      select 1 from rooms r
       where r.id = messages.room_id
         and not r.is_archived
    )
  );

-- messages: the ban enforcement point. Because is_active() is checked on
-- every insert, a ban takes effect on the banned student's very next message
-- with no session invalidation and no redeploy.
create policy "active users post as themselves"
  on messages for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and is_active(auth.uid())
    and exists (
      select 1 from rooms r
       where r.id = messages.room_id
         and not r.is_archived
    )
  );

-- moderation_actions: moderators may read the log. Writes happen inside the
-- RPCs, so there is no insert policy.
create policy "moderators read the moderation log"
  on moderation_actions for select
  to authenticated
  using (is_moderator(auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. Rate limiting
-- ---------------------------------------------------------------------------
-- Enforced in the database, not the UI. The publishable key is public by
-- design, so the REST API is directly callable and any client-side limit is
-- advisory only.

create or replace function enforce_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  burst  int;
  steady int;
begin
  select count(*) into burst
    from messages
   where author_id = new.author_id
     and created_at > now() - interval '10 seconds';

  if burst >= 5 then
    raise exception 'You are sending messages too quickly. Wait a moment.'
      using errcode = 'check_violation';
  end if;

  select count(*) into steady
    from messages
   where author_id = new.author_id
     and created_at > now() - interval '5 minutes';

  if steady >= 60 then
    raise exception 'You have sent too many messages. Take a short break.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger enforce_message_rate_limit_trg
  before insert on messages
  for each row execute function enforce_message_rate_limit();
