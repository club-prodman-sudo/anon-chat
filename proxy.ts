import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

// Next.js 16 renamed this file from middleware.ts and the export from
// `middleware`. A middleware.ts here would be ignored silently on 16, and a
// proxy.ts would be ignored silently on 15 and earlier — in both cases
// sessions stop refreshing and students appear to be logged out at random.
// It must also sit beside the app/ directory; Next does not look elsewhere.
export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: [
    // Everything except static assets and images.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
