'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

// The open/closed state of the mobile room drawer, shared between the sidebar
// (which is the drawer) and the chat header (which holds the button that opens
// it). They are siblings, not parent and child, so this has to live above both.
//
// Adapted from shadcn's SidebarProvider, minus the parts this app has no use
// for: no cookie persistence, no desktop collapse, no keyboard shortcut, no
// icon rail. On desktop the sidebar is simply always visible and this state is
// ignored.

type SidebarState = {
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
  /** True once we know the viewport is below md, where the sidebar is a
   *  drawer rather than a column. False during SSR and on the first client
   *  render, so the two agree and nothing fails hydration. */
  isMobile: boolean
}

// Matches Tailwind's `md`. Kept here because the drawer behaviour and the
// `md:` classes in RoomSidebar have to agree on where the breakpoint is.
const MOBILE_QUERY = '(max-width: 767.98px)'

const Ctx = createContext<SidebarState | null>(null)

export function useSidebar() {
  const ctx = useContext(Ctx)
  if (!ctx) {
    throw new Error('useSidebar must be used inside <SidebarProvider>')
  }
  return ctx
}

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  const toggle = useCallback(() => setOpen((o) => !o), [])

  // Drives `inert` on the closed drawer. Without it the off-screen links stay
  // in the tab order and in the accessibility tree, because translating an
  // element out of view hides it from eyes only: a keyboard or screen-reader
  // user on a phone would tab into a sidebar they cannot see.
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Closing on navigation is done by the links themselves, in RoomSidebar.
  // Watching the pathname in an effect would mean setting state from an
  // effect, which lint rightly rejects: the click is the event, so the click
  // is where it belongs.

  // Escape closes it, as it would any other overlay.
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Stop the chat log behind the drawer from scrolling with the drawer's own
  // touch gestures.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  return <Ctx value={{ open, setOpen, toggle, isMobile }}>{children}</Ctx>
}
