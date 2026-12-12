-- Grants, realtime wiring, and seed data.

-- ---------------------------------------------------------------------------
-- 1. Table privileges
-- ---------------------------------------------------------------------------
-- RLS decides which ROWS a role may touch; grants decide which STATEMENTS it
-- may run at all. Both are needed. Note there is no UPDATE or DELETE grant
-- anywhere for clients: those go through the RPCs.

grant select on profiles           to authenticated;
grant select on rooms              to authenticated;
grant select, insert on messages   to authenticated;
grant select on moderation_actions to authenticated;

-- Config tables are server-side only. RLS with no policies already returns
-- zero rows, but revoking as well means a mistake would have to defeat two
-- independent mechanisms.
revoke all on allowed_email_domains from anon, authenticated;
revoke all on reserved_usernames    from anon, authenticated;

-- Nothing is readable without signing in.
revoke all on profiles           from anon;
revoke all on rooms              from anon;
revoke all on messages           from anon;
revoke all on moderation_actions from anon;

-- ---------------------------------------------------------------------------
-- 2. Realtime
-- ---------------------------------------------------------------------------
-- MVP uses Postgres Changes. Three things are required or events silently
-- never arrive:
--   a) membership in the supabase_realtime publication  (below)
--   b) a select grant for the subscribing role          (above)
--   c) an RLS select policy for that role               (migration 2)
-- Missing (c) produces NO error and NO events, which is the most common way
-- this gets misdebugged.
--
-- KNOWN LIMIT, DELIBERATELY ACCEPTED FOR THE MVP: Postgres Changes authorizes
-- every event once per subscriber, on a single thread, so throughput scales
-- with subscriber count rather than write rate. Fine for a prototype,
-- not fine for 800 students. Swap lib/realtime.ts for broadcast-from-database
-- before real launch. See the hosting notes in the plan.

alter publication supabase_realtime add table messages;

-- ---------------------------------------------------------------------------
-- 3. Seed
-- ---------------------------------------------------------------------------
-- CHANGE THIS if the institute uses a different student domain, or add a
-- second row for staff.
insert into allowed_email_domains (domain, note)
     values ('iimnagpur.ac.in', 'Student and staff accounts')
  on conflict (domain) do nothing;

-- Names that must not be impersonable.
insert into reserved_usernames (username)
     values
       ('admin'), ('administrator'), ('moderator'), ('mod'), ('staff'),
       ('official'), ('iimnagpur'), ('iim'), ('director'), ('dean'),
       ('faculty'), ('support'), ('help'), ('system'), ('root'),
       ('placement'), ('placementcell'), ('anonymous'), ('deleted')
  on conflict (username) do nothing;

-- The open room plus starting topics. Rooms are moderator-managed; for the
-- MVP they are seeded here rather than created through a UI.
insert into rooms (slug, name, description, sort_order)
     values
       ('general',     'General',      'The open room. Anything goes, within the rules.', 10),
       ('placements',  'Placements',   'Prep, processes, offers, and the stress of it all.', 20),
       ('academics',   'Academics',    'Courses, faculty, grades, workload.',               30),
       ('campus-life', 'Campus Life',  'Mess, hostel, fests, clubs, logistics.',            40),
       ('vent',        'Vent',         'For when you just need to say it out loud.',        50)
  on conflict (slug) do nothing;
