import { notFound } from 'next/navigation'
import { requireActiveProfile } from '@/lib/auth'
import { SidebarProvider } from '@/components/SidebarContext'
import { RoomSidebar } from '@/components/RoomSidebar'
import { ChatRoom } from '@/components/ChatRoom'
import { TooltipProvider } from '@/components/ui/tooltip'
import { MESSAGE_SELECT, PAGE_SIZE } from '@/lib/messages'
import type { MessageWithAuthor, Room } from '@/lib/types'

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const { supabase, profile } = await requireActiveProfile()

  const { data: rooms, error: roomsError } = await supabase
    .from('rooms')
    .select('*')
    .order('sort_order')
    .overrideTypes<Room[], { merge: false }>()
  if (roomsError) throw roomsError

  const room = rooms.find((r) => r.slug === slug)
  if (!room) notFound()

  // Newest first for the limit, then reversed: ChatRoom renders oldest-first.
  const { data: recent, error: messagesError } = await supabase
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('room_id', room.id)
    .order('id', { ascending: false })
    .limit(PAGE_SIZE)
    .overrideTypes<MessageWithAuthor[], { merge: false }>()
  if (messagesError) throw messagesError

  const initialMessages = recent.slice().reverse()

  return (
    // h-dvh, not h-screen: on a phone h-screen is the viewport with browser
    // chrome ignored, which pushes the composer below the fold.
    <SidebarProvider>
      <div className="flex h-dvh">
        <RoomSidebar rooms={rooms} activeSlug={slug} me={profile} />
        {/* Groups the message toolbar's tooltips: once one is open, moving to
            its neighbour shows the next at once instead of waiting again. */}
        <TooltipProvider>
          <ChatRoom
            room={room}
            initialMessages={initialMessages}
            me={profile}
          />
        </TooltipProvider>
      </div>
    </SidebarProvider>
  )
}
