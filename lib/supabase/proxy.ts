import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/lib/database.types'

// Routes reachable without being signed in.
const PUBLIC_PREFIXES = ['/auth', '/privacy', '/rules']

function isPublic(pathname: string) {
  return pathname === '/' || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
          // These stop a CDN caching the response and serving one student's
          // session to another.
          if (headers) {
            for (const [key, value] of Object.entries(headers)) {
              supabaseResponse.headers.set(key, value as string)
            }
          }
        },
      },
    }
  )

  // Do not put any code between createServerClient and getClaims(). Anything
  // that touches cookies in between desynchronises the browser and the server
  // and signs users out at random.
  //
  // getClaims() verifies the token signature. getSession() does not — it
  // trusts the cookie, and anyone can forge a cookie.
  const { data } = await supabase.auth.getClaims()
  const user = data?.claims

  if (!user && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return withSessionState(request, supabaseResponse, NextResponse.redirect(url))
  }

  // Deliberately no profile or ban lookup here: the proxy runs on every
  // request, and a database round trip per request is wasteful. Membership and
  // ban gating happen once per render in requireActiveProfile() (lib/auth.ts),
  // which every signed-in page calls.

  return supabaseResponse
}

// Any response other than the one setAll built must carry the refreshed
// cookies and the cache headers, or the session breaks on the next request.
function withSessionState(
  request: NextRequest,
  from: NextResponse,
  to: NextResponse
) {
  // The whole cookie, not just name and value: dropping the options turns a
  // 400-day session cookie into one that dies with the browser.
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie)
  })
  for (const header of ['cache-control', 'expires', 'pragma']) {
    const value = from.headers.get(header)
    if (value) to.headers.set(header, value)
  }
  return to
}
