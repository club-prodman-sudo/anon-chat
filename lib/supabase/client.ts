import { createBrowserClient } from '@supabase/ssr'

// createBrowserClient is already a singleton internally, so calling this from
// many components still yields one instance and one websocket.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  )
}
