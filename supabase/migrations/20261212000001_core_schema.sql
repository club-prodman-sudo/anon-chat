-- Core schema for the anonymous chat.
--
-- THE CENTRAL INVARIANT OF THIS FILE: no table here has an email column.
-- Emails live only in auth.users, which Supabase never exposes through the
-- client API. That is what makes "moderators cannot unmask students" a
-- structural fact rather than a promise. Do not add an email column to
-- profiles, not even a hashed or partial one, without re-reading the
-- privacy policy first.

-- ---------------------------------------------------------------------------
-- Which email domains may sign up
-- ---------------------------------------------------------------------------
-- A table rather than an env var, because the signup trigger runs inside
-- Postgres and cannot read the environment. Adding a staff domain later is
-- one INSERT instead of a migration.

create table allowed_email_domains (
  domain      text primary key,
  note        text,
  created_at  timestamptz not null default now()
);

alter table allowed_email_domains enable row level security;
-- No policies on purpose: nothing client-side may read or change this.
-- Manage it from the Supabase dashboard SQL editor.

-- ---------------------------------------------------------------------------
-- Usernames nobody may claim
-- ---------------------------------------------------------------------------
create table reserved_usernames (
  username text primary key
);

alter table reserved_usernames enable row level security;
-- No policies: checked only inside claim_username(), which is security definer.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table profiles (
  id                  uuid primary key references auth.users on delete cascade,
  username            text not null,
  role                text not null default 'student'
                        check (role in ('student', 'moderator', 'admin')),
  banned_at           timestamptz,
  ban_reason          text,
  banned_by           uuid references profiles (id),
  accepted_policy_at  timestamptz not null,
  created_at          timestamptz not null default now(),

  constraint username_format check (username ~ '^[A-Za-z0-9_]{3,20}$')
);

-- Case-insensitive uniqueness, so "Rahul" cannot impersonate "rahul".
create unique index profiles_username_lower_idx on profiles (lower(username));

-- ---------------------------------------------------------------------------
-- rooms
-- ---------------------------------------------------------------------------
create table rooms (
  id           uuid primary key default gen_random_uuid(),
  slug         text unique not null,
  name         text not null,
  description  text,
  is_archived  boolean not null default false,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),

  constraint slug_format check (slug ~ '^[a-z0-9-]{2,32}$')
);

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
-- A bigint identity key gives cheap keyset pagination
-- (where room_id = $1 and id < $2 order by id desc limit 50), which stays
-- correct while new messages arrive mid-scroll. OFFSET does not.
create table messages (
  id          bigint generated always as identity primary key,
  room_id     uuid not null references rooms (id) on delete cascade,
  author_id   uuid not null references profiles (id),
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  -- Soft delete: the row survives for the audit trail, the client renders
  -- "removed by moderator".
  deleted_at  timestamptz,
  deleted_by  uuid references profiles (id)
);

create index messages_room_id_desc_idx on messages (room_id, id desc);
-- Supports the per-author rate-limit trigger.
create index messages_author_created_idx on messages (author_id, created_at desc);

-- ---------------------------------------------------------------------------
-- moderation_actions — every privileged act is logged
-- ---------------------------------------------------------------------------
-- Moderators are students too. This log is what lets you review whether
-- moderation was fair, and is the reason bans and deletes go through RPCs
-- (so the permission check and the log entry commit atomically).
create table moderation_actions (
  id                 bigint generated always as identity primary key,
  actor_id           uuid not null references profiles (id),
  action             text not null check (action in (
                       'ban', 'unban', 'delete_message',
                       'create_room', 'archive_room', 'promote', 'demote'
                     )),
  target_user_id     uuid references profiles (id),
  target_message_id  bigint,
  reason             text,
  created_at         timestamptz not null default now()
);

create index moderation_actions_created_idx on moderation_actions (created_at desc);
