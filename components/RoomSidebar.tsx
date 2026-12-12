'use client'

import Link from 'next/link'
import { useSidebar } from '@/components/SidebarContext'
import type { Profile, Room } from '@/lib/types'

// Structure adapted from shadcn's sidebar-04 block: a brand header, a labelled
// group of navigation items on an indent rail, and a footer pinned to the
// bottom. Rebuilt in plain Tailwind against this project's own tokens, because
// the block depends on shadcn's sidebar/breadcrumb/separator primitives and
// this project has no shadcn install to add them to.
//
// Deliberately not carried over: submenus (there are five flat rooms, nothing
// to nest), breadcrumbs (no hierarchy to describe), desktop collapse and the
// icon rail (a five-item list is not worth collapsing), and cookie-persisted
// state. What is carried over is the part that matters here — on a phone the
// sidebar is an overlay you open, not a column permanently eating the screen.

export function RoomSidebar({
  rooms,
  activeSlug,
  me,
}: {
  rooms: Room[]
  activeSlug: string
  me: Profile
}) {
  const { open, setOpen, isMobile } = useSidebar()
  const canModerate = me.role === 'moderator' || me.role === 'admin'

  return (
    <>
      {/* Mobile scrim. Hidden from assistive tech: the close button and
          Escape both already do this job. */}
      <div
        aria-hidden
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-40 bg-ink/80 transition-opacity md:hidden ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      <aside
        // Closed on a phone, this is off-screen but still in the document, so
        // it has to be taken out of the tab order and the a11y tree too.
        inert={isMobile && !open}
        // Off-canvas on small screens; an ordinary column from md up, where
        // translate and z-index are reset so it can never cover the chat.
        //
        // md:p-2 is sidebar-04's `variant="floating"`: the shell holds the
        // gap and the panel inside it becomes a card. The width carries the
        // padding (w-68 = w-64 + p-2 either side) so the usable column stays
        // the same as a flush sidebar's.
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0
                    transition-transform duration-200 ease-out
                    md:static md:z-auto md:w-68 md:translate-x-0 md:p-2
                    ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* The panel. Flush and edge-to-edge as a mobile drawer — shadcn
            swaps the floating variant for a plain sheet on small screens too,
            and a card with a gap round it reads as a mistake in an overlay.
            From md up it lifts off the background: rounded, bordered all
            round, with a shadow deep enough to register on a near-black
            page. */}
        <div
          className="flex h-full w-full flex-col border-r border-line bg-surface
                     md:rounded-xl md:border md:shadow-lg md:shadow-black/40"
        >
          <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
            {/* Brand mark. A plain glyph rather than an icon dependency —
                lucide-react is not installed and this does not justify it. */}
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-lg
                         bg-raised text-sm font-semibold text-text"
            >
              #
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold">IIM Nagpur</p>
              <p className="truncate text-xs text-dim">Anonymous Chat</p>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="-mr-1 rounded-md p-1.5 text-dim transition
                         hover:bg-raised hover:text-text md:hidden"
            >
              <svg viewBox="0 0 20 20" className="size-4" aria-hidden>
                <path
                  d="M5 5l10 10M15 5L5 15"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </button>
          </div>

          <nav aria-label="Topics" className="flex-1 overflow-y-auto px-2 py-3">
            <p
              id="topics-label"
              className="px-3 pb-1.5 text-xs font-medium tracking-wide text-dim"
            >
              Topics
            </p>

            {/* No indent rail: sidebar-04's SidebarMenuSub carries
                `border-l-0`, and inside a bordered floating card a second
                vertical line is one line too many. */}
            <ul aria-labelledby="topics-label">
              {rooms.map((room) => {
                const active = room.slug === activeSlug
                return (
                  <li key={room.id}>
                    <Link
                      href={`/r/${room.slug}`}
                      onClick={() => setOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`block truncate rounded-md px-3 py-2 text-sm transition ${
                        active
                          ? 'bg-raised font-medium text-text'
                          : 'text-dim hover:bg-raised hover:text-text'
                      }`}
                    >
                      <span aria-hidden className="text-dim">
                        #
                      </span>{' '}
                      {room.name}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="border-t border-line p-4 text-sm">
            <p className="truncate font-medium">{me.username}</p>
            <p className="text-xs text-dim">
              {me.role === 'student' ? 'Student' : me.role}
            </p>

            {canModerate && (
              <Link
                href="/mod"
                onClick={() => setOpen(false)}
                className="mt-3 block text-xs text-brand underline underline-offset-4"
              >
                Moderation
              </Link>
            )}

            <form action="/auth/signout" method="post" className="mt-3">
              <button className="text-xs text-dim underline underline-offset-4 hover:text-text">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
    </>
  )
}
