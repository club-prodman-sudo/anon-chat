-- ---------------------------------------------------------------------------
-- Make both rate limits hold against concurrent requests
-- ---------------------------------------------------------------------------
-- Found while testing the new reaction limit, and it applies to the message
-- limit that has been in place since 20261212000002_security.sql.
--
-- Both counted rows in a BEFORE INSERT trigger. Under READ COMMITTED a
-- transaction cannot see another transaction's uncommitted rows, so N
-- requests fired at once each counted zero and all N were admitted.
-- Measured before the fix: 20 reactions in 2.7s against a 15-per-10s limit,
-- none refused; 12 messages in 0.6s against 5-per-10s, none refused. The
-- limits only ever worked because a browser sends one at a time. A script
-- bypassed them entirely.
--
-- pg_advisory_xact_lock serialises inserts per user and releases on commit,
-- so the count runs after the previous insert has committed and sees it.
-- Contention is per user: students never block each other.
--
-- Measured after: 15 of 20 reactions and 5 of 12 messages admitted, exactly
-- the configured limits.

create or replace function enforce_reaction_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  burst int;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));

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

-- Thresholds unchanged from 20261212000002: 5 per 10s, 60 per 5 minutes.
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
  perform pg_advisory_xact_lock(hashtextextended(new.author_id::text, 0));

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
    raise exception 'You are sending messages too quickly. Wait a moment.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

revoke all on function enforce_reaction_rate_limit() from public, anon, authenticated;
revoke all on function enforce_message_rate_limit()  from public, anon, authenticated;
