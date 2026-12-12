// Every timestamp the app shows, formatted the same way in one place.
//
// Locale and time zone are pinned, and must stay pinned. Leaving them to the
// runtime breaks in two different ways at once:
//
//   - In a client component, Node renders en-US and the browser renders the
//     student's own locale, so the markup differs and React throws a
//     hydration mismatch and rebuilds the tree.
//   - In a server component there is no mismatch to throw, which is worse:
//     it silently renders in the server's zone. On Vercel that is UTC, so a
//     moderation log entry read 12/12/2026, 4:30:00 PM for the very instant
//     the chat showed as 10:00 pm. Five and a half hours apart, in the record
//     a moderator relies on to justify a ban, and invisible in local
//     development because the machine is already in IST.
//
// Everyone here is in one city, so one fixed zone is also the correct thing
// to show.
export const LOCALE = 'en-IN'
export const TIME_ZONE = 'Asia/Kolkata'

/** 21:13 — beside a chat message. */
export const timeFmt = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: TIME_ZONE,
})

/** Saturday, 12 December — the day separator in a chat log. */
export const dayFmt = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: TIME_ZONE,
})

/** 12 Dec 2026, 22:00 — audit rows, where the date matters as much as the
 *  time and the entry may be read months later. */
export const stampFmt = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: TIME_ZONE,
})
