import { notFound } from 'next/navigation'
import { requireActiveProfile } from '@/lib/auth'
import { SidebarProvider } from '@/components/SidebarContext'
import { RoomSidebar } from '@/components/RoomSidebar'
import { ChatRoom } from '@/components/ChatRoom'
import { MESSAGE_SELECT, PAGE_SIZE } from '@/lib/messages'
import type { MessageWithAuthor, Room } from '@/lib/types'

export default async function RoomPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const { supabase, profile } = await requireActiveProfile()

  const { data: rooms } = await supabase
    .from('rooms')
    .select('*')
    .order('sort_order')
    .returns<Room[]>()

  const room = rooms?.find((r) => r.slug === slug)
  if (!room) notFound()

  // Newest first for the limit, then reversed: ChatRoom renders oldest-first.
  const { data: recent } = await supabase
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('room_id', room.id)
    .order('id', { ascending: false })
    .limit(PAGE_SIZE)
    .returns<MessageWithAuthor[]>()

  const initialMessages = (recent ?? []).slice().reverse()

  return (
    // h-dvh, not h-screen: on a phone h-screen is the viewport with browser
    // chrome ignored, which pushes the composer below the fold.
    <SidebarProvider>
      <div className="flex h-dvh">
        <RoomSidebar rooms={rooms ?? []} activeSlug={slug} me={profile} />
        <ChatRoom room={room} initialMessages={initialMessages} me={profile} />
      </div>
    </SidebarProvider>
  )
}
