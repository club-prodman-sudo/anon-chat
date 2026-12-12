# IIM Nagpur Anonymous Chat — MVP

A pseudonymous chat room for college students. Students sign up with their
college email and a password, choose a username, and talk in topic rooms.
Moderators can remove messages and ban accounts but **cannot** see anyone's
identity; only a database administrator can link a message to an email.

Stack: Next.js 16 (App Router) · Supabase (Postgres + Auth + Realtime) ·
Tailwind v4 · TypeScript. Runs on free tiers at ₹0/month.

---

## Status

| Part | State |
|---|---|
| App scaffold, build, lint, typecheck | **Verified** — `npm run build` passes |
| `proxy.ts` picked up by Next 16 | **Verified** — build reports `ƒ Proxy (Middleware)`, and `/r/general` 307s to `/` |
| SQL migrations | **Applied** to project `iuxoalxumxhjsjguteou` via the Supabase MCP server, 2026-12-12. All fifteen ran without error |
| Schema, RLS, grants, seed | **Verified by query** — 6 tables all with RLS on, `anon` and `PUBLIC` hold zero privileges, `authenticated` has only `SELECT` (plus `INSERT` on messages), all 10 functions pin `search_path`, `messages` is in the realtime publication |
| Security model | **Verified against the live database, 2026-12-12.** 19 checks run through the real Auth and REST APIs: domain gate (incl. lookalike-suffix and subdomain), account-enumeration resistance, reserved/short/duplicate usernames, rate limit, ban enforcement, and every privilege-escalation path. All behaved correctly; test data removed afterwards |
| Replies, reactions, mentions | **Built and verified, 2026-12-12** — coss ui chat components (`coss.com/ui`) over three new migrations. See "Group chat features" below |
| Browser UI flows | **Verified in a real browser, 2026-12-12.** Login → onboarding → chat → post, reserved-username error, room isolation, `/mod` denied to a student, realtime delivery without reload, ban blocking a post and `/banned` on refresh. Two bugs found and one fixed — see below |

### Group chat features (replies, reactions, mentions)

Added 2026-12-12 using the **coss ui** chat family (`npx shadcn@latest add
@coss/chat @coss/composer @coss/avatar`), which brings `@base-ui/react`,
`motion`, `lucide-react` and `class-variance-authority`, plus ~35 vendored
component files under `components/ui/` and `components/chat/`.

**What it cost, measured not guessed:** production client JS went from
967 KB to 1372 KB uncompressed, **279 KB to 411 KB gzipped — +132 KB over
the wire, a 47% increase**. That is the figure to weigh against the feature
set for students on phones.

Three things had to happen before the components could be used:

- **`--color-accent` was renamed to `--color-brand`** (13 sites, 9 files).
  shadcn spends `accent` on a *hover surface*; this app spent it on the
  *emphasis* colour. Same name, opposite job.
- **`--color-muted` was renamed to `--color-dim`** (53 sites). Same class of
  collision: shadcn's `muted` is a surface and `muted-foreground` is the text
  on it, while this app only ever meant the text.
- **`<html>` carries `className="dark"`.** The installer added
  `@custom-variant dark (&:is(.dark *))`, so the 35 `dark:` utilities inside
  the coss components only apply under a `.dark` ancestor. Without it they
  would render their light treatment on a near-black page.

The vendored directories are excluded from ESLint in `eslint.config.mjs`:
they trip the React Compiler rules this project runs with (14 errors across
five files), and they are upstream code that a registry re-sync overwrites.

**Database.** `messages.reply_to_id` with a trigger forbidding cross-room
quotes; a `message_reactions` table with a **fixed emoji allowlist** (an open
text column writable by every student is a second, unmoderated message
channel), its own rate limit, and a denormalised `room_id` so realtime can
filter by room instead of fanning every reaction out to the whole app;
`search_profiles(prefix)` as the mention source, which caps results at 10 and
hides banned accounts in the database rather than the client.

**Not built, deliberately:** typing indicators, read receipts and member
lists. All three are presence features, and this is an anonymous room with a
`#vent` topic — a typing indicator says who is in `#vent` right now, and read
receipts say who read what. They are also the costly ones: a receipts table
is O(students x messages), and typing events multiply realtime traffic
against the 2M/month cap.

### A rate-limit bypass, found and fixed

Testing the new reaction throttle exposed a hole in the **existing** message
throttle that had been there since the first migration.

Both counted rows in a `BEFORE INSERT` trigger. Under `READ COMMITTED` a
transaction cannot see another's uncommitted rows, so requests fired in
parallel each counted zero and all were admitted. Measured: **20 reactions in
2.7s against a 15-per-10s limit, none refused; 12 messages in 0.6s against
5-per-10s, none refused.** The limits only ever worked because a browser
sends one at a time — a script bypassed them entirely.

`20261212000014_serialize_rate_limits.sql` takes a `pg_advisory_xact_lock`
keyed on the user before counting. Contention is per user, so students never
block each other. Re-measured after: exactly 15 of 20 reactions and 5 of 12
messages admitted.

### Bugs found and fixed in the UI pass

**Banned students saw a raw database error.** A ban correctly refused the
post, but the student was shown "new row violates row-level security policy
for table messages". `ChatRoom.tsx` now recognises the `42501` rejection,
shows a readable line and calls `router.refresh()`; because the room is a
server component behind `requireActiveProfile`, that lands them on `/banned`
with the reason. Verified end to end in a browser.

The rate limit is untouched by that change — it arrives as `23514`, not
`42501`, carrying its own readable text ("You are sending messages too
quickly. Wait a moment."), confirmed against the live database.

**Timestamps failed hydration on every page load.** The formatters used
`Intl.DateTimeFormat(undefined, …)`, so Node rendered `en-US` and the browser
`en-GB`; React threw a hydration mismatch and rebuilt the message list client
side. Both are now pinned to `en-IN` / `Asia/Kolkata`.

---

## Setup

### 1. Supabase account and project

`supabase login` has to be run **by you** in your own terminal — the CLI is
installed but not authenticated. Then create a project at
[supabase.com/dashboard](https://supabase.com/dashboard), choosing the
**Mumbai** or **Singapore** region for latency from Nagpur. Keep the database
password somewhere safe.

### 2. Local environment

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the project's **Connect** dialog.

Note the name: it is the **publishable** key. Supabase renamed the anon key,
and older tutorials still say `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

### 3. Auth settings

Dashboard → **Authentication → Sign In / Providers → Email**. Email is enabled
by default. Two settings matter:

- **Minimum password length** → **still 6; change it to 8.** Verified by
  API: a 5-character password is refused with "Password should be at least 6
  characters". The form validates 8, so the server is currently the weaker of
  the two. This cannot be set from the CLI or MCP — it is a dashboard-only
  setting.
- **Confirm email** → **turn it OFF.** This is required, not optional. New
  hosted projects default it to *on*, and while it is on, signup creates the
  account, returns no session, and the student is stuck. There is no
  confirmation handling in this codebase — no route, no "check your inbox"
  screen, and `claim_username()` does not look at `email_confirmed_at`. Verify
  with `curl "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/settings" -H "apikey: $KEY"`:
  `mailer_autoconfirm` must read `true`.

### 3b. Email sending — not needed, and here is what it costs you

No SMTP, no templates, no email provider. Signup is instant.

The price is that **there is no password reset**. `resetPasswordForEmail`
sends mail, and the built-in sender does 2 emails an hour, so a student who
forgets their password has no route back in except an admin resetting it by
hand in the dashboard.

If you ever want email working, two things gate it, in this order:

1. **Custom SMTP** ([Brevo](https://www.brevo.com) free: 300/day).
   **Authentication → Emails → SMTP Settings**, then raise
   `rate_limit_email_sent` under **Rate Limits** — enabling SMTP alone leaves
   the limit at 2/hour. Supabase also **locks the email templates until SMTP
   exists**, so this genuinely has to come first.
2. **The template**, which the stock version gets wrong for this app. See
   [Known limitation](#known-limitation-identity-is-not-proven).

### 4. Confirm the email domain, then push the migrations

**Check this first.** `supabase/migrations/20261212000004_grants_realtime_seed.sql`
seeds `iimnagpur.ac.in` as the only permitted domain. If students use a
different domain — or staff use a second one — edit that file before pushing,
or add a row afterwards.

```bash
npx supabase link --project-ref <your-project-ref>
```

```bash
npx supabase db push
```

### 5. Make yourself an admin

Sign up through the app once to create your profile, then run this in the
dashboard SQL editor:

```sql
update profiles set role = 'admin' where username = 'your_username';
```

### 6. Run it

```bash
npm run dev
```

No Google Cloud project and no email provider are needed to get this far.

---

## Known limitation: identity is not proven

**Understand this before sharing the URL widely.**

A password proves someone knows a password. It does **not** prove they own the
email address they typed. The domain trigger checks only that the address
*ends in* `@iimnagpur.ac.in`; it cannot check that the person holds that
mailbox. College formats are formulaic — `firstname.lastname@` or a roll
number — so anyone who can guess one can register as that specific student,
read everything, and post under a name that looks like a real classmate's. An
outsider or a member of staff could do the same.

There is deliberately **no email confirmation** here: no confirmation route,
no "check your inbox" screen, and `claim_username()` does not check
`email_confirmed_at` (`20261212000010_drop_email_confirmation_gate_again.sql`).
Signup is immediate.

Treat this as a closed test with people you know, not something to post in a
batch group.

### Turning it back on later

Supabase's **Confirm email** setting is the lever, and most of the work is
configuration rather than code. GoTrue refuses to issue a session for an
unconfirmed account at all — verified, `POST /auth/v1/token` returns
`error_code: "email_not_confirmed"` — so the auth layer enforces it before any
app code runs. What you would need:

1. **Custom SMTP**, because the built-in sender does 2 emails/hour and because
   Supabase locks the email templates until SMTP is configured.
2. **The email template rewritten** to
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`. The
   stock template's `{{ .ConfirmationURL }}` routes through Supabase's own
   `/auth/v1/verify`; because `@supabase/ssr` hardcodes `flowType: "pkce"`
   (`node_modules/@supabase/ssr/dist/main/createBrowserClient.js`), that comes
   back as `?code=…`, needing a different route and `exchangeCodeForSession`.
   Supabase's PKCE docs also require the exchange to happen "on the same
   browser and device where the flow was started" — a student signing up on a
   laptop and opening the email on their phone would fail. The token-hash form
   has no such constraint.
3. **A route at `/auth/confirm`** calling
   `supabase.auth.verifyOtp({ token_hash, type })`, plus a signup branch for
   the no-session case. Both existed and were verified working against a real
   token, but this project is not under version control, so they are gone —
   rewrite them from this description.
4. **The database gate**, by copying the function body out of
   `20261212000009_restore_email_confirmation_gate.sql` into a new migration.

## Verifying it actually works

Security checks — each of these **must fail correctly**:

1. **Domain gate.** Sign up with a personal `@gmail.com`. Rejected, and no
   `auth.users` row is created. This is the most important test; everything
   else assumes it.
2. **Password minimum.** A 5-character password is refused.
3. **Wrong password.** Sign in with a bad password for a real account. The
   message must not reveal whether the address exists — Supabase returns
   "Invalid login credentials" for both cases, and the form passes it through
   unchanged on purpose.
4. **No email leak.** As an ordinary student, open the Network tab and load a
   room. Inspect the `profiles` and `messages` responses: neither may contain
   an email field. Then confirm in the dashboard that `allowed_email_domains`
   and `reserved_usernames` have RLS enabled with zero policies — that is what
   makes them unreadable from the browser.
5. **Ban is immediate.** Two browsers, two accounts. Ban one from `/mod`.
   Their next send must fail and a refresh must land them on `/banned`,
   without re-login.
6. **Ban survives re-login.** Sign out and back in with the same credentials.
   Still banned.
7. **Rate limit.** Send 10 messages fast. The 6th inside 10 seconds must be
   rejected by the database.
8. **Username collision.** Two accounts try `Rahul` and `rahul`. The second is
   rejected.

Functional checks:

9. **Signup → onboarding → chat**, end to end on a college address. Signup
    must land on `/onboarding` directly. If it bounces back to `/` instead,
    **Confirm email** is still on in the dashboard — the form will say the
    account was created but could not be signed in.
10. **Realtime.** Two browsers in one room; a message appears for the other
    within a second, with no duplicate for the sender.
11. **Room isolation.** A message in `#placements` does not appear in `#general`.
12. **Pagination.** Seed ~200 messages, scroll up, confirm no gaps or repeats.
13. **Soft delete.** A removed message shows as removed to students while the
    row is still visible in the dashboard.

If realtime events never arrive and no error appears, the cause is almost
always one of three things: the table is not in the `supabase_realtime`
publication, `authenticated` lacks a `select` grant, or there is no RLS
`select` policy. The third produces complete silence.

---

## Before you let real students in

- [ ] **Decide how to prove identity.** Right now anyone who can guess an
      address can register as a specific student. See
      [Known limitation](#known-limitation-identity-is-not-proven).
- [ ] **Set up SMTP so passwords can be reset.** Until then a forgotten
      password means an admin resets it by hand.
- [ ] Fill in every `[bracketed]` placeholder in `app/privacy/page.tsx` — who
      may look up an identity, on what trigger, how long logs are kept.
- [ ] Write the rules students can be banned for, and link them.
- [ ] Replace Postgres Changes with broadcast-from-database in
      `lib/realtime.ts`. It authorizes every event once **per subscriber** on
      a single thread, which is fine for a prototype and not fine for 800
      students.
- [ ] Add a retention job (`pg_cron`) to delete messages past your stated
      window.
- [ ] Watch **Reports → Realtime** in Supabase. Act at 150 peak concurrent
      connections or 1.5M monthly messages — the free-to-Pro step is a cliff
      ($25/mo), not a slope, so you want to see it coming.

## Deferred from this MVP

Report queue · room creation UI (rooms are seeded in SQL) · `/admin` role
management (promote via SQL) · password reset · appeals flow.

---

## Architecture notes

**The anonymity invariant.** No client-readable table has an email column.
Emails live only in `auth.users`, which Supabase never exposes through the
client API. That is why moderators structurally cannot unmask students — it is
not enforced by UI choices a future change could undo. Do not add an email
column to `profiles`.

**Why privileged actions are RPCs.** A Postgres `UPDATE` policy cannot
restrict *which columns* change. If clients could `UPDATE profiles` directly,
a student could set `role = 'admin'` or clear their own ban. So no table-level
`UPDATE`/`DELETE` is granted to clients at all, and `ban_user`,
`delete_message` and friends are `security definer` functions that check the
caller and write the audit log in the same transaction.

**Why rate limiting is in the database.** The publishable key is public by
design, so the REST API is directly callable and any client-side limit is
advisory.

**`search_path` is pinned** on every `security definer` function. Without it,
an elevated function can be redirected to an attacker-created table shadowing
a real one.

**Next 16 renamed `middleware.ts` to `proxy.ts`** and the export to `proxy`.
The wrong filename is ignored *silently* on either version, so sessions stop
refreshing and students appear to be logged out at random.
