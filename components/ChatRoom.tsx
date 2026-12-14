'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useSidebar } from '@/components/SidebarContext'
import { dayFmt, timeFmt } from '@/lib/datetime'
import {
  subscribeToRoom,
  IDLE_DISCONNECT_MS,
} from '@/lib/realtime'
import { messageBodySchema } from '@/lib/validation'
import { MESSAGE_SELECT, PAGE_SIZE } from '@/lib/messages'
import {
  REACTIONS,
  type Message,
  type MessageWithAuthor,
  type Profile,
  type Reaction,
  type ReplyPreview,
  type Room,
} from '@/lib/types'

import { ChatConversation } from '@/components/chat/chat-conversation'
import { ChatMessage } from '@/components/chat/chat-message'
import { ChatMessageText } from '@/components/chat/chat-message-text'
import { ChatMessageActionToolbar } from '@/components/chat/chat-message-actions'
import { ChatReactionChip } from '@/components/chat/chat-reaction-chip'
import { ChatReactionPicker } from '@/components/chat/chat-reaction-picker'
import { ChatReplyReference } from '@/components/chat/chat-reply-reference'
import { ChatDatePill } from '@/components/chat/chat-date-pill'
import { useChatScroll } from '@/components/chat/hooks/use-chat-scroll'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { MenuItem } from '@/components/ui/menu'
import {
  Composer,
  ComposerActionGroup,
  ComposerActions,
  ComposerInput,
  ComposerItem,
  ComposerList,
  ComposerPopup,
  ComposerSubmit,
  getComposerText,
  type ComposerValue,
} from '@/components/ui/composer'
import { ArrowUpIcon, XIcon } from 'lucide-react'


type AuthorLite = Pick<Profile, 'id' | 'username' | 'role'>

type Chip = { emoji: string; label: string; count: number; mine: boolean }

/** Count each emoji on a message and note whether the reader is among them. */
function summarize(reactions: Reaction[], meId: string): Chip[] {
  const byEmoji = new Map<string, { count: number; mine: boolean }>()
  for (const r of reactions) {
    const cur = byEmoji.get(r.emoji) ?? { count: 0, mine: false }
    cur.count += 1
    if (r.user_id === meId) cur.mine = true
    byEmoji.set(r.emoji, cur)
  }
  // Walked in REACTIONS order, so chips never reshuffle as counts change.
  const out: Chip[] = []
  for (const r of REACTIONS) {
    const hit = byEmoji.get(r.emoji)
    if (hit) out.push({ emoji: r.emoji, label: r.label, ...hit })
  }
  return out
}

// ChatMessageActionToolbar's props are a discriminated union: the menu is
// either fully present (menuChildren + moreLabel + moreTooltip) or entirely
// absent. A conditional spread widens each to `T | undefined`, which matches
// neither arm, so moderators and students get separate elements.
function MessageActions({
  own,
  canModerate,
  chips,
  onReply,
  onReact,
  onRemove,
}: {
  own: boolean
  canModerate: boolean
  chips: Chip[]
  onReply: () => void
  onReact: (emoji: string) => void
  onRemove: () => void
}) {
  const side = own ? ('outgoing' as const) : ('incoming' as const)
  const picker = (toolbarRef: RefObject<HTMLDivElement | null>) => (
    <ChatReactionPicker
      inToolbar
      options={REACTIONS}
      selectedEmojis={chips.filter((c) => c.mine).map((c) => c.emoji)}
      triggerLabel="Add a reaction"
      triggerTooltip="React"
      popupLabel="Pick a reaction"
      // Anchored away from the bubble's own edge, per the chat docs' table.
      popupAlign={own ? 'start' : 'end'}
      popupAnchor={toolbarRef}
      onSelect={onReact}
    />
  )

  if (!canModerate) {
    return (
      <ChatMessageActionToolbar
        side={side}
        toolbarLabel="Message actions"
        onReply={onReply}
        replyLabel="Reply to this message"
        replyTooltip="Reply"
        reactionPicker={picker}
      />
    )
  }

  return (
    <ChatMessageActionToolbar
      side={side}
      toolbarLabel="Message actions"
      onReply={onReply}
      replyLabel="Reply to this message"
      replyTooltip="Reply"
      reactionPicker={picker}
      moreLabel="More actions"
      moreTooltip="More"
      menuChildren={<MenuItem onClick={onRemove}>Remove message</MenuItem>}
    />
  )
}

export function ChatRoom({
  room,
  initialMessages,
  me,
}: {
  room: Room
  initialMessages: MessageWithAuthor[]
  me: Profile
}) {
  const supabase = createClient()
  const router = useRouter()
  const { open, toggle } = useSidebar()
  const canModerate = me.role === 'moderator' || me.role === 'admin'

  const [messages, setMessages] = useState<MessageWithAuthor[]>(initialMessages)
  const [draft, setDraft] = useState<ComposerValue>([])
  const [error, setError] = useState<string | null>(null)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(initialMessages.length >= PAGE_SIZE)
  const [replyTo, setReplyTo] = useState<MessageWithAuthor | null>(null)

  // Mention autocomplete. Items come from the search_profiles RPC rather
  // than a client-side filter over every profile: the roster of an anonymous
  // chat is not something to hand each student a copy of, and the RPC also
  // hides banned accounts and caps the result at 10 in the database.
  const [mentions, setMentions] = useState<{ id: string; label: string }[]>([])
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionStatus, setMentionStatus] =
    useState<'ready' | 'loading'>('ready')

  const scroll = useChatScroll({ itemCount: messages.length })

  const authorCache = useRef<Map<string, AuthorLite>>(
    new Map(
      initialMessages
        .filter((m) => m.author)
        .map((m) => [m.author_id, m.author as AuthorLite])
    )
  )

  const upsert = useCallback((incoming: MessageWithAuthor) => {
    setMessages((prev) => {
      // Keep reactions already known for this id: the realtime message
      // payload is the messages row alone and carries none, so a naive
      // replace would blank every chip the moment anyone edits or the
      // sender's own echo lands.
      const existing = prev.find((m) => m.id === incoming.id)
      const merged: MessageWithAuthor = {
        ...incoming,
        reactions: incoming.reactions?.length
          ? incoming.reactions
          : (existing?.reactions ?? []),
        reply_to: incoming.reply_to ?? existing?.reply_to ?? null,
      }
      const next = prev.filter((m) => m.id !== incoming.id)
      next.push(merged)
      next.sort((a, b) => a.id - b.id)
      return next
    })
  }, [])

  const resolveAuthor = useCallback(
    async (authorId: string): Promise<AuthorLite | null> => {
      const hit = authorCache.current.get(authorId)
      if (hit) return hit
      const { data } = await supabase
        .from('profiles')
        .select('id, username, role')
        .eq('id', authorId)
        .maybeSingle<AuthorLite>()
      if (data) authorCache.current.set(authorId, data)
      return data ?? null
    },
    [supabase]
  )

  // Read rather than look it up in state. Mirroring `messages` into a ref to
  // search it would mean writing that ref during render, which lint rejects
  // and which is genuinely unsafe under concurrent rendering. This costs one
  // primary-key read per *incoming reply* — not per message — and replies
  // are a minority, so the simpler correct version wins.
  const resolveQuote = useCallback(
    async (id: number): Promise<ReplyPreview | null> => {
      const { data } = await supabase
        .from('messages')
        .select('id, body, deleted_at, author:author_id(username)')
        .eq('id', id)
        .maybeSingle()
      return (data as ReplyPreview | null) ?? null
    },
    [supabase]
  )

  // Newest id up to which this client is known to hold every message. Used
  // after a reconnect to tell "a few to merge" from "more than a page missed".
  const syncedId = useRef(initialMessages.at(-1)?.id ?? 0)

  // -- realtime -------------------------------------------------------------
  useEffect(() => {
    let unsubscribe: (() => void) | null = null
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    // False from each (re)subscribe until its refetch lands: live messages
    // arriving in between may sit on the far side of a gap.
    let synced = false

    // The realtime payload is the messages row alone: no embedded author,
    // no quoted parent, no reactions. The author comes from the cache, and
    // the quote has to be resolved too — without this an arriving reply
    // renders as a plain message and only grows its quote on reload.
    const handle = async (m: Message) => {
      if (synced) syncedId.current = Math.max(syncedId.current, m.id)
      const author = await resolveAuthor(m.author_id)
      const reply_to = m.reply_to_id
        ? await resolveQuote(m.reply_to_id)
        : null
      upsert({ ...m, author, reply_to, reactions: [] })
    }

    const connect = () => {
      if (unsubscribe) return
      unsubscribe = subscribeToRoom(room.id, {
        onInsert: (m) => void handle(m),
        onUpdate: (m) => void handle(m),
        onReactionAdd: (r) =>
          setMessages((prev) =>
            prev.map((m) =>
              m.id === r.message_id &&
              !m.reactions.some(
                (x) => x.emoji === r.emoji && x.user_id === r.user_id
              )
                ? {
                    ...m,
                    reactions: [
                      ...m.reactions,
                      { emoji: r.emoji, user_id: r.user_id },
                    ],
                  }
                : m
            )
          ),
        onReactionRemove: (r) =>
          setMessages((prev) =>
            prev.map((m) =>
              m.id === r.message_id
                ? {
                    ...m,
                    reactions: m.reactions.filter(
                      (x) => !(x.emoji === r.emoji && x.user_id === r.user_id)
                    ),
                  }
                : m
            )
          ),
        // Covers the first join, a dropped network and a return from idle:
        // whatever was sent while the channel was down is fetched here.
        onSubscribed: () => {
          synced = false
          void refetch()
        },
      })
    }
    const disconnect = () => {
      unsubscribe?.()
      unsubscribe = null
    }

    const refetch = async () => {
      const { data, error: refetchError } = await supabase
        .from('messages')
        .select(MESSAGE_SELECT)
        .eq('room_id', room.id)
        .order('id', { ascending: false })
        .limit(PAGE_SIZE)
        .overrideTypes<MessageWithAuthor[], { merge: false }>()
      if (refetchError) {
        console.error('Could not catch up on messages', refetchError)
        setError('Some recent messages may be missing. Reload to see them.')
        return
      }
      data.forEach((m) => {
        if (m.author) authorCache.current.set(m.author_id, m.author)
      })

      // A full page that starts after everything we held means more than a
      // page was missed. Merging would hide a hole mid-history, so drop the
      // older messages and let "Load earlier" walk back through them.
      const oldest = data.at(-1)
      const gapFrom =
        oldest && data.length === PAGE_SIZE && oldest.id > syncedId.current
          ? oldest.id
          : null
      setMessages((prev) => {
        const kept = gapFrom ? prev.filter((m) => m.id >= gapFrom) : prev
        const byId = new Map(kept.map((m) => [m.id, m]))
        data.forEach((m) => byId.set(m.id, m))
        return [...byId.values()].sort((a, b) => a.id - b.id)
      })
      if (gapFrom) setHasMore(true)
      syncedId.current = Math.max(syncedId.current, data[0]?.id ?? 0)
      synced = true
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        idleTimer = setTimeout(disconnect, IDLE_DISCONNECT_MS)
      } else {
        if (idleTimer) clearTimeout(idleTimer)
        idleTimer = null
        connect() // no-op if still connected; refetches once subscribed
      }
    }

    connect()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (idleTimer) clearTimeout(idleTimer)
      disconnect()
    }
  }, [room.id, resolveAuthor, resolveQuote, upsert, supabase])

  // -- mention lookup -----------------------------------------------------
  useEffect(() => {
    if (mentionQuery === null) return
    let cancelled = false
    const t = setTimeout(async () => {
      // Inside the timer, not the effect body: setting state synchronously
      // while the effect runs makes React re-render before the fetch has
      // even started, which lint rightly rejects. It also means a fast
      // typist never sees "loading" flicker between keystrokes.
      setMentionStatus('loading')
      const { data } = await supabase.rpc('search_profiles', {
        prefix: mentionQuery,
      })
      if (cancelled) return
      const rows = (data ?? []) as { id: string; username: string }[]
      setMentions(rows.map((p) => ({ id: p.id, label: p.username })))
      setMentionStatus('ready')
    }, 120) // debounced: one RPC per pause, not per keystroke
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [mentionQuery, supabase])

  const knownHandles = useMemo(
    () => [...new Set(messages.map((m) => m.author?.username).filter(Boolean))] as string[],
    [messages]
  )

  async function send(value: ComposerValue) {
    setError(null)
    const text = getComposerText(value).trim()

    const parsed = messageBodySchema.safeParse(text)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid message.')
      return
    }

    // Per the chat docs: mark the reader as at the bottom BEFORE appending,
    // or their own message lands below the fold and the view does not follow.
    //
    // The React Compiler treats a hook's return value as frozen and so flags
    // the write. It is wrong here: atBottomRef is a plain ref the hook hands
    // back precisely so callers can set it, and this runs in a submit
    // handler, never during render. useChatScroll reads it in a layout
    // effect on the next commit.
    // eslint-disable-next-line react-hooks/immutability
    scroll.atBottomRef.current = true

    const { data, error: insertError } = await supabase
      .from('messages')
      .insert({
        room_id: room.id,
        author_id: me.id,
        body: parsed.data,
        reply_to_id: replyTo?.id ?? null,
      })
      .select(MESSAGE_SELECT)
      .single<MessageWithAuthor>()

    if (insertError) {
      // 42501 is an RLS rejection: the insert policy needs an active profile
      // and an open room, so reaching it means this account was banned or the
      // room archived since the page loaded. Postgres phrases that as "new
      // row violates row-level security policy", which tells a student
      // nothing — say what happened and re-render, since the room is a server
      // component behind requireActiveProfile and will route them to /banned.
      //
      // Everything else here is already written to be read, including the
      // rate limit, which arrives as 23514 from enforce_message_rate_limit.
      if (insertError.code === '42501') {
        setError('You can no longer post in this room.')
        router.refresh()
      } else {
        setError(insertError.message)
      }
      return
    }

    setDraft([])
    setReplyTo(null)
    if (data) upsert(data)
  }

  async function toggleReaction(m: MessageWithAuthor, emoji: string) {
    setError(null)
    const mine = m.reactions.some(
      (r) => r.emoji === emoji && r.user_id === me.id
    )

    // Optimistic: the chip answers the click immediately, and the realtime
    // echo for our own change is a no-op because both handlers are written
    // to ignore a reaction they already hold.
    setMessages((prev) =>
      prev.map((x) =>
        x.id === m.id
          ? {
              ...x,
              reactions: mine
                ? x.reactions.filter(
                    (r) => !(r.emoji === emoji && r.user_id === me.id)
                  )
                : [...x.reactions, { emoji, user_id: me.id }],
            }
          : x
      )
    )

    const { error: reactError } = mine
      ? await supabase
          .from('message_reactions')
          .delete()
          .eq('message_id', m.id)
          .eq('user_id', me.id)
          .eq('emoji', emoji)
      : await supabase
          .from('message_reactions')
          .insert({
            message_id: m.id,
            room_id: room.id,
            user_id: me.id,
            emoji,
          })

    if (reactError) {
      // Put it back. A refused reaction is usually the rate limit (23514) or
      // a ban (42501); either way the optimistic chip was a lie.
      setMessages((prev) =>
        prev.map((x) =>
          x.id === m.id
            ? {
                ...x,
                reactions: mine
                  ? [...x.reactions, { emoji, user_id: me.id }]
                  : x.reactions.filter(
                      (r) => !(r.emoji === emoji && r.user_id === me.id)
                    ),
              }
            : x
        )
      )
      setError(
        reactError.code === '42501'
          ? 'You can no longer react in this room.'
          : reactError.message
      )
    }
  }

  async function loadOlder() {
    const oldest = messages[0]
    if (!oldest) return
    setError(null)
    setLoadingOlder(true)
    const { data, error: olderError } = await supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('room_id', room.id)
      .lt('id', oldest.id) // keyset, not offset: stays correct as rows land
      .order('id', { ascending: false })
      .limit(PAGE_SIZE)
      .overrideTypes<MessageWithAuthor[], { merge: false }>()
    setLoadingOlder(false)

    if (olderError) {
      // Keep the button: there is still history, it just did not load.
      setError('Could not load earlier messages. Please try again.')
      return
    }
    if (data.length === 0) {
      setHasMore(false)
      return
    }
    if (data.length < PAGE_SIZE) setHasMore(false)
    data.forEach((m) => {
      if (m.author) authorCache.current.set(m.author_id, m.author)
    })
    setMessages((prev) => [...data, ...prev].sort((a, b) => a.id - b.id))
  }

  async function remove(id: number) {
    const reason = window.prompt('Reason for removing this message?')
    if (reason === null) return
    const { error: rpcError } = await supabase.rpc('delete_message', {
      message_id: id,
      reason,
    })
    if (rpcError) setError(rpcError.message)
  }

  function scrollToMessage(id: number) {
    const el = document.getElementById(`message-${id}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-start gap-3 border-b border-line px-4 py-4 md:px-6">
        {/* sidebar-04's SidebarTrigger. Only on small screens — from md up the
            sidebar is always on show and a button to reveal it would be a lie. */}
        <button
          type="button"
          onClick={toggle}
          aria-label="Open topics"
          aria-expanded={open}
          className="-ml-1 mt-0.5 rounded-md p-1.5 text-dim transition
                     hover:bg-raised hover:text-text md:hidden"
        >
          <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
            <path
              d="M3 5.5h14M3 10h14M3 14.5h14"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate font-medium">
            <span className="text-dim">#</span> {room.name}
          </h1>
          {room.description && (
            <p className="mt-0.5 truncate text-sm text-dim">
              {room.description}
            </p>
          )}
        </div>
      </header>

      <ChatConversation
        scroll={scroll}
        label={`Messages in ${room.name}`}
        jumpLabel="Jump to latest"
        className="min-h-0 flex-1"
      >
        <div className="space-y-1 pt-4">
          {hasMore && (
            <div className="flex justify-center pb-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={loadOlder}
                disabled={loadingOlder}
              >
                {loadingOlder ? 'Loading…' : 'Load earlier messages'}
              </Button>
            </div>
          )}

          {messages.map((m, i) => {
            const prev = messages[i - 1]
            const own = m.author_id === me.id
            const day = dayFmt.format(new Date(m.created_at))
            const newDay = !prev || dayFmt.format(new Date(prev.created_at)) !== day
            // Group consecutive messages from one author, but never across a
            // date pill and never onto a removed message.
            const grouped =
              !newDay &&
              !!prev &&
              prev.author_id === m.author_id &&
              !prev.deleted_at &&
              !m.deleted_at &&
              !m.reply_to_id
            const chips = summarize(m.reactions, me.id)
            const removed = !!m.deleted_at

            return (
              <div key={m.id} id={`message-${m.id}`}>
                {newDay && <ChatDatePill>{day}</ChatDatePill>}
                <ChatMessage
                  side={own ? 'outgoing' : 'incoming'}
                  grouped={grouped}
                  bubble={!removed}
                  author={
                    <span className="text-xs text-dim">
                      {m.author?.username ?? 'unknown'}
                      {m.author?.role !== 'student' && m.author && (
                        <span className="ml-1 text-[10px] uppercase tracking-wide">
                          {m.author.role}
                        </span>
                      )}
                    </span>
                  }
                  avatar={
                    <Avatar aria-hidden className="size-7 text-xs">
                      <AvatarFallback>
                        {(m.author?.username ?? '?').slice(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  }
                  actions={
                    removed ? undefined : (
                      <MessageActions
                        own={own}
                        canModerate={canModerate}
                        chips={chips}
                        onReply={() => setReplyTo(m)}
                        onReact={(emoji) => void toggleReaction(m, emoji)}
                        onRemove={() => void remove(m.id)}
                      />
                    )
                  }
                  reactions={
                    chips.length > 0 ? (
                      <>
                        {chips.map((c) => (
                          <ChatReactionChip
                            key={c.emoji}
                            emoji={c.emoji}
                            count={c.count}
                            selected={c.mine}
                            label={`${c.label}, ${c.count} ${
                              c.count === 1 ? 'reaction' : 'reactions'
                            }${c.mine ? ', including you' : ''}`}
                            popupAlign={own ? 'end' : 'start'}
                            onClick={() => void toggleReaction(m, c.emoji)}
                          />
                        ))}
                      </>
                    ) : undefined
                  }
                  footer={
                    <span className="text-[11px] text-dim">
                      {timeFmt.format(new Date(m.created_at))}
                    </span>
                  }
                >
                  {removed ? (
                    <p className="text-sm italic text-dim">
                      Removed by a moderator.
                    </p>
                  ) : (
                    <>
                      {m.reply_to && (
                        <ChatReplyReference
                          className="mb-1.5"
                          author={m.reply_to.author?.username ?? 'unknown'}
                          preview={
                            m.reply_to.deleted_at
                              ? 'Removed by a moderator.'
                              : m.reply_to.body
                          }
                          onClick={() => scrollToMessage(m.reply_to!.id)}
                        />
                      )}
                      <ChatMessageText text={m.body} mentions={knownHandles} />
                    </>
                  )}
                </ChatMessage>
              </div>
            )
          })}
        </div>
      </ChatConversation>

      <div className="shrink-0 border-t border-line px-4 py-3 md:px-6">
        {replyTo && (
          <div className="mb-2 flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium">
                Replying to {replyTo.author?.username ?? 'unknown'}
              </p>
              <p className="truncate text-xs text-dim">{replyTo.body}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="rounded p-1 text-dim hover:bg-raised hover:text-text"
            >
              <XIcon className="size-4" aria-hidden />
            </button>
          </div>
        )}

        {error && <p className="mb-2 text-sm text-danger">{error}</p>}

        <Composer
          layout="adaptive"
          submitOnEnter="desktop"
          value={draft}
          onValueChange={setDraft}
          onSubmit={(value: ComposerValue) => void send(value)}
          onQueryChange={(q) => setMentionQuery(q?.text ?? null)}
          triggers={[
            {
              character: '@',
              items: mentions,
              status: mentionStatus,
              itemsFor: mentionQuery ?? undefined,
              // The server already filtered and capped the list, so the
              // editor must not filter it again — our results are matched
              // case-insensitively by prefix in Postgres.
              filter: null,
            },
          ]}
          style={
            {
              '--composer-min-rows': 1,
              '--composer-max-rows': 4,
            } as React.CSSProperties
          }
        >
          <ComposerInput
            aria-label={`Message #${room.slug}`}
            placeholder={`Message #${room.slug}`}
          />
          <ComposerPopup>
            <ComposerList>
              {(item) => (
                <ComposerItem key={item.id} value={item}>
                  <Avatar aria-hidden className="size-5 text-[10px]">
                    <AvatarFallback>
                      {item.label.slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  {item.label}
                </ComposerItem>
              )}
            </ComposerList>
          </ComposerPopup>
          <ComposerActions>
            <ComposerActionGroup align="end">
              <ComposerSubmit
                render={
                  <Button aria-label="Send message" size="icon">
                    <ArrowUpIcon aria-hidden />
                  </Button>
                }
              />
            </ComposerActionGroup>
          </ComposerActions>
        </Composer>
      </div>
    </div>
  )
}
