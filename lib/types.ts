export type Role = 'student' | 'moderator' | 'admin'

// Note what is absent: there is no email field, because no client-readable
// table has one. If you ever find yourself adding it here, stop and re-read
// the privacy policy first.
export type Profile = {
  id: string
  username: string
  role: Role
  banned_at: string | null
  ban_reason: string | null
  accepted_policy_at: string
  created_at: string
}

export type Room = {
  id: string
  slug: string
  name: string
  description: string | null
  is_archived: boolean
  sort_order: number
}

export type Message = {
  id: number
  room_id: string
  author_id: string
  body: string
  created_at: string
  deleted_at: string | null
  reply_to_id: number | null
}

// A message joined to its author's public identity, which is all the client
// ever needs.
export type MessageWithAuthor = Message & {
  author: Pick<Profile, 'id' | 'username' | 'role'> | null
  reply_to: ReplyPreview | null
  reactions: Reaction[]
}

// ---------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------
// The emoji allowlist is enforced by a check constraint on message_reactions,
// not here. This array is the picker's contents and must stay in step with
// 20261212000012_message_reactions.sql — anything not in the constraint is
// refused by the database with a 23514.
export const REACTIONS = [
  { emoji: '👍', label: 'Thumbs up' },
  { emoji: '❤️', label: 'Heart' },
  { emoji: '😂', label: 'Laugh' },
  { emoji: '😮', label: 'Surprised' },
  { emoji: '😢', label: 'Sad' },
  { emoji: '🙏', label: 'Thanks' },
] as const

// One row of message_reactions, as the client reads it. user_id is needed to
// know whether the chip is "selected" for the reader and to name reactors.
export type Reaction = {
  emoji: string
  user_id: string
}

// What a reply renders above the bubble. Only what the quote needs: the body
// to preview, deleted_at so a removed quote says so rather than showing text
// a moderator took down, and the author's name.
export type ReplyPreview = {
  id: number
  body: string
  deleted_at: string | null
  author: { username: string } | null
}
