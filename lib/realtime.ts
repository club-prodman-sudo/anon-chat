'use client'

import { createClient } from '@/lib/supabase/client'
import type { Message } from '@/lib/types'

// ---------------------------------------------------------------------------
// THE SWAPPABLE MODULE
// ---------------------------------------------------------------------------
// Every realtime detail in the app lives behind this one function, so the
// transport can be replaced without touching any component.
//
// Today: Supabase Postgres Changes. Simple, respects RLS directly, and plenty
// for a prototype.
//
// Its limit: Postgres Changes authorizes each event once per subscriber, on a
// single thread, so throughput scales with the number of subscribers rather
// than the write rate. At 150 students in one room that is 150 authorization
// checks per message.
//
// Before real launch, replace the body of subscribeToRoom with
// broadcast-from-database (a trigger calling realtime.broadcast_changes() onto
// a `room:<slug>` topic). The signature below should not need to change.
// ---------------------------------------------------------------------------

export type ReactionEvent = {
  message_id: number
  user_id: string
  emoji: string
}

export type RoomEvents = {
  onInsert: (message: Message) => void
  // A moderator's delete is a soft delete, so it arrives as an UPDATE.
  // Subscribing to it means removals appear live rather than on next reload.
  onUpdate: (message: Message) => void
  onReactionAdd: (reaction: ReactionEvent) => void
  onReactionRemove: (reaction: ReactionEvent) => void
  // Fires on the first join AND after every automatic reconnect. Nothing sent
  // while the channel was down is replayed, so the caller must refetch here.
  onSubscribed: () => void
}

// One channel for messages and reactions together. The client only closes its
// socket once no channels remain, so a second channel with its own lifetime
// would keep idle tabs connected and defeat IDLE_DISCONNECT_MS below.
//
// Both reaction events are filtered by room_id, which message_reactions
// carries as a denormalised column for exactly this reason (20261212000015).
// A DELETE only reports the row's replica identity, which is why that table is
// set to REPLICA IDENTITY FULL — otherwise room_id would be absent from the
// old record, the filter would never match, and un-reacting would be invisible
// to everyone except the person who clicked.
export function subscribeToRoom(roomId: string, events: RoomEvents) {
  const supabase = createClient()
  const filter = `room_id=eq.${roomId}`

  const channel = supabase
    .channel(`room:${roomId}`, {
      // By default SUBSCRIBED means "joined", which can be before the database
      // changes are flowing. Waiting closes that gap, so a refetch in
      // onSubscribed cannot miss a message.
      config: { postgres_changes_options: { wait: true } },
    })
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter },
      (payload) => events.onInsert(payload.new as Message)
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter },
      (payload) => events.onUpdate(payload.new as Message)
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'message_reactions', filter },
      (payload) => events.onReactionAdd(payload.new as ReactionEvent)
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'message_reactions', filter },
      (payload) => events.onReactionRemove(payload.old as ReactionEvent)
    )
    .subscribe((status, err) => {
      if (status === 'SUBSCRIBED') events.onSubscribed()
      // The client rejoins by itself; this is only so a failure is visible.
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn(`Realtime ${status} in room ${roomId}`, err)
      }
    })

  return () => {
    void supabase.removeChannel(channel)
  }
}

// Closes the connection while the tab is in the background and reopens it on
// return. Students leave tabs open all day, and idle tabs are the single
// biggest contributor to peak concurrent connections — which is the free
// tier's binding constraint at 200.
export const IDLE_DISCONNECT_MS = Number(
  process.env.NEXT_PUBLIC_IDLE_DISCONNECT_MS ?? 10 * 60 * 1000
)
