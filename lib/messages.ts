// Shared by the server component that renders the first page of a room and
// the client component that pages, sends and subscribes.
//
// It lives here, not in ChatRoom.tsx, because that file is 'use client'.
// When a server component imports from a client module, Next hands back
// client *references* rather than the values themselves, so the select
// string arrived in the server query as a proxy object and the Supabase
// client failed with "MESSAGE_SELECT.split is not a function". Constants
// crossing the server/client boundary belong in a module that declares
// neither directive.

export const PAGE_SIZE = 50

// Two foreign keys point at profiles (author_id and deleted_by), so the
// author join needs its constraint name or the relationship is ambiguous.
//
// reply_to is a SELF join, and PostgREST spells those differently: the hint
// is the FK *column*, not the constraint. `messages!messages_reply_to_id_fkey`
// is rejected outright ("no relationship between messages and messages") and
// `messages!reply_to_id` resolves to an array, i.e. the wrong direction.
// `reply_to:reply_to_id(...)` is the one that yields a single parent row.
export const MESSAGE_SELECT =
  'id, room_id, author_id, body, created_at, deleted_at, reply_to_id,' +
  ' author:profiles!messages_author_id_fkey(id, username, role),' +
  ' reply_to:reply_to_id(id, body, deleted_at, author:author_id(username)),' +
  ' reactions:message_reactions(emoji, user_id)'
